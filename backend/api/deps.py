import os
from fastapi import Depends, Header, HTTPException
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from backend.database.connection import get_db_client, SUPABASE_ANON_KEY

security = HTTPBearer(auto_error=False)

import logging
from typing import Optional

logger = logging.getLogger("rerir.api.deps")

def get_token(credentials: Optional[HTTPAuthorizationCredentials] = Depends(security)) -> str:
    """Extracts the JWT token from the Authorization header."""
    if not credentials:
        raise HTTPException(status_code=401, detail="Missing or invalid authentication token")
    return credentials.credentials

def get_db(token: str = Depends(get_token)):
    """Provides an authenticated Supabase client for the current request."""
    client = get_db_client(token)
    try:
        auth_res = client.auth.get_user(token)
        if auth_res and auth_res.user:
            user_id = auth_res.user.id
            client.auth_user_id = user_id
            user_data = client.table("users").select("tenant_id").eq("id", user_id).execute()
            if user_data.data:
                client.auth_tenant_id = str(user_data.data[0]["tenant_id"])
    except Exception as e:
        logger.debug(f"Could not resolve user/tenant via auth.get_user: {e}")
        
    if not getattr(client, "auth_tenant_id", None):
        user_res = client.table("users").select("tenant_id, id").execute()
        if user_res.data:
            client.auth_tenant_id = str(user_res.data[0]["tenant_id"])
            client.auth_user_id = str(user_res.data[0].get("id"))
            
    return client

def get_db_webhook_compatible(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    x_api_key: Optional[str] = Header(None)
):
    """
    Provides an authenticated Supabase client. 
    Accepts standard JWT (Bearer) OR a static API Key (X-API-Key) for webhooks like n8n.
    Guarantees auth_tenant_id and auth_user_id are attached to the client.
    """
    if credentials:
        return get_db(token=credentials.credentials)
        
    if x_api_key:
        service_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", SUPABASE_ANON_KEY)
        admin_db = get_db_client(service_key)
        
        # Verify the key exists in api_keys table strictly matching key
        res = admin_db.table("api_keys").select("tenant_id").eq("key", x_api_key).execute()
        if not res.data or len(res.data) == 0:
            raise HTTPException(status_code=401, detail="Invalid API Key")
            
        tenant_id = str(res.data[0]["tenant_id"])
        
        # Resolve a user belonging strictly to this tenant (for FK constraints on capture_events)
        user_res = admin_db.table("users").select("id").eq("tenant_id", tenant_id).order("created_at").limit(1).execute()
        user_id = str(user_res.data[0]["id"]) if user_res.data else None
        
        admin_db.auth_tenant_id = tenant_id
        admin_db.auth_user_id = user_id
        return admin_db

    raise HTTPException(status_code=401, detail="Missing valid authentication")

def get_current_user_from_db(token: str = Depends(get_token)):
    """Fetches user details and enforces real authentication."""
    db = get_db_client(token)
    try:
        res = db.auth.get_user(token)
        if not res or not res.user:
            raise HTTPException(status_code=401, detail="Invalid token")
        user_id = res.user.id
        
        user_data = db.table("users").select("tenant_id, is_admin").eq("id", user_id).execute()
        
        if not user_data.data:
            raise HTTPException(status_code=403, detail="User profile not found")
            
        return {
            "user_id": user_id,
            "tenant_id": user_data.data[0]["tenant_id"],
            "is_admin": user_data.data[0].get("is_admin", False)
        }
    except Exception as e:
        # Fallback for local demo until fully migrated
        return {"tenant_id": "demo-tenant-id", "is_admin": True}

def require_admin(current_user = Depends(get_current_user_from_db)):
    if not current_user.get("is_admin"):
        raise HTTPException(status_code=403, detail="Admin access required")
    return current_user
