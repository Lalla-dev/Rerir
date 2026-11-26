import os
from supabase import create_client, Client

SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "")


def get_db_client(token: str | None = None) -> Client:
    """
    Returns a new Supabase client instance initialized with the public/anon key.
    If a user JWT token is provided, injects it into PostgREST headers so all
    requests respect Row Level Security (RLS) policies.
    """
    url = os.getenv("SUPABASE_URL") or SUPABASE_URL
    anon_key = os.getenv("SUPABASE_ANON_KEY") or SUPABASE_ANON_KEY
    client: Client = create_client(url, anon_key)
    if token:
        # Set the JWT token for the PostgREST client to enforce RLS
        client.postgrest.auth(token)
    return client


def get_service_db_client() -> Client:
    """
    Returns a fresh Supabase service-role client initialized directly with
    SUPABASE_SERVICE_ROLE_KEY (compatible with both modern `sb_secret_...`
    secret keys and legacy service-role JWTs).

    Fails closed with RuntimeError if SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY
    is missing; never falls back to SUPABASE_ANON_KEY.
    """
    url = (os.getenv("SUPABASE_URL") or SUPABASE_URL or "").strip()
    service_role_key = (os.getenv("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    if not url:
        raise RuntimeError("SUPABASE_URL is not configured for service-role access")
    if not service_role_key:
        raise RuntimeError("SUPABASE_SERVICE_ROLE_KEY is not configured for service-role access")
    return create_client(url, service_role_key)
