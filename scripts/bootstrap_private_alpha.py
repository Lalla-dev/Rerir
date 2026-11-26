"""
Safe Private Alpha bootstrap utility for Rerir.

Provisions a tenant (optional) and mints a scoped, SHA-256-hashed API key
in public.api_keys via the Supabase service-role client.

Security invariants:
- Never stores plaintext API keys in Postgres (persists only key_hash + key_prefix).
- Never infers a human user from tenant membership (user_id is strictly optional).
- When --user-id is supplied, verifies the user belongs to the exact target tenant.
- Never reads, logs, or prints SUPABASE_SERVICE_ROLE_KEY or encryption keys.
"""
import argparse
import secrets
import uuid
from typing import List, Optional, Tuple

from dotenv import load_dotenv

from backend.api.deps import hash_api_key
from backend.database.connection import get_service_db_client


def generate_api_key_material(prefix: str = "rerir_live_") -> Tuple[str, str, str]:
    """
    Returns (raw_key, key_hash, key_prefix).
    The raw_key is returned to the caller once and must not be persisted in plaintext.
    """
    raw_key = f"{prefix}{secrets.token_urlsafe(32)}"
    key_hash = hash_api_key(raw_key)
    key_prefix = raw_key[:12]
    return raw_key, key_hash, key_prefix


def bootstrap_api_key(
    tenant_id: Optional[str] = None,
    create_tenant: bool = False,
    user_id: Optional[str] = None,
    name: str = "private-alpha-default",
    description: str = "Private Alpha ingestion key",
    scopes: Optional[List[str]] = None,
    db=None,
) -> dict:
    """
    Creates (or reuses) a tenant and inserts a hash-only API key record.
    Returns metadata + one-time raw_key for operator handoff.
    """
    client = db or get_service_db_client()
    effective_scopes = scopes if scopes else ["ingest:write"]

    if create_tenant:
        resolved_tenant_id = str(uuid.uuid4())
        client.table("tenants").insert({"id": resolved_tenant_id}).execute()
    elif tenant_id:
        resolved_tenant_id = str(uuid.UUID(tenant_id))
    else:
        raise ValueError("Either tenant_id must be provided or create_tenant=True must be set")

    resolved_user_id: Optional[str] = None
    if user_id:
        resolved_user_id = str(uuid.UUID(user_id))
        user_res = (
            client.table("users")
            .select("id, tenant_id")
            .eq("id", resolved_user_id)
            .execute()
        )
        if not user_res or not getattr(user_res, "data", None):
            raise ValueError(f"User {resolved_user_id} does not exist in public.users")
        if str(user_res.data[0].get("tenant_id")) != resolved_tenant_id:
            raise ValueError(
                f"User {resolved_user_id} does not belong to tenant {resolved_tenant_id}"
            )

    raw_key, key_hash, key_prefix = generate_api_key_material()
    record = {
        "tenant_id": resolved_tenant_id,
        "user_id": resolved_user_id,
        "name": name,
        "description": description,
        "key_hash": key_hash,
        "key_prefix": key_prefix,
        "scopes": effective_scopes,
        "is_active": True,
    }
    insert_res = client.table("api_keys").insert(record).execute()
    inserted_id = (
        str(insert_res.data[0]["id"])
        if insert_res and getattr(insert_res, "data", None)
        else None
    )

    return {
        "api_key_id": inserted_id,
        "tenant_id": resolved_tenant_id,
        "user_id": resolved_user_id,
        "key_prefix": key_prefix,
        "scopes": effective_scopes,
        "raw_key": raw_key,
    }


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Bootstrap a Private Alpha tenant and hash-only Rerir API key."
    )
    parser.add_argument("--tenant-id", help="Existing tenant UUID")
    parser.add_argument(
        "--create-tenant",
        action="store_true",
        help="Create a new tenant row before minting the API key",
    )
    parser.add_argument(
        "--user-id",
        default=None,
        help="Optional same-tenant user UUID to bind to this API key",
    )
    parser.add_argument("--name", default="private-alpha-default")
    parser.add_argument("--description", default="Private Alpha ingestion key")
    parser.add_argument(
        "--scopes",
        default="ingest:write",
        help="Comma-separated API key scopes (default: ingest:write)",
    )
    return parser.parse_args()


def main() -> None:
    load_dotenv()
    args = _parse_args()
    scopes = [s.strip() for s in args.scopes.split(",") if s.strip()]
    result = bootstrap_api_key(
        tenant_id=args.tenant_id,
        create_tenant=args.create_tenant,
        user_id=args.user_id,
        name=args.name,
        description=args.description,
        scopes=scopes,
    )
    print("Bootstrap completed successfully.")
    print(f"  tenant_id : {result['tenant_id']}")
    print(f"  user_id   : {result['user_id']}")
    print(f"  api_key_id: {result['api_key_id']}")
    print(f"  key_prefix: {result['key_prefix']}")
    print(f"  scopes    : {', '.join(result['scopes'])}")
    print("  raw_key   : (copy now — stored only as SHA-256 hash and will not be shown again)")
    print(f"  {result['raw_key']}")


if __name__ == "__main__":
    main()
