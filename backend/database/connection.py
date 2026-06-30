import os
from supabase import create_client, Client

SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "")

def get_db_client(token: str | None = None) -> Client:
    """
    Returns a new Supabase client instance.
    If a JWT token is provided, the client will inject it into the headers
    so that all PostgREST requests respect Row Level Security (RLS) policies.
    """
    client: Client = create_client(SUPABASE_URL, SUPABASE_ANON_KEY)
    if token:
        # Set the JWT token for the PostgREST client to enforce RLS
        client.postgrest.auth(token)
    return client
