import json
import uuid
import time
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from pydantic import BaseModel
from typing import List, Dict, Any, Optional

from backend.api.deps import get_db, get_current_user_from_db
from backend.feature_flags import is_feature_enabled
from backend.workers import process_background_job
from fastapi import BackgroundTasks
from supabase import Client

# We will need the capture logic
from backend.api.v2.capture import process_capture
from backend.api.v2.schemas import CaptureRequest, CaptureInputType, CaptureSource
from backend.adapters.calendar import CalendarAdapter
from backend.adapters.gmail import GmailAdapter
import main

router = APIRouter(prefix="/integrations", tags=["Integrations"])

class GoogleOAuthRequest(BaseModel):
    mode: str = "production" # "demo" or "production"

class SyncResponse(BaseModel):
    status: str
    processed: int
    capture_response: Optional[Dict[str, Any]] = None
    message: Optional[str] = None

def _get_demo_calendar_event() -> Dict[str, Any]:
    return {
        "id": f"evt_{uuid.uuid4().hex[:8]}",
        "title": "[Demo Data] Product Demo & Negotiation",
        "organizer": "demo@rerir.ai",
        "attendees": ["mike.ross@acmecorp.com"],
        "start": datetime.utcnow().isoformat(),
        "end": datetime.utcnow().isoformat(),
        "meeting_link": "https://meet.google.com/demo-abc",
        "description": "Discussing rollout of Acme enterprise plan."
    }

def _get_demo_email_thread() -> Dict[str, Any]:
    return {
        "id": f"msg_{uuid.uuid4().hex[:8]}",
        "thread_id": f"thd_{uuid.uuid4().hex[:8]}",
        "subject": "[Demo Data] Re: Proposal for Acme Corp",
        "sender": "mike.ross@acmecorp.com",
        "recipients": ["sales@rerir.ai"],
        "body": "Hey team,\n\nWe reviewed the proposal. It looks solid, but we need to finalize the pricing on the premium tier before we can sign. Can we chat tomorrow?\n\nBest,\nMike",
        "timestamp": datetime.utcnow().isoformat()
    }

def log_sync_history(tenant_id: str, integration: str, processed: int, skipped: int, errors: int, duration_ms: int):
    point_id = str(uuid.uuid4())
    payload = {
        "tenant_id": tenant_id,
        "integration": integration,
        "processed": processed,
        "skipped": skipped,
        "errors": errors,
        "duration_ms": duration_ms,
        "timestamp": datetime.utcnow().isoformat()
    }
    main.tenant_upsert(tenant_id, main.qdrant, main.SYNC_HISTORY_COLLECTION, [
        main.PointStruct(id=point_id, vector=[0.0], payload=payload)
    ])

@router.post("/google/auth")
def google_auth(req: GoogleOAuthRequest, current_user = Depends(get_current_user_from_db)):
    if req.mode == "demo":
        main.tenant_upsert(current_user["tenant_id"], main.qdrant, main.INTEGRATION_COLLECTION, [
            main.PointStruct(
                id=str(uuid.uuid4()), 
                vector=[0.0], 
                payload={"tenant_id": current_user["tenant_id"], "provider": "google", "mode": "demo", "status": "connected"}
            )
        ])
        return {"status": "success", "url": "/onboarding?auth=success"}
    else:
        # In production mode without actual client ID, we throw an error per the user's instructions:
        # "If Google is not connected: return a clear error, prompt the user to connect Google, never fabricate production events."
        raise HTTPException(status_code=400, detail="OAuth credentials not configured. Please use Demo Mode for now.")


def _is_event_processed(tenant_id: str, external_id: str) -> bool:
    res = main.qdrant.scroll(
        collection_name=main.EXTERNAL_EVENTS_COLLECTION,
        scroll_filter=main.Filter(must=[
            main.FieldCondition(key="tenant_id", match=main.MatchValue(value=tenant_id)),
            main.FieldCondition(key="external_id", match=main.MatchValue(value=external_id))
        ]),
        limit=1
    )[0]
    return len(res) > 0

def _mark_event_processed(tenant_id: str, external_id: str):
    main.tenant_upsert(tenant_id, main.qdrant, main.EXTERNAL_EVENTS_COLLECTION, [
        main.PointStruct(
            id=str(uuid.uuid4()),
            vector=[0.0],
            payload={"tenant_id": tenant_id, "external_id": external_id, "processed_at": datetime.utcnow().isoformat()}
        )
    ])

@router.post("/google/sync-calendar", response_model=SyncResponse)
def sync_calendar(db: Client = Depends(get_db), current_user = Depends(get_current_user_from_db)):
    start_time = time.time()
    tenant_id = current_user["tenant_id"]
    
    # Check connection
    res = main.qdrant.scroll(
        collection_name=main.INTEGRATION_COLLECTION,
        scroll_filter=main.Filter(must=[
            main.FieldCondition(key="tenant_id", match=main.MatchValue(value=tenant_id)),
            main.FieldCondition(key="provider", match=main.MatchValue(value="google"))
        ]),
        limit=1
    )[0]
    
    if not res:
        raise HTTPException(status_code=400, detail="Google is not connected. Please connect your account first.")
        
    mode = res[0].payload.get("mode", "production")
    
    if mode == "demo":
        event = _get_demo_calendar_event()
    else:
        # Production mode without real token
        raise HTTPException(status_code=400, detail="Production mode failed: Valid OAuth token missing.")
        
    # Deduplication
    ext_id = event["id"]
    if _is_event_processed(tenant_id, ext_id):
        return SyncResponse(status="success", processed=0, message="No new events found.")
        
    # Process through core Capture Engine
    adapter = CalendarAdapter()
    capture_req = adapter.normalize(event)
    
    # The Capture Engine processes it
    capture_res = process_capture(capture_req, db)
    
    _mark_event_processed(tenant_id, ext_id)
    
    duration = int((time.time() - start_time) * 1000)
    log_sync_history(tenant_id, "google_calendar", 1, 0, 0, duration)
    
    return SyncResponse(status="success", processed=1, capture_response=capture_res.model_dump())


