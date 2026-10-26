from fastapi import APIRouter, Depends, Request, HTTPException
from typing import Any
from supabase import Client
import time
from backend.api.deps import get_db_webhook_compatible
from backend.api.v2.capture import process_capture
from backend.adapters import adapters

router = APIRouter(prefix="/ingest", tags=["Adapter Layer"])

async def handle_ingest(adapter_name: str, request: Request, db: Client):
    adapter = adapters.get(adapter_name)
    if not adapter:
        raise HTTPException(status_code=404, detail=f"Adapter {adapter_name} not found")
        
    start_time = time.time()
    try:
        # Authenticate via adapter
        await adapter.authenticate(request)
        
        # Parse payload
        payload = await request.json()
        
        # Normalize to CaptureRequest
        capture_req = adapter.normalize(payload)
        
        # Execute business logic
        # process_capture requires db, which is authenticated 
        # (either via bearer token or api key mapped to a tenant)
        response = process_capture(capture_req, db)
        
        # Track success metrics
        adapter.record_success((time.time() - start_time) * 1000)
        return response
        
    except HTTPException:
        raise
    except Exception as e:
        adapter.record_failure(e)
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/webhook")
async def ingest_webhook(request: Request, db: Client = Depends(get_db_webhook_compatible)):
    """Generic JSON webhook ingest."""
    return await handle_ingest("webhook", request, db)

@router.post("/meet")
async def ingest_meet(request: Request, db: Client = Depends(get_db_webhook_compatible)):
    """Google Meet extension ingest."""
    return await handle_ingest("meet", request, db)

@router.post("/gmail")
async def ingest_gmail(request: Request, db: Client = Depends(get_db_webhook_compatible)):
    """Gmail push notification ingest."""
    return await handle_ingest("gmail", request, db)

@router.post("/calendar")
async def ingest_calendar(request: Request, db: Client = Depends(get_db_webhook_compatible)):
    """Calendar webhook ingest."""
    return await handle_ingest("calendar", request, db)

@router.get("/diagnostics/adapters")
def get_adapter_diagnostics():
    """Returns observability metrics for all adapters."""
    diagnostics = {}
    for name, adapter in adapters.items():
        diagnostics[name] = adapter.health()
    return diagnostics
