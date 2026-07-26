import asyncio
import logging
import time
from datetime import datetime
from supabase import Client
from typing import Dict, Any, Optional

from backend.api.v2.schemas import CaptureRequest
from backend.api.v2.capture import process_capture
from backend.adapters import adapters
from backend.adapters.gmail import GmailAdapter
from backend.adapters.calendar import CalendarAdapter
import sentry_sdk

logger = logging.getLogger("rerir.worker")

async def process_background_job(db: Client, job_id: str, tenant_id: str, job_type: str, payload: Dict[str, Any]):
    """
    Executes a background job, updating the database status.
    """
    logger.info(f"Starting job {job_id} of type {job_type}")
    try:
        db.table("background_jobs").update({
            "status": "running",
            "started_at": datetime.utcnow().isoformat()
        }).eq("id", job_id).execute()

        result_data = None

        if job_type == "sync_calendar":
            adapter = adapters.get("calendar")
            capture_req = adapter.normalize(payload.get("event"))
            capture_res = process_capture(capture_req, db)
            result_data = capture_res.dict()

        elif job_type == "sync_gmail":
            adapter = adapters.get("gmail")
            capture_req = adapter.normalize(payload.get("thread"))
            capture_res = process_capture(capture_req, db)
            result_data = capture_res.dict()

        elif job_type == "csv_import":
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

        db.table("background_jobs").update({
            "status": "completed",
            "finished_at": datetime.utcnow().isoformat(),
            "result": result_data
        }).eq("id", job_id).execute()

    except Exception as e:
        logger.error(f"Job {job_id} failed: {e}")
        db.table("background_jobs").update({
            "status": "failed",
            "finished_at": datetime.utcnow().isoformat(),
            "error": str(e)
        }).eq("id", job_id).execute()

def _get_demo_items(provider: str, count: int = 5):
    # Returns some mock items to simulate a large sync
    import uuid
    items = []
    for _ in range(count):
        if "gmail" in provider:
            items.append({
                "id": f"msg_{uuid.uuid4().hex[:8]}",
                "thread_id": f"thd_{uuid.uuid4().hex[:8]}",
                "subject": "[Demo Data] Re: Proposal for Acme Corp",
                "sender": "mike.ross@acmecorp.com",
                "recipients": ["sales@rerir.ai"],
                "body": "Hey team, this is a simulated email.",
                "timestamp": datetime.utcnow().isoformat()
            })
        else:
            items.append({
                "id": f"evt_{uuid.uuid4().hex[:8]}",
                "title": "[Demo Data] Product Demo & Negotiation",
                "organizer": "demo@rerir.ai",
                "attendees": ["mike.ross@acmecorp.com"],
                "start": datetime.utcnow().isoformat(),
                "end": datetime.utcnow().isoformat(),
                "meeting_link": "https://meet.google.com/demo-abc",
                "description": "Discussing rollout of Acme enterprise plan."
            })
    return items

async def run_sync_job(db: Client, job_id: str, tenant_id: str, provider: str):
    """
    Resilient background sync runner.
    Fetches items, processes them in chunks, and updates sync_jobs table.
    """
    logger.info(f"Starting sync job {job_id} for {provider}")
    try:
        # Mark as processing
        db.table("sync_jobs").update({
            "status": "processing",
            "updated_at": datetime.utcnow().isoformat()
        }).eq("id", job_id).execute()

        # Fetch job state
        job_res = db.table("sync_jobs").select("*").eq("id", job_id).execute()
        if not job_res.data:
            return
        job = job_res.data[0]
        
        # Simulate fetching 10 items if total_items is 0 (first run)
        total_items = job.get("total_items") or 10
        if job.get("total_items", 0) == 0:
            db.table("sync_jobs").update({"total_items": total_items}).eq("id", job_id).execute()
            
        processed = job.get("processed_items") or 0
        
        # We resume from `processed`
        items = _get_demo_items(provider, total_items - processed)
        
        adapter = GmailAdapter() if "gmail" in provider else CalendarAdapter()
        
        for idx, item in enumerate(items):
            try:
                capture_req = adapter.normalize(item)
                process_capture(capture_req, db)
                processed += 1
                
                # Update progress every item (or batch)
                db.table("sync_jobs").update({
                    "processed_items": processed,
                    "updated_at": datetime.utcnow().isoformat()
                }).eq("id", job_id).execute()
                
            except Exception as e:
                sentry_sdk.capture_exception(e)
                logger.error(f"Error processing item in job {job_id}: {e}")
                # We hit a rate limit or transient error. Pause and attempt silent recovery.
                db.table("sync_jobs").update({
                    "status": "paused",
                    "error_message": str(e),
                    "resume_cursor": str(processed),
                    "updated_at": datetime.utcnow().isoformat()
                }).eq("id", job_id).execute()
                # Simulate silent automatic recovery by retrying after delay
                await asyncio.sleep(2)
                asyncio.create_task(run_sync_job(db, job_id, tenant_id, provider))
                return

        # Completed
        db.table("sync_jobs").update({
            "status": "completed",
            "updated_at": datetime.utcnow().isoformat()
        }).eq("id", job_id).execute()
        
        logger.info(f"Sync job {job_id} completed successfully.")

    except Exception as e:
        sentry_sdk.capture_exception(e)
        logger.error(f"Sync job {job_id} failed catastrophically: {e}")
        db.table("sync_jobs").update({
            "status": "failed",
            "error_message": str(e),
            "updated_at": datetime.utcnow().isoformat()
        }).eq("id", job_id).execute()