@router.post("/google/sync-gmail", response_model=SyncResponse)
def sync_gmail(db: Client = Depends(get_db), current_user = Depends(get_current_user_from_db)):
    start_time = time.time()
    tenant_id = current_user["tenant_id"]
    
    # Check connection
    res = main.qdrant.scroll(
        collection_name=main.INTEGRATION_COLLECTION,
        scroll_filter=main.Filter(must=[
            main.FieldCondition(key="tenant_id", match=main.MatchValue(value=tenant_id)),
            main.FieldCondition(key="provider", match=main.MatchValue(value="google"))
        ]),
        limit=1
    )[0]
    
    if not res:
        raise HTTPException(status_code=400, detail="Google is not connected. Please connect your account first.")
def sync_gmail(
    background_tasks: BackgroundTasks,
    db: Client = Depends(get_db), 
    current_user = Depends(get_current_user_from_db)
):
    tenant_id = current_user["tenant_id"]
    email_data = _get_demo_email_thread()
    ext_id = email_data["id"]

    if _is_event_processed(tenant_id, ext_id):
        return SyncResponse(status="success", processed=0, message="No new emails found.")

    if is_feature_enabled("use_async_jobs"):
        res = db.table("background_jobs").insert({
            "tenant_id": tenant_id,
            "job_type": "sync_gmail",
            "payload": {"email": email_data}
        }).execute()
        job_id = res.data[0]["id"]
        background_tasks.add_task(process_background_job, db, job_id, tenant_id, "sync_gmail", {"email": email_data})
        return {"status": "accepted", "message": "Gmail sync started in background.", "processed": 0}
    else:
        start_time = time.time()
        adapter = GmailAdapter()
        capture_req = adapter.normalize(email_data)
        capture_res = process_capture(capture_req, db)
        _mark_event_processed(tenant_id, ext_id)
        duration = int((time.time() - start_time) * 1000)
        log_sync_history(tenant_id, "google_gmail", 1, 0, 0, duration)
        return SyncResponse(status="success", processed=1, capture_response=capture_res.model_dump())


import csv
import io
from backend.api.v2.schemas import ProposalAction, CommitRequest, CommitDecision
from backend.api.v2.capture import commit_capture
from fastapi import BackgroundTasks

LOW_RISK_PROPOSALS = ["create_contact", "update_contact", "log_interaction", "create_memory"]

@router.post("/csv/import")
async def import_csv(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...), 
    db: Client = Depends(get_db), 
    current_user = Depends(get_current_user_from_db)
):
    start_time = time.time()
    tenant_id = current_user["tenant_id"]
    
    contents = await file.read()
    decoded = contents.decode('utf-8')
    reader = csv.DictReader(io.StringIO(decoded))
    
    processed_count = 0
    high_risk_queued = 0
    errors = 0
    
    # We will aggregate all high_risk proposals to return as a pseudo CaptureResponse for review if needed
    for row in reader:
        try:
            # Map CSV row to CaptureRequest
            row_str = ", ".join([f"{k}: {v}" for k, v in row.items()])
            content = f"[CSV Import Row]\n{row_str}"
            
            capture_req = CaptureRequest(
                input_type=CaptureInputType.typed_note,
                source=CaptureSource.import_,
                content=content,
                metadata={"filename": file.filename}
            )
            
            # 1. Proposal Engine
            capture_res = process_capture(capture_req, db)
            
            # 2. Auto-commit logic
            decisions = []
            has_high_risk = False
            for p in capture_res.proposals:
                if p.type.value in LOW_RISK_PROPOSALS:
                    decisions.append(CommitDecision(proposal_id=p.id, action=ProposalAction.accept))
                else:
                    has_high_risk = True
                    high_risk_queued += 1
            
            if decisions:
                commit_req = CommitRequest(decisions=decisions)
                commit_capture(capture_res.capture_event_id, commit_req, background_tasks, db)
                
            processed_count += 1
        except Exception as e:
            print(f"Error processing CSV row: {e}")
            errors += 1
            # Error Recovery: continue processing remaining events
            continue
            
    duration = int((time.time() - start_time) * 1000)
    log_sync_history(tenant_id, "csv_import", processed_count, 0, errors, duration)
            
    return {
        "status": "success",
        "processed": processed_count,
        "high_risk_queued": high_risk_queued,
        "errors": errors,
        "message": f"Processed {processed_count} rows. Auto-committed low-risk entities. {high_risk_queued} high-risk proposals left in review queue."
    }

@router.get("/diagnostics")
def get_diagnostics(current_user = Depends(get_current_user_from_db)):
    tenant_id = current_user["tenant_id"]
    try:
        res = main.qdrant.scroll(
            collection_name=main.SYNC_HISTORY_COLLECTION,
            scroll_filter=main.Filter(must=[
                main.FieldCondition(key="tenant_id", match=main.MatchValue(value=tenant_id))
            ]),
            limit=100
        )[0]
        
        history = [r.payload for r in res]
        history.sort(key=lambda x: x.get("timestamp", ""), reverse=True)
        
        return {
            "sync_history": history,
            "total_syncs": len(history)
        }
    except Exception as e:
        return {"error": str(e)}
