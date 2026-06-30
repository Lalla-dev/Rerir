from backend.api.deps import get_db_client
import os

def is_feature_enabled(feature_name: str, default: bool = False) -> bool:
    try:
        # For simplicity, we use the anon key since feature flags aren't tenant-specific
        db = get_db_client(os.getenv("SUPABASE_ANON_KEY", ""))
        res = db.table("feature_flags").select("enabled").eq("name", feature_name).execute()
        if res.data and len(res.data) > 0:
            return res.data[0]["enabled"]
        return default
    except Exception:
        return default
