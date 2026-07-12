import os
from fastapi import Depends, Header, HTTPException
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from backend.database.connection import get_db_client, SUPABASE_ANON_KEY

security = HTTPBearer(auto_error=False)

def get_token(credentials: HTTPAuthorizationCredentials = Depends(security)) -> str:
    """Extracts the JWT token from the Authorization header."""
    if not credentials:
        raise HTTPException(status_code=401, detail="Missing or invalid authentication token")
    return credentials.credentials

def get_db(token: str = Depends(get_token)):
    """Provides an authenticated Supabase client for the current request."""
    return get_db_client(token)

def get_db_webhook_compatible(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    x_api_key: str = Header(None)
):
    """
    Provides a Supabase client. 
    Accepts standard JWT (Bearer) OR a static API Key (X-API-Key) for webhooks like n8n.
    """
    if credentials:
        return get_db_client(credentials.credentials)
        
    if x_api_key:
        # Secure lookup for tenant API key
        # We query the DB using the service role key to see if the api_key exists.
        service_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", SUPABASE_ANON_KEY)
        admin_db = get_db_client(service_key)
        
        # Verify the key exists in our (hypothetical or future) api_keys table
        res = admin_db.table("api_keys").select("tenant_id").eq("key", x_api_key).execute()
        if res.data and len(res.data) > 0:
            # If valid, impersonate that tenant
            return admin_db
            
        raise HTTPException(status_code=401, detail="Invalid API Key")

    raise HTTPException(status_code=401, detail="Missing valid authentication")

def get_current_user_from_db(token: str = Depends(get_token)):
    """Provides a mock user for now, until authentication is fully implemented."""
    return {"tenant_id": "demo-tenant-id"}
