import time
from fastapi import APIRouter, Depends
from supabase import Client

from backend.api.deps import get_db, require_admin

router = APIRouter(tags=["Admin"])

@router.get("/beta-stats")
def get_beta_stats(
    db: Client = Depends(get_db),
    current_user = Depends(require_admin)
):
    """
    Returns beta metrics for the admin dashboard.
    Protected by require_admin.
    """
    start_time = time.time()
    
    # 1. Active Sync Jobs
    sync_jobs_res = db.table("sync_jobs").select("*").in_("status", ["pending", "processing"]).execute()
    active_sync_jobs = len(sync_jobs_res.data)
    
    # 2. Avg Sync Duration (naive approximation from sync_jobs)
    # E.g. get recent completed jobs
    completed_jobs = db.table("sync_jobs").select("created_at, updated_at").eq("status", "completed").limit(10).execute()
    avg_sync_duration_ms = 0
    if completed_jobs.data:
        from dateutil import parser
        durations = []
        for j in completed_jobs.data:
            start = parser.parse(j["created_at"])
            end = parser.parse(j["updated_at"])
            durations.append((end - start).total_seconds() * 1000)
        if durations:
            avg_sync_duration_ms = sum(durations) / len(durations)
            
    # 3. AI Cost & Token Usage (from capture_events)
    capture_events = db.table("capture_events").select("tokens_used, llm_cost, created_at, updated_at, status").execute()
    total_tokens = sum(e.get("tokens_used") or 0 for e in capture_events.data)
    total_cost = sum(e.get("llm_cost") or 0.0 for e in capture_events.data)
    
    avg_proposal_time_ms = 0
    gen_times = []
    for e in capture_events.data:
        if e.get("updated_at") and e.get("created_at") and e.get("status") == "processed":
            start = parser.parse(e["created_at"])
            end = parser.parse(e["updated_at"])
            gen_times.append((end - start).total_seconds() * 1000)
    if gen_times:
        avg_proposal_time_ms = sum(gen_times) / len(gen_times)

    # 4. Approvals and Undos (from capture_proposals or interactions)
    # For now, approximate based on status
    proposals = db.table("capture_proposals").select("status").execute()
    total_proposals = len(proposals.data)
    approved_proposals = len([p for p in proposals.data if p["status"] == "committed"])
    rejected_proposals = len([p for p in proposals.data if p["status"] == "rejected"])
    approval_rate = (approved_proposals / total_proposals * 100) if total_proposals > 0 else 0
    
    undos = db.table("capture_proposals").select("*").eq("status", "undone").execute() # Assuming 'undone'
    undo_rate = (len(undos.data) / total_proposals * 100) if total_proposals > 0 else 0

    return {
        "active_sync_jobs": active_sync_jobs,
        "avg_sync_duration_ms": avg_sync_duration_ms,
        "avg_proposal_generation_time_ms": avg_proposal_time_ms,
        "approval_rate": approval_rate,
        "undo_rate": undo_rate,
        "total_tokens_used": total_tokens,
        "estimated_ai_cost": total_cost,
        "health_status": "Healthy" if active_sync_jobs < 50 else "Degraded",
        "latency_ms": int((time.time() - start_time) * 1000)
    }
