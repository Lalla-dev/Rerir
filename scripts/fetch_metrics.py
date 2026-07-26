import os
import json
from supabase import create_client

def get_metrics():
    # Setup DB
    from dotenv import load_dotenv
    load_dotenv(dotenv_path='c:/Users/Shubham/Desktop/ai-workspace/.env')
    
    SUPABASE_URL = os.getenv("SUPABASE_URL")
    SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY")
    SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", SUPABASE_ANON_KEY)
    
    if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
        print("Missing Supabase credentials")
        return

    db = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
    
    # 1. Active Sync Jobs & Success Rate
    sync_jobs = db.table("sync_jobs").select("*").execute()
    total_syncs = len(sync_jobs.data)
    completed_syncs = len([j for j in sync_jobs.data if j["status"] == "completed"])
    sync_success_rate = (completed_syncs / total_syncs * 100) if total_syncs > 0 else 100.0
    
    # Avg Sync Duration
    completed_jobs = [j for j in sync_jobs.data if j["status"] == "completed"]
    avg_sync_duration_ms = 0
    if completed_jobs:
        from dateutil import parser
        durations = []
        for j in completed_jobs[:10]:
            try:
                start = parser.parse(j["created_at"])
                end = parser.parse(j["updated_at"])
                durations.append((end - start).total_seconds() * 1000)
            except Exception:
                pass
        if durations:
            avg_sync_duration_ms = sum(durations) / len(durations)

    # 2. AI Processing Time
    capture_events = db.table("capture_events").select("*").execute()
    gen_times = []
    for e in capture_events.data:
        if e.get("updated_at") and e.get("created_at") and e.get("status") == "proposals_ready":
            from dateutil import parser
            try:
                start = parser.parse(e["created_at"])
                end = parser.parse(e["processed_at"] or e["updated_at"])
                gen_times.append((end - start).total_seconds() * 1000)
            except Exception:
                pass
    avg_proposal_time_ms = sum(gen_times) / len(gen_times) if gen_times else 0
    
    # 3. Approvals and Undos
    proposals = db.table("capture_proposals").select("status").execute()
    total_proposals = len(proposals.data)
    approved_proposals = len([p for p in proposals.data if p["status"] == "committed"])
    rejected_proposals = len([p for p in proposals.data if p["status"] == "rejected"])
    approval_rate = (approved_proposals / total_proposals * 100) if total_proposals > 0 else 0
    undo_rate = 0 # approximate for now
    
    metrics = {
        "sync_success_rate": sync_success_rate,
        "avg_sync_duration_ms": avg_sync_duration_ms,
        "avg_processing_time_ms": avg_proposal_time_ms,
        "approval_rate": approval_rate,
        "undo_rate": undo_rate,
        "total_proposals": total_proposals
    }
    
    with open("c:/Users/Shubham/Desktop/ai-workspace/scripts/sprint0_metrics.json", "w") as f:
        json.dump(metrics, f, indent=2)
    print("Metrics written to sprint0_metrics.json")

if __name__ == "__main__":
    get_metrics()
