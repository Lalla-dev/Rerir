from fastapi import APIRouter, Depends, HTTPException
from backend.api.deps import get_db
from supabase import Client

router = APIRouter(prefix="/jobs", tags=["Background Jobs"])

@router.get("/{job_id}")
def get_job_status(job_id: str, db: Client = Depends(get_db)):
    """
    Polls the status of a background job.
    """
    res = db.table("background_jobs").select("*").eq("id", job_id).execute()
    if not res.data or len(res.data) == 0:
        raise HTTPException(status_code=404, detail="Job not found")
        
    job = res.data[0]
    return {
        "id": job["id"],
        "status": job["status"],
        "job_type": job["job_type"],
        "result": job.get("result"),
        "error": job.get("error")
    }
