import asyncio
import logging
from datetime import datetime
from supabase import Client
from typing import Dict, Any, Optional

from backend.api.v2.schemas import CaptureRequest
from backend.api.v2.capture import process_capture
from backend.adapters import adapters

logger = logging.getLogger("rerir.worker")

async def process_background_job(db: Client, job_id: str, tenant_id: str, job_type: str, payload: Dict[str, Any]):
    """
    Executes a background job, updating the database status.
    """
    logger.info(f"Starting job {job_id} of type {job_type}")
    try:
        # Mark as running
        db.table("background_jobs").update({
            "status": "running",
            "started_at": datetime.utcnow().isoformat()
        }).eq("id", job_id).execute()

        result_data = None

        if job_type == "sync_calendar":
            adapter = adapters.get("calendar")
            # For simplicity, passing the raw mock payload. 
            # Real implementation would fetch from Google API.
            capture_req = adapter.normalize(payload.get("event"))
            capture_res = process_capture(capture_req, db)
            result_data = capture_res.dict()

        elif job_type == "sync_gmail":
            adapter = adapters.get("gmail")
            capture_req = adapter.normalize(payload.get("thread"))
            capture_res = process_capture(capture_req, db)
            result_data = capture_res.dict()

        elif job_type == "csv_import":
            # For a CSV import, the payload contains the rows
            rows = payload.get("rows", [])
            processed_count = 0
            for row in rows:
                req = CaptureRequest(
                    input_type="api_webhook",
                    source="api",
                    content=str(row),
                    metadata={"source": "csv_import"}
                )
                process_capture(req, db)
                processed_count += 1
            result_data = {"processed_count": processed_count}

        else:
            raise ValueError(f"Unknown job type {job_type}")

        # Mark as completed
        db.table("background_jobs").update({
            "status": "completed",
            "finished_at": datetime.utcnow().isoformat(),
            "result": result_data
        }).eq("id", job_id).execute()
        
        logger.info(f"Job {job_id} completed successfully.")

    except Exception as e:
        logger.error(f"Job {job_id} failed: {e}")
        db.table("background_jobs").update({
            "status": "failed",
            "finished_at": datetime.utcnow().isoformat(),
            "error": str(e)
        }).eq("id", job_id).execute()
