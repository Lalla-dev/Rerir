from datetime import datetime, timezone
import hashlib
import logging
from typing import Callable, Iterable, Optional

from fastapi import Depends, Header, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from backend.database.connection import (
    SUPABASE_ANON_KEY,
    get_db_client,
    get_service_db_client,
)

security = HTTPBearer(auto_error=False)
logger = logging.getLogger("rerir.api.deps")


def hash_api_key(raw_key: str) -> str:
    """Returns the lowercase 64-char hex SHA-256 hash of a raw API key."""
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


def _parse_iso_utc(value: object) -> Optional[datetime]:
    if not value:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return None
        if text.endswith("Z"):
            text = text[:-1] + "+00:00"
        dt = datetime.fromisoformat(text)
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    return None


def _verify_jwt_and_fetch_profile(token: str):
    """
    Fail-closed Supabase JWT verification + public.users lookup.
    Never swallows HTTPException and never falls back to a demo tenant or admin.
    """
    if not token or not token.strip():
        raise HTTPException(status_code=401, detail="Missing or invalid authentication token")

    client = get_db_client(token)
    try:
        auth_res = client.auth.get_user(token)
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("JWT verification failed via Supabase Auth: %s", exc)
        raise HTTPException(
            status_code=401, detail="Invalid or expired authentication token"
        ) from exc

    user_obj = getattr(auth_res, "user", None) if auth_res else None
    raw_user_id = getattr(user_obj, "id", None) if user_obj else None
    if not raw_user_id or not isinstance(raw_user_id, str):
        raise HTTPException(status_code=401, detail="Invalid authentication token")

    user_id = raw_user_id.strip()

    try:
        user_res = (
            client.table("users")
            .select("id, tenant_id, email, display_name, role, is_admin, has_completed_onboarding")
            .eq("id", user_id)
            .execute()
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Failed to resolve user profile for authenticated user: %s", exc)
        raise HTTPException(
            status_code=503, detail="Authentication profile lookup unavailable"
        ) from exc

    if not user_res or not getattr(user_res, "data", None):
        raise HTTPException(status_code=403, detail="User profile not provisioned")

    profile = user_res.data[0]
    tenant_id = profile.get("tenant_id")
    if not tenant_id:
        raise HTTPException(status_code=403, detail="User tenant not provisioned")

    tenant_id_str = str(tenant_id)
    profile_user_id = str(profile.get("id") or user_id)

    client.auth_user_id = profile_user_id
    client.auth_tenant_id = tenant_id_str

    user_dict = {
        "user_id": profile_user_id,
        "tenant_id": tenant_id_str,
        "email": profile.get("email") or getattr(user_obj, "email", None),
        "display_name": profile.get("display_name"),
        "role": profile.get("role"),
        "is_admin": bool(profile.get("is_admin", False)),
        "has_completed_onboarding": bool(profile.get("has_completed_onboarding", False)),
    }
    return client, user_dict


def get_token(credentials: Optional[HTTPAuthorizationCredentials] = Depends(security)) -> str:
    """Extracts the Bearer JWT token from the Authorization header."""
    if not credentials or not credentials.credentials or not credentials.credentials.strip():
        raise HTTPException(status_code=401, detail="Missing or invalid authentication token")
    return credentials.credentials.strip()


def get_db(token: str = Depends(get_token)):
    """Provides a verified, tenant-scoped Supabase client for the current user."""
    client, _ = _verify_jwt_and_fetch_profile(token)
    return client


def _authenticate_api_key(
    x_api_key: str,
    required_scopes: Optional[Iterable[str]] = None,
):
    """
    Authenticates an X-API-Key strictly via SHA-256 hash lookup against
    public.api_keys using the service-role client.

    Identity rules:
    - Always resolves tenant_id from the matched api_keys row.
    - Sets auth_user_id ONLY when api_keys.user_id is explicitly bound.
    - Never infers a human user from tenant membership.
    """
    if not x_api_key or not x_api_key.strip():
        raise HTTPException(status_code=401, detail="Missing or invalid API Key")

    key_hash = hash_api_key(x_api_key.strip())

    try:
        admin_db = get_service_db_client()
    except RuntimeError as exc:
        logger.error("Service-role Supabase client unavailable for API key auth: %s", exc)
        raise HTTPException(
            status_code=503, detail="API key authentication service unavailable"
        ) from exc

    try:
        res = (
            admin_db.table("api_keys")
            .select("id, tenant_id, user_id, scopes, is_active, expires_at")
            .eq("key_hash", key_hash)
            .execute()
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("API key lookup failed: %s", exc)
        raise HTTPException(
            status_code=503, detail="API key authentication lookup failed"
        ) from exc

    if not res or not getattr(res, "data", None):
        raise HTTPException(status_code=401, detail="Invalid API Key")

    key_row = res.data[0]
    if key_row.get("is_active") is False:
        raise HTTPException(status_code=401, detail="API key is inactive")

    expires_at = _parse_iso_utc(key_row.get("expires_at"))
    if expires_at is not None and expires_at <= datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="API key has expired")

    tenant_id = key_row.get("tenant_id")
    if not tenant_id:
        raise HTTPException(status_code=401, detail="Invalid API key tenant binding")

    scopes = [str(s) for s in (key_row.get("scopes") or [])]
    if required_scopes:
        missing_scopes = set(required_scopes) - set(scopes)
        if missing_scopes:
            raise HTTPException(status_code=403, detail="API key lacks required scope")

    bound_user_id = str(key_row["user_id"]) if key_row.get("user_id") else None

    admin_db.auth_tenant_id = str(tenant_id)
    admin_db.auth_user_id = bound_user_id
    admin_db.auth_api_key_id = str(key_row["id"]) if key_row.get("id") else None
    admin_db.auth_scopes = scopes
    return admin_db


def get_db_webhook_compatible(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    x_api_key: Optional[str] = Header(None),
):
    """
    Provides an authenticated Supabase client.
    Accepts either a verified Supabase Bearer JWT OR a hashed X-API-Key.
    Guarantees auth_tenant_id is attached; attaches auth_user_id only when
    verified from JWT or explicitly bound on api_keys.user_id.
    """
    if credentials:
        return get_db(token=credentials.credentials)

    if x_api_key is not None:
        return _authenticate_api_key(x_api_key)

    raise HTTPException(status_code=401, detail="Missing valid authentication")


def require_api_scope(*required_scopes: str) -> Callable:
    """FastAPI dependency factory requiring an X-API-Key with all listed scopes."""

    def _dependency(x_api_key: Optional[str] = Header(None)):
        if not x_api_key:
            raise HTTPException(status_code=401, detail="Missing API Key")
        return _authenticate_api_key(x_api_key, required_scopes=required_scopes)

    return _dependency


def get_current_user_from_db(token: str = Depends(get_token)) -> dict:
    """Verifies the Supabase JWT and resolves the user's tenant and admin status. Fails closed."""
    _, user_dict = _verify_jwt_and_fetch_profile(token)
    return user_dict


def require_admin(current_user: dict = Depends(get_current_user_from_db)) -> dict:
    """Enforces database-backed administrator privileges derived exclusively from a verified JWT."""
    if (
        not isinstance(current_user, dict)
        or current_user.get("is_admin") is not True
        or not current_user.get("user_id")
        or not current_user.get("tenant_id")
    ):
        raise HTTPException(status_code=403, detail="Admin access required")
    return current_user
