import os
import sys
from supabase import create_client
from dotenv import load_dotenv

def verify_schema():
    load_dotenv()
    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_ANON_KEY")  # Usually the service role key for admin scripts
    if not url or not key:
        print("❌ Missing Supabase credentials in .env")
        sys.exit(1)
        
    db = create_client(url, key)
    
    print("🔍 Starting Schema Verification...\n")
    
    # Check tables and columns
    tables_to_check = {
        "contacts": ["deleted_at", "deleted_by", "undo_event_id"],
        "deals": ["deleted_at", "deleted_by", "undo_event_id"],
        "followups": ["deleted_at", "deleted_by", "undo_event_id"],
        "interactions": ["deleted_at", "deleted_by", "undo_event_id"],
        "capture_events": ["status"], # Sprint 4 rely heavily on this
        "capture_proposals": ["human_summary", "confidence_reasons", "source_context"],
        "capture_feedback": ["id", "tenant_id", "capture_proposal_id", "user_id", "correction", "reason"],
        "ai_audit_logs": ["id", "tenant_id", "user_id", "capture_event_id", "prompt_version", "model", "confidence", "evidence", "action", "undo_id", "user_approved", "execution_time_ms"]
    }
    
    all_passed = True
    
    # Note: We use the Postgres information_schema via RPC or by simply querying one row 
    # to see if PostgREST accepts the column.
    # Since we can't do RPC reliably without an exec_sql function, we'll try a select 
    # with the specific columns to test PostgREST schema cache and physical existence.
    
    for table, columns in tables_to_check.items():
        print(f"[{table}]")
        try:
            # We fetch 0 rows, but explicitly select the columns to verify they exist in cache and DB
            select_str = ",".join(columns)
            res = db.table(table).select(select_str).limit(0).execute()
            print(f"  ✅ Table exists and accessible")
            for col in columns:
                print(f"  ✅ Column '{col}' exists in cache and DB")
        except Exception as e:
            all_passed = False
            err_msg = str(e)
            if "PGRST204" in err_msg:
                print(f"  ❌ PostgREST Schema Cache Issue: Column missing from cache for table '{table}'")
                print(f"     Details: {err_msg}")
            elif "42703" in err_msg:
                print(f"  ❌ Missing Column in DB: A column does not exist physically in table '{table}'")
                print(f"     Details: {err_msg}")
            elif "PGRST205" in err_msg or "42P01" in err_msg:
                print(f"  ❌ Missing Table: Table '{table}' does not exist")
            else:
                print(f"  ❌ Error verifying table '{table}': {err_msg}")
    
    print("\n")
    if all_passed:
        print("🎉 Schema Verification Passed!")
        sys.exit(0)
    else:
        print("❌ Schema Verification Failed!")
        sys.exit(1)

if __name__ == "__main__":
    verify_schema()
