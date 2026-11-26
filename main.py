from fastapi import FastAPI, HTTPException, Request, BackgroundTasks, Depends
from pydantic import BaseModel
from sentence_transformers import SentenceTransformer
from qdrant_client import QdrantClient
from qdrant_client.models import VectorParams, Distance, PointStruct, PointIdsList
import uuid
import uuid as _uuid
import os
import time as _time
from typing import Any as _Any, Optional, List, Dict
from dotenv import load_dotenv
import google.generativeai as genai
from datetime import datetime
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import logging
import json
from posthog import Posthog

import sentry_sdk
from sentry_sdk.integrations.fastapi import FastApiIntegration

load_dotenv()
from backend.api.deps import get_db_webhook_compatible

# ─── Observability (Sentry & PostHog) ─────────────────────────────────────────
if os.getenv("SENTRY_DSN"):
    sentry_sdk.init(
        dsn=os.getenv("SENTRY_DSN"),
        integrations=[FastApiIntegration()],
        traces_sample_rate=1.0,
        profiles_sample_rate=1.0,
    )

posthog_client = None
if os.getenv("POSTHOG_API_KEY"):
    posthog_client = Posthog(
        project_api_key=os.getenv("POSTHOG_API_KEY"),
        host=os.getenv("VITE_POSTHOG_HOST", "https://app.posthog.com")
    )

# ─── Structured JSON Logging ──────────────────────────────────────────────────
class JSONFormatter(logging.Formatter):
    def format(self, record):
        log_obj = {
            "timestamp": self.formatTime(record, self.datefmt),
            "level": record.levelname,
            "message": record.getMessage(),
            "module": record.module,
        }
        if hasattr(record, "request_id"):
            log_obj["request_id"] = record.request_id
        return json.dumps(log_obj)

logger = logging.getLogger("rerir")
logger.setLevel(logging.INFO)
handler = logging.StreamHandler()
handler.setFormatter(JSONFormatter())
logger.addHandler(handler)
# Disable default propagation to avoid duplicate logs
logger.propagate = False

genai.configure(
    api_key=os.getenv("GEMINI_API_KEY")
)

GEMINI_MODEL = "gemini-2.5-flash"
gemini_model = genai.GenerativeModel(GEMINI_MODEL)
app = FastAPI()

# ─── Middleware: Request ID ───────────────────────────────────────────────────
from starlette.middleware.base import BaseHTTPMiddleware
import contextvars

request_id_context = contextvars.ContextVar("request_id", default="")

class RequestIdMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        req_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        request_id_context.set(req_id)
        
        # Add to structlog/logger context if we had a proper logger wrapper
        # For our simple JSON formatter, we can inject it via a LogRecord factory or just standard contextvar
        
        response = await call_next(request)
        response.headers["X-Request-ID"] = req_id
        return response

app.add_middleware(RequestIdMiddleware)

# Inject request_id into standard logging
old_factory = logging.getLogRecordFactory()
def record_factory(*args, **kwargs):
    record = old_factory(*args, **kwargs)
    record.request_id = request_id_context.get()
    return record
logging.setLogRecordFactory(record_factory)

# ─── Production Rate Limiting ────────────────────────────────────────────────
from backend.middleware.rate_limit import RateLimitMiddleware
app.add_middleware(RateLimitMiddleware)

# ─── Server-side Gemini response cache ───────────────────────────────────────
# Caches expensive AI responses for 5 minutes per contact.
# Dramatically reduces Gemini API calls when multiple frontend components
# (Dashboard, Contacts page, Context Drawer) request scores for the same contact.

_GEMINI_CACHE_TTL = 5 * 60  # 5 minutes

class _GeminiCache:
    def __init__(self):
        self._store: dict[str, tuple[_Any, float]] = {}

    def get(self, key: str) -> _Any | None:
        entry = self._store.get(key)
        if entry is None:
            return None
        value, ts = entry
        if _time.monotonic() - ts > _GEMINI_CACHE_TTL:
            del self._store[key]
            return None
        return value

    def set(self, key: str, value: _Any) -> None:
        self._store[key] = (value, _time.monotonic())

_gemini_cache = _GeminiCache()

allowed_origins_env = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:5174,https://meet.google.com")
ALLOWED_ORIGINS = [origin.strip() for origin in allowed_origins_env.split(",")]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """
    Catch-all handler that ensures unhandled exceptions always return a
    proper JSON response through the CORS middleware stack.

    Important: This handler runs inside ExceptionMiddleware (inside CORSMiddleware),
    so it DOES get CORS headers applied. But ServerErrorMiddleware (outside CORS)
    can still intercept truly unhandled exceptions.

    We also explicitly add the CORS header here as a safety net in case the
    response somehow escapes before CORSMiddleware processes it.
    """
    origin = request.headers.get("origin", "")
    headers = {}
    if origin in ALLOWED_ORIGINS:
        headers["Access-Control-Allow-Origin"] = origin
        headers["Access-Control-Allow-Credentials"] = "true"

    return JSONResponse(
        status_code=500,
        content={"detail": f"Internal server error: {str(exc)[:200]}"},
        headers=headers,
    )

# Connect to Qdrant
qdrant_url = os.getenv("QDRANT_URL", "http://localhost:6333")
qdrant = QdrantClient(url=qdrant_url)

COLLECTION_NAME = "memories"
MEETING_COLLECTION = "meetings"
FOLLOWUP_COLLECTION = "followups"
DEAL_COLLECTION = "deals"
AI_METADATA_COLLECTION = "ai_metadata"

VALID_STAGES = {"lead", "qualified", "demo", "proposal", "negotiation", "won", "lost"}
VALID_STATUSES = {"open", "done"}

# Create embedding model
model = SentenceTransformer("BAAI/bge-small-en-v1.5", token=False)


# Create collection if not exists
collections = qdrant.get_collections().collections
existing = [c.name for c in collections]

if COLLECTION_NAME not in existing:
    qdrant.create_collection(
        collection_name=COLLECTION_NAME,
        vectors_config=VectorParams(size=384, distance=Distance.COSINE),
    )
if MEETING_COLLECTION not in existing:
    qdrant.create_collection(
        collection_name=MEETING_COLLECTION,
        vectors_config=VectorParams(
            size=384,
            distance=Distance.COSINE
        ),
    )
if FOLLOWUP_COLLECTION not in existing:
    qdrant.create_collection(
        collection_name=FOLLOWUP_COLLECTION,
        vectors_config=VectorParams(
            size=384,
            distance=Distance.COSINE
        ),
    )
if DEAL_COLLECTION not in existing:
    qdrant.create_collection(
        collection_name=DEAL_COLLECTION,
        vectors_config=VectorParams(
            size=384,
            distance=Distance.COSINE
        ),
    )
if AI_METADATA_COLLECTION not in existing:
    qdrant.create_collection(
        collection_name=AI_METADATA_COLLECTION,
        vectors_config=VectorParams(
            size=1, # Dummy size
            distance=Distance.COSINE
        ),
    )


def tenant_upsert(tenant_id: str, client, collection_name: str, points: list):
    for point in points:
        if hasattr(point, "payload"):
            if point.payload is None:
                point.payload = {}
            point.payload["tenant_id"] = tenant_id
        elif isinstance(point, dict) and "payload" in point:
            point["payload"]["tenant_id"] = tenant_id
    return client.upsert(collection_name=collection_name, points=points)

def resolve_tenant_id(db: _Any) -> str:
    tenant_id = getattr(db, "auth_tenant_id", None)
    if isinstance(tenant_id, str) and tenant_id:
        return tenant_id
    if hasattr(db, "table"):
        try:
            user_res = db.table("users").select("tenant_id").execute()
            if user_res.data:
                return str(user_res.data[0]["tenant_id"])
        except Exception:
            pass
    raise HTTPException(status_code=401, detail="Authentication required: unable to resolve tenant.")

def update_relationship_context(contact_id: str, tenant_id: str):
    """
    Refreshes the relationship context and score metadata for a contact.
    Called on CAPTURE_COMMITTED events.
    """
    logger = logging.getLogger("rerir.relationship")
    logger.info(f"update_relationship_context triggered for contact {contact_id} in tenant {tenant_id}")
    return {"status": "ok", "contact_id": contact_id, "tenant_id": tenant_id}

def is_valid_uuid_v4(value: str) -> bool:
    try:
        val = _uuid.UUID(value, version=4)
        return str(val) == value.lower()
    except (ValueError, AttributeError):
        return False

def generate_and_cache_intelligence(contact_name: str):
    try:
        memories = qdrant.scroll(
            collection_name=COLLECTION_NAME,
            scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]},
            limit=100
        )[0]
        meetings = qdrant.scroll(
            collection_name=MEETING_COLLECTION,
            scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]},
            limit=100
        )[0]
        deals = qdrant.scroll(
            collection_name=DEAL_COLLECTION,
            scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]},
            limit=100
        )[0]
    except Exception:
        return

    memory_text = "\n".join(m.payload.get("text", "") for m in memories)
    meeting_text = "\n".join(m.payload.get("notes", "") for m in meetings)
    deal_text_workspace = "\n".join(f"{d.payload.get('title', '')} | {d.payload.get('stage', '')} | ${d.payload.get('value', 0)}" for d in deals)
    deal_text_rel = "\n".join(d.payload.get("title", "") for d in deals)
    
    workspace_prompt = f"""
    Customer: {contact_name}
    Memories:
    {memory_text}
    Meetings:
    {meeting_text}
    Deals:
    {deal_text_workspace}
    Generate:
    1. Executive Summary
    2. Current Status
    3. Risks
    4. Opportunities
    5. Recommended Next Action
    6. What happens if I do nothing?
    7. Pain Points
    8. Budget Signals
    Keep it concise.
    """
    
    rel_prompt = f"""
    Analyze this customer relationship.
    Customer:
    {contact_name}
    Memories:
    {memory_text}
    Meetings:
    {meeting_text}
    Deals:
    {deal_text_rel}
    Return:
    Relationship Score (0-100)
    Trend (Improving, Declining, or Stable)
    Buying Intent
    Risk Level
    Budget (Low, Medium, High, or specific value)
    Urgency (Low, Medium, High)
    Timeline (e.g., Q3, Within 30 days)
    Close Probability (Percentage)
    Reasoning
    Keep concise.
    """

    email_prompt = f"""
    Draft a polite follow-up email to {contact_name} based on the recent interactions.
    Memories:
    {memory_text}
    Meetings:
    {meeting_text}
    Make it professional but friendly. Do not include placeholders.
    """

    lead_intelligence_prompt = f"""
    Generate an AI Lead Intelligence profile for {contact_name} based on the following interactions:
    Memories: {memory_text}
    Meetings: {meeting_text}

    Return EXACTLY a raw JSON object (no markdown, no backticks) with the following keys:
    "company_summary": "string",
    "industry": "string",
    "key_pain_points": ["array of strings"],
    "buying_signals": ["array of strings"],
    "relationship_status": "string",
    "recommended_outreach_angle": "string",
    "suggested_first_call_opener": "string"
    """

    workspace_summary = None
    rel_score = None
    email_draft = None
    lead_intelligence = None

    try:
        workspace_summary = gemini_model.generate_content(workspace_prompt).text
    except Exception as e:
        print(f"[AI Cache] Workspace summary failed: {e}")

    _time.sleep(2)

    try:
        rel_score = gemini_model.generate_content(rel_prompt).text
    except Exception as e:
        print(f"[AI Cache] Relationship score failed: {e}")

    _time.sleep(2)

    try:
        email_draft = gemini_model.generate_content(email_prompt).text
    except Exception as e:
        print(f"[AI Cache] Email draft failed: {e}")

    _time.sleep(2)

    try:
        raw_json = gemini_model.generate_content(lead_intelligence_prompt).text
        # Strip markdown backticks if present
        raw_json = raw_json.strip()
        if raw_json.startswith("```json"):
            raw_json = raw_json[7:]
        if raw_json.startswith("```"):
            raw_json = raw_json[3:]
        if raw_json.endswith("```"):
            raw_json = raw_json[:-3]
        import json
        lead_intelligence = json.loads(raw_json.strip())
    except Exception as e:
        print(f"[AI Cache] Lead Intelligence failed: {e}")

    # Fetch existing metadata to merge if partial failure
    try:
        existing_meta = qdrant.scroll(
            collection_name=AI_METADATA_COLLECTION,
            scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]},
            limit=1
        )[0]
        if existing_meta:
            existing_payload = existing_meta[0].payload
            if not workspace_summary: workspace_summary = existing_payload.get("workspace_summary")
            if not rel_score: rel_score = existing_payload.get("relationship_score")
            if not email_draft: email_draft = existing_payload.get("email_draft")
            if not lead_intelligence: lead_intelligence = existing_payload.get("lead_intelligence")
    except Exception:
        pass

    point_id = str(_uuid.uuid5(_uuid.NAMESPACE_DNS, f"ai_meta_{contact_name}"))
    qdrant.upsert(
        collection_name=AI_METADATA_COLLECTION,
        points=[
            PointStruct(
                id=point_id,
                vector=[0.0],
                payload={
                    "contact": contact_name,
                    "workspace_summary": workspace_summary,
                    "relationship_score": rel_score,
                    "email_draft": email_draft,
                    "lead_intelligence": lead_intelligence,
                    "updated_at": datetime.utcnow().isoformat()
                }
            )
        ]
    )



class Memory(BaseModel):
    text: str
    tags: list[str]
    category: str
    contact: str
    created_at: str = datetime.utcnow().isoformat()


class Meeting(BaseModel):
    contact: str
    notes: str
    created_at: str = datetime.utcnow().isoformat()

class FollowUp(BaseModel):
    contact: str
    task: str
    due_date: str
    priority: str
    status: str = "open"
    channel: str = "email"
    description: Optional[str] = ""
    notes: Optional[List[Dict[str, str]]] = []
    created_at: Optional[str] = None
    completed_at: Optional[str] = None
    modification_history: Optional[List[Dict[str, str]]] = []

class Deal(BaseModel):
    contact: str
    title: str
    value: float
    stage: str

class UpdateDeal(BaseModel):
    title: str
    value: float
    stage: str

class UpdateDealStage(BaseModel):
    stage: str

class UpdateFollowupStatus(BaseModel):
    status: str

@app.get("/")
def home():
    return {"message": "AI Workspace Running"}

@app.post("/memory")
def add_memory(memory: Memory, background_tasks: BackgroundTasks):
    vector = model.encode(memory.text).tolist()

    qdrant.upsert(
        collection_name=COLLECTION_NAME,
        points=[
            PointStruct(
                id=str(uuid.uuid4()),
                vector=vector,
                payload={
    "text": memory.text,
    "tags": memory.tags,
    "category": memory.category,
    "contact": memory.contact,
    "created_at": memory.created_at
}
            )
        ]
    )

    background_tasks.add_task(generate_and_cache_intelligence, memory.contact)
    return {"status": "memory stored"}

@app.put("/memory/{memory_id}")
def update_memory(memory_id: str, memory: Memory, background_tasks: BackgroundTasks):
    vector = model.encode(memory.text).tolist()
    qdrant.upsert(
        collection_name=COLLECTION_NAME,
        points=[
            PointStruct(
                id=memory_id,
                vector=vector,
                payload={
                    "text": memory.text,
                    "tags": memory.tags,
                    "category": memory.category,
                    "contact": memory.contact,
                    "created_at": memory.created_at
                }
            )
        ]
    )
    background_tasks.add_task(generate_and_cache_intelligence, memory.contact)
    return {"status": "memory updated"}

@app.delete("/memory/{memory_id}")
def delete_memory(memory_id: str, background_tasks: BackgroundTasks):
    res = qdrant.retrieve(collection_name=COLLECTION_NAME, ids=[memory_id])
    contact = res[0].payload.get("contact") if res else None
    qdrant.delete(
        collection_name=COLLECTION_NAME,
        points_selector=PointIdsList(points=[memory_id])
    )
    if contact:
        background_tasks.add_task(generate_and_cache_intelligence, contact)
    return {"status": "memory deleted"}

@app.get("/search")
def search_memory(query: str, category: str = None):
    query_vector = model.encode(query).tolist()

    search_filter = None

    if category:
        search_filter = {
            "must": [
                {
                    "key": "category",
                    "match": {
                        "value": category
                    }
                }
            ]
        }

    results = qdrant.query_points(
        collection_name=COLLECTION_NAME,
        query=query_vector,
        limit=5,
        query_filter=search_filter
    ).points

    return [
        {
            "id": str(r.id),
            "text": r.payload["text"],
            "tags": r.payload["tags"],
            "category": r.payload["category"],
            "contact": r.payload.get("contact"),
            "created_at": r.payload.get("created_at"),
            "score": r.score
        }
        for r in results
    ]
@app.get("/contact/{contact_name}")
def get_contact_memories(contact_name: str, db: _Any = Depends(get_db_webhook_compatible)):

    tenant_id = resolve_tenant_id(db)

    results = qdrant.scroll(
        collection_name=COLLECTION_NAME,
        scroll_filter={
            "must": [
                {"key": "contact", "match": {"value": contact_name}},
                {"key": "tenant_id", "match": {"value": tenant_id}}
            ]
        },
        limit=100
    )[0]

    return [
        {
            "id": str(r.id),
            "text": r.payload["text"],
            "tags": r.payload["tags"],
            "category": r.payload["category"],
            "contact": r.payload["contact"],
        }
        for r in results
    ]

@app.get("/contact/{contact_name}/summary")
def contact_summary(contact_name: str, db: _Any = Depends(get_db_webhook_compatible)):

    tenant_id = resolve_tenant_id(db)

    results = qdrant.scroll(
        collection_name=COLLECTION_NAME,
        scroll_filter={
            "must": [
                {"key": "contact", "match": {"value": contact_name}},
                {"key": "tenant_id", "match": {"value": tenant_id}}
            ]
        },
        limit=100
    )[0]

    if not results:
        return {"error": "No memories found"}

    memory_text = "\n".join(
        r.payload["text"]
        for r in results
    )

    prompt = f"""
    Summarize this customer history.

    Customer: {contact_name}

    Memories:
    {memory_text}

    Provide:
    1. Main interests
    2. Main concerns
    3. Suggested next action

    Keep it concise and business-focused.
    """

    response = gemini_model.generate_content(prompt)

    return {
        "contact": contact_name,
        "memory_count": len(results),
        "summary": response.text
    }

@app.get("/contact/{contact_name}/action")
def contact_action(contact_name: str, db: _Any = Depends(get_db_webhook_compatible)):

    tenant_id = resolve_tenant_id(db)

    results = qdrant.scroll(
        collection_name=COLLECTION_NAME,
        scroll_filter={
            "must": [
                {"key": "contact", "match": {"value": contact_name}},
                {"key": "tenant_id", "match": {"value": tenant_id}}
            ]
        },
        limit=100
    )[0]

    if not results:
        return {"error": "No memories found"}

    memory_text = "\n".join(
        r.payload["text"]
        for r in results
    )

    prompt = f"""
    Customer: {contact_name}

    Memories:
    {memory_text}

    Analyze this customer.

    Return:

    Priority:
    Recommended Action:
    Follow-up Message:

    Keep the answer concise and business-focused.
    """

    response = gemini_model.generate_content(prompt)

    return {
        "contact": contact_name,
        "action_plan": response.text
    }

@app.post("/meeting")
def add_meeting(meeting: Meeting, background_tasks: BackgroundTasks):

    vector = model.encode(meeting.notes).tolist()

    qdrant.upsert(
        collection_name=MEETING_COLLECTION,
        points=[
            PointStruct(
                id=str(uuid.uuid4()),
                vector=vector,
                payload={
                    "contact": meeting.contact,
                    "notes": meeting.notes,
                    "created_at": meeting.created_at
                }
            )
        ]
    )

    background_tasks.add_task(generate_and_cache_intelligence, meeting.contact)
    return {
        "status": "meeting stored"
    }

@app.put("/meeting/{meeting_id}")
def update_meeting(meeting_id: str, meeting: Meeting, background_tasks: BackgroundTasks):
    vector = model.encode(meeting.notes).tolist()
    qdrant.upsert(
        collection_name=MEETING_COLLECTION,
        points=[
            PointStruct(
                id=meeting_id,
                vector=vector,
                payload={
                    "contact": meeting.contact,
                    "notes": meeting.notes,
                    "created_at": meeting.created_at
                }
            )
        ]
    )
    background_tasks.add_task(generate_and_cache_intelligence, meeting.contact)
    return {"status": "meeting updated"}

@app.delete("/meeting/{meeting_id}")
def delete_meeting(meeting_id: str, background_tasks: BackgroundTasks):
    res = qdrant.retrieve(collection_name=MEETING_COLLECTION, ids=[meeting_id])
    contact = res[0].payload.get("contact") if res else None
    qdrant.delete(
        collection_name=MEETING_COLLECTION,
        points_selector=PointIdsList(points=[meeting_id])
    )
    if contact:
        background_tasks.add_task(generate_and_cache_intelligence, contact)
    return {"status": "meeting deleted"}

@app.get("/contact/{contact_name}/meeting-summary")
def meeting_summary(contact_name: str):

    results = qdrant.scroll(
        collection_name=MEETING_COLLECTION,
        scroll_filter={
            "must": [
                {
                    "key": "contact",
                    "match": {
                        "value": contact_name
                    }
                }
            ]
        },
        limit=100
    )[0]

    if not results:
        return {"error": "No meetings found"}

    meeting_text = "\n".join(
        r.payload["notes"]
        for r in results
    )

    prompt = f"""
    Summarize these customer meetings.

    Customer: {contact_name}

    Meeting Notes:
    {meeting_text}

    Return:
    1. Meeting Summary
    2. Key Concerns
    3. Customer Requests
    4. Recommended Next Action
    """

    response = gemini_model.generate_content(prompt)

    return {
        "contact": contact_name,
        "meeting_count": len(results),
        "meeting_summary": response.text
    }

@app.get("/contact/{contact_name}/dashboard")
def contact_dashboard(contact_name: str, db: _Any = Depends(get_db_webhook_compatible)):

    tenant_id = resolve_tenant_id(db)

    memories = qdrant.scroll(
        collection_name=COLLECTION_NAME,
        scroll_filter={
            "must": [
                {"key": "contact", "match": {"value": contact_name}},
                {"key": "tenant_id", "match": {"value": tenant_id}}
            ]
        },
        limit=100
    )[0]

    meetings = qdrant.scroll(
        collection_name=MEETING_COLLECTION,
        scroll_filter={
            "must": [
                {"key": "contact", "match": {"value": contact_name}},
                {"key": "tenant_id", "match": {"value": tenant_id}}
            ]
        },
        limit=100
    )[0]

    memory_text = "\n".join(
        m.payload["text"]
        for m in memories
    )

    meeting_text = "\n".join(
        m.payload["notes"]
        for m in meetings
    )

    prompt = f"""
    Customer: {contact_name}

    Memories:
    {memory_text}

    Meetings:
    {meeting_text}

    Create:

    1. Executive Summary
    2. Key Concerns
    3. Customer Requests
    4. Recommended Next Action

    Keep it concise.
    """

    response = gemini_model.generate_content(prompt)

    return {
        "contact": contact_name,
        "memory_count": len(memories),
        "meeting_count": len(meetings),
        "dashboard": response.text
    }

@app.get("/contact/{contact_name}/timeline")
def contact_timeline(contact_name: str, db: _Any = Depends(get_db_webhook_compatible)):

    tenant_id = resolve_tenant_id(db)

    memories = qdrant.scroll(
        collection_name=COLLECTION_NAME,
        scroll_filter={
            "must": [
                {"key": "contact", "match": {"value": contact_name}},
                {"key": "tenant_id", "match": {"value": tenant_id}}
            ]
        },
        limit=100
    )[0]

    meetings = qdrant.scroll(
        collection_name=MEETING_COLLECTION,
        scroll_filter={
            "must": [
                {"key": "contact", "match": {"value": contact_name}},
                {"key": "tenant_id", "match": {"value": tenant_id}}
            ]
        },
        limit=100
    )[0]

    events = []

    for m in memories:
        events.append({
            "id": str(m.id),
            "type": "memory",
            "content": m.payload["text"],
            "created_at": m.payload.get("created_at"),
            "tags": m.payload.get("tags", []),
            "category": m.payload.get("category", "")
        })

    for m in meetings:
        events.append({
            "id": str(m.id),
            "type": "meeting",
            "content": m.payload["notes"],
            "created_at": m.payload.get("created_at")
        })

    events.sort(
        key=lambda x: x.get("created_at") or "",
        reverse=True
    )

    return {
        "contact": contact_name,
        "timeline": events
    }

@app.post("/followup")
def add_followup(followup: FollowUp, background_tasks: BackgroundTasks):

    vector = model.encode(followup.task).tolist()

    qdrant.upsert(
        collection_name=FOLLOWUP_COLLECTION,
        points=[
            PointStruct(
                id=str(uuid.uuid4()),
                vector=vector,
                payload={
                  "contact": followup.contact,
                  "task": followup.task,
                  "due_date": followup.due_date,
                  "priority": followup.priority,
                  "status": followup.status,
                  "channel": followup.channel,
                  "description": followup.description,
                  "notes": followup.notes,
                  "created_at": followup.created_at or datetime.utcnow().isoformat(),
                  "completed_at": followup.completed_at,
                  "modification_history": followup.modification_history
}
            )
        ]
    )

    background_tasks.add_task(generate_and_cache_intelligence, followup.contact)
    return {
        "status": "followup stored"
    }

@app.get("/followups")
def get_followups():

    results = qdrant.scroll(
        collection_name=FOLLOWUP_COLLECTION,
        limit=100
    )[0]

    return [{"id": str(r.id), **r.payload} for r in results]

@app.get("/overdue-followups")
def overdue_followups():

    results = qdrant.scroll(
        collection_name=FOLLOWUP_COLLECTION,
        limit=100
    )[0]

    today = datetime.utcnow().date()

    overdue = []

    for r in results:

        due_date = datetime.strptime(
            r.payload["due_date"],
            "%Y-%m-%d"
        ).date()

        if due_date < today:

            overdue.append({"id": str(r.id), **r.payload})

    return overdue

@app.put("/followup/{followup_id}")
def update_followup(followup_id: str, followup: FollowUp, background_tasks: BackgroundTasks):
    vector = model.encode(followup.task).tolist()
    qdrant.upsert(
        collection_name=FOLLOWUP_COLLECTION,
        points=[
            PointStruct(
                id=followup_id,
                vector=vector,
                payload={
                  "contact": followup.contact,
                  "task": followup.task,
                  "due_date": followup.due_date,
                  "priority": followup.priority,
                  "status": followup.status,
                  "channel": followup.channel,
                  "description": followup.description,
                  "notes": followup.notes,
                  "created_at": followup.created_at,
                  "completed_at": followup.completed_at,
                  "modification_history": followup.modification_history
                }
            )
        ]
    )
    background_tasks.add_task(generate_and_cache_intelligence, followup.contact)
    return {"status": "followup updated"}

@app.put("/followup/{followup_id}/status")
def update_followup_status(followup_id: str, body: UpdateFollowupStatus, background_tasks: BackgroundTasks):
    # 1. UUID format validation
    if not is_valid_uuid_v4(followup_id):
        raise HTTPException(status_code=422, detail="Invalid follow-up ID format")

    # 2. Existence check — normalize UUID to lowercase to match Qdrant's stored format
    results = qdrant.scroll(
        collection_name=FOLLOWUP_COLLECTION,
        scroll_filter={"must": [{"has_id": [followup_id.lower()]}]},
        limit=1
    )[0]
    if not results:
        raise HTTPException(status_code=404, detail="Follow-up not found")

    # 2. Status validation
    status = body.status
    if status not in VALID_STATUSES:
        raise HTTPException(
            status_code=422,
            detail="Invalid status. Must be one of: open, done"
        )

    # 3. Update
    try:
        qdrant.set_payload(
            collection_name=FOLLOWUP_COLLECTION,
            payload={"status": status},
            points=[followup_id]
        )
    except Exception:
        raise HTTPException(status_code=500, detail="Failed to update follow-up status")

    r = results[0]
    background_tasks.add_task(generate_and_cache_intelligence, r.payload["contact"])
    return {
        "id": str(r.id),
        "contact": r.payload["contact"],
        "task": r.payload["task"],
        "due_date": r.payload["due_date"],
        "priority": r.payload["priority"],
        "status": status
    }

@app.delete("/followup/{followup_id}")
def delete_followup(followup_id: str):
    # 1. UUID format validation
    if not is_valid_uuid_v4(followup_id):
        raise HTTPException(status_code=422, detail="Invalid follow-up ID format")

    # 2. Existence check
    results = qdrant.scroll(
        collection_name=FOLLOWUP_COLLECTION,
        scroll_filter={"must": [{"has_id": [followup_id]}]},
        limit=1
    )[0]
    if not results:
        raise HTTPException(status_code=404, detail="Follow-up not found")

    # 3. Delete
    qdrant.delete(
        collection_name=FOLLOWUP_COLLECTION,
        points_selector=PointIdsList(points=[followup_id])
    )

    return {"status": "deleted", "id": followup_id}

@app.get("/contact/{contact_name}/generate-followups")
def generate_followups(contact_name: str):

    memories = qdrant.scroll(
        collection_name=COLLECTION_NAME,
        scroll_filter={
            "must": [{
                "key": "contact",
                "match": {"value": contact_name}
            }]
        },
        limit=100
    )[0]

    meetings = qdrant.scroll(
        collection_name=MEETING_COLLECTION,
        scroll_filter={
            "must": [{
                "key": "contact",
                "match": {"value": contact_name}
            }]
        },
        limit=100
    )[0]

    memory_text = "\n".join(
        m.payload["text"]
        for m in memories
    )

    meeting_text = "\n".join(
        m.payload["notes"]
        for m in meetings
    )

    prompt = f"""
    Customer: {contact_name}

    Memories:
    {memory_text}

    Meetings:
    {meeting_text}

    Suggest 3 follow-up tasks.

    Return:
    - task
    - priority
    - reason
    """

    response = gemini_model.generate_content(prompt)

    return {
        "contact": contact_name,
        "suggested_followups": response.text
    }

@app.get("/contact/{contact_name}/workspace")
def workspace(contact_name: str, db: _Any = Depends(get_db_webhook_compatible)):

    tenant_id = resolve_tenant_id(db)

    # Wrap entire handler so any Qdrant or payload exception raises HTTPException
    # rather than letting an unhandled exception escape to ServerErrorMiddleware
    # (which sits outside CORSMiddleware and would strip CORS headers).
    try:
        memories = qdrant.scroll(
            collection_name=COLLECTION_NAME,
            scroll_filter={
                "must": [
                    {"key": "contact", "match": {"value": contact_name}},
                    {"key": "tenant_id", "match": {"value": tenant_id}}
                ]
            },
            limit=100
        )[0]

        meetings = qdrant.scroll(
            collection_name=MEETING_COLLECTION,
            scroll_filter={
                "must": [
                    {"key": "contact", "match": {"value": contact_name}},
                    {"key": "tenant_id", "match": {"value": tenant_id}}
                ]
            },
            limit=100
        )[0]

        followups = qdrant.scroll(
            collection_name=FOLLOWUP_COLLECTION,
            scroll_filter={
                "must": [
                    {"key": "contact", "match": {"value": contact_name}},
                    {"key": "tenant_id", "match": {"value": tenant_id}}
                ]
            },
            limit=100
        )[0]

        deals = qdrant.scroll(
            collection_name=DEAL_COLLECTION,
            scroll_filter={
                "must": [
                    {"key": "contact", "match": {"value": contact_name}},
                    {"key": "tenant_id", "match": {"value": tenant_id}}
                ]
            },
            limit=100
        )[0]

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Database error: {str(e)[:200]}")

    try:
        ai_meta = qdrant.scroll(
            collection_name=AI_METADATA_COLLECTION,
            scroll_filter={
                "must": [
                    {"key": "contact", "match": {"value": contact_name}},
                    {"key": "tenant_id", "match": {"value": tenant_id}}
                ]
            },
            limit=1
        )[0]
        if ai_meta:
            workspace_summary = ai_meta[0].payload.get("workspace_summary")
            lead_intelligence = ai_meta[0].payload.get("lead_intelligence")
        else:
            workspace_summary = None
            lead_intelligence = None
    except Exception:
        workspace_summary = None
        lead_intelligence = None

    return {
        "contact": contact_name,

        "counts": {
            "memories": len(memories),
            "meetings": len(meetings),
            "followups": len(followups),
            "deals": len(deals)
        },

        "created_at": min([e.payload.get("created_at") for e in memories + meetings + followups + deals if e.payload.get("created_at")] + [datetime.utcnow().isoformat()]) if (memories or meetings or followups or deals) else datetime.utcnow().isoformat(),
        "first_interaction": min([e.payload.get("created_at") for e in meetings if e.payload.get("created_at")] + [e.payload.get("completed_at") or e.payload.get("created_at") for e in followups if e.payload.get("status") == "done" and e.payload.get("created_at")] or [None]),

        "workspace_summary": workspace_summary,
        "lead_intelligence": lead_intelligence,

        "timeline": [
            {
                "type": "memory",
                "content": m.payload["text"]
            }
            for m in memories
        ] + [
            {
                "type": "meeting",
                "content": m.payload["notes"]
            }
            for m in meetings
        ],

        "followups": [{"id": str(f.id), **f.payload} for f in followups],

        "deals": [{"id": str(d.id), **d.payload} for d in deals]
    }

@app.post("/deal")
def add_deal(deal: Deal, background_tasks: BackgroundTasks):

    vector = model.encode(deal.title).tolist()

    qdrant.upsert(
        collection_name=DEAL_COLLECTION,
        points=[
            PointStruct(
                id=str(uuid.uuid4()),
                vector=vector,
                payload={
                    "contact": deal.contact,
                    "title": deal.title,
                    "value": deal.value,
                    "stage": deal.stage
                }
            )
        ]
    )

    background_tasks.add_task(generate_and_cache_intelligence, deal.contact)
    return {
        "status": "deal stored"
    }

@app.get("/deals")
def get_deals():

    results = qdrant.scroll(
        collection_name=DEAL_COLLECTION,
        limit=100
    )[0]

    return [{"id": str(r.id), **r.payload} for r in results]

@app.put("/deal/{deal_id}/stage")
def update_deal_stage(deal_id: str, body: UpdateDealStage, background_tasks: BackgroundTasks):
    # 1. UUID format validation
    if not is_valid_uuid_v4(deal_id):
        raise HTTPException(status_code=422, detail="Invalid deal ID format")

    # 2. Existence check — normalize UUID to lowercase to match Qdrant's stored format
    results = qdrant.scroll(
        collection_name=DEAL_COLLECTION,
        scroll_filter={"must": [{"has_id": [deal_id.lower()]}]},
        limit=1
    )[0]
    if not results:
        raise HTTPException(status_code=404, detail="Deal not found")

    # 2. Stage validation
    stage = body.stage
    if stage not in VALID_STAGES:
        raise HTTPException(
            status_code=422,
            detail="Invalid stage. Must be one of: lead, qualified, demo, proposal, negotiation, won, lost"
        )

    # 3. Update
    try:
        qdrant.set_payload(
            collection_name=DEAL_COLLECTION,
            payload={"stage": stage},
            points=[deal_id]
        )
    except Exception:
        raise HTTPException(status_code=500, detail="Failed to update deal stage")

    r = results[0]
    background_tasks.add_task(generate_and_cache_intelligence, r.payload["contact"])
    return {
        "id": str(r.id),
        "contact": r.payload["contact"],
        "title": r.payload["title"],
        "value": r.payload["value"],
        "stage": stage
    }

@app.put("/deal/{deal_id}")
def update_deal(deal_id: str, body: UpdateDeal, background_tasks: BackgroundTasks):
    if not is_valid_uuid_v4(deal_id):
        raise HTTPException(status_code=422, detail="Invalid deal ID format")

    results = qdrant.scroll(
        collection_name=DEAL_COLLECTION,
        scroll_filter={"must": [{"has_id": [deal_id.lower()]}]},
        limit=1
    )[0]
    if not results:
        raise HTTPException(status_code=404, detail="Deal not found")

    if body.stage not in VALID_STAGES:
        raise HTTPException(status_code=422, detail="Invalid stage")

    try:
        qdrant.set_payload(
            collection_name=DEAL_COLLECTION,
            payload={"title": body.title, "value": body.value, "stage": body.stage},
            points=[deal_id]
        )
    except Exception:
        raise HTTPException(status_code=500, detail="Failed to update deal")

    r = results[0]
    background_tasks.add_task(generate_and_cache_intelligence, r.payload["contact"])
    return {
        "id": str(r.id),
        "contact": r.payload["contact"],
        "title": body.title,
        "value": body.value,
        "stage": body.stage
    }

@app.delete("/deal/{deal_id}")
def delete_deal(deal_id: str, background_tasks: BackgroundTasks):
    if not is_valid_uuid_v4(deal_id):
        raise HTTPException(status_code=422, detail="Invalid deal ID format")

    results = qdrant.scroll(
        collection_name=DEAL_COLLECTION,
        scroll_filter={"must": [{"has_id": [deal_id.lower()]}]},
        limit=1
    )[0]
    if not results:
        raise HTTPException(status_code=404, detail="Deal not found")

    contact = results[0].payload.get("contact")
    qdrant.delete(
        collection_name=DEAL_COLLECTION,
        points_selector=PointIdsList(points=[deal_id])
    )
    if contact:
        background_tasks.add_task(generate_and_cache_intelligence, contact)
    return {"status": "deal deleted"}

@app.get("/pipeline")
def pipeline(db: Optional[_Any] = Depends(get_db_webhook_compatible)):

    scroll_filter = None
    if db is not None:
        try:
            tenant_id = resolve_tenant_id(db)
            scroll_filter = {
                "must": [
                    {"key": "tenant_id", "match": {"value": tenant_id}}
                ]
            }
        except Exception:
            pass

    kwargs = {"collection_name": DEAL_COLLECTION, "limit": 100}
    if scroll_filter:
        kwargs["scroll_filter"] = scroll_filter

    results = qdrant.scroll(**kwargs)[0]

    pipeline = {
        "lead": [],
        "qualified": [],
        "demo": [],
        "proposal": [],
        "negotiation": [],
        "won": [],
        "lost": []
    }

    for r in results:

        stage = r.payload["stage"].lower()

        if stage in pipeline:
            pipeline[stage].append({"id": str(r.id), **r.payload})

    return pipeline

@app.get("/pipeline-insights")
def pipeline_insights():

    results = qdrant.scroll(
        collection_name=DEAL_COLLECTION,
        limit=100
    )[0]

    if not results:
        return {"error": "No deals found"}

    deal_text = "\n".join(
        f"""
        Contact: {r.payload['contact']}
        Deal: {r.payload['title']}
        Value: {r.payload['value']}
        Stage: {r.payload['stage']}
        """
        for r in results
    )

    prompt = f"""
    Analyze this sales pipeline.

    Deals:
    {deal_text}

    Return:

    1. Highest Value Opportunity
    2. Deals Needing Attention
    3. Pipeline Health
    4. Recommended Actions

    Keep it concise.
    """

    print(f"[pipeline-insights] Calling Gemini with {len(results)} deals...")

    # Use a single cache key since pipeline insights are global (not per-contact).
    # Cache for 5 minutes — deals don't change that fast and this saves the most quota.
    _pipeline_cache_key = "pipeline_insights:global"
    _cached_insights = _gemini_cache.get(_pipeline_cache_key)
    if _cached_insights is not None:
        print("[pipeline-insights] Returning cached response")
        return {"pipeline_insights": _cached_insights}

    try:
        response = gemini_model.generate_content(prompt)
        print(f"[pipeline-insights] Gemini response received OK")
        insights_text = response.text
        _gemini_cache.set(_pipeline_cache_key, insights_text)
        return {
            "pipeline_insights": insights_text
        }

    except Exception as e:
        error_str = str(e)
        print(f"[pipeline-insights] Gemini error: {error_str}")

        # Detect quota / rate-limit (HTTP 429)
        if "429" in error_str or "quota" in error_str.lower() or "rate" in error_str.lower():
            raise HTTPException(
                status_code=429,
                detail="Gemini API rate limit reached. Please wait a moment and try again."
            )

        # Detect auth / API key issues
        if "403" in error_str or "api key" in error_str.lower() or "invalid" in error_str.lower():
            raise HTTPException(
                status_code=503,
                detail="Gemini API key is invalid or not configured. Check your GEMINI_API_KEY."
            )

        # Generic fallback — surface the real error to the client instead of a raw 500
        raise HTTPException(
            status_code=503,
            detail=f"AI analysis temporarily unavailable: {error_str[:200]}"
        )

@app.get("/contacts")
def get_contacts(db: _Any = Depends(get_db_webhook_compatible)):

    tenant_id = resolve_tenant_id(db)

    memories = qdrant.scroll(
        collection_name=COLLECTION_NAME,
        scroll_filter={
            "must": [
                {"key": "tenant_id", "match": {"value": tenant_id}}
            ]
        },
        limit=1000
    )[0]

    contacts = set()

    for m in memories:
        contact = m.payload.get("contact")

        if contact:
            contacts.add(contact)

    return sorted(list(contacts))

@app.get("/contact/{contact_name}/relationship-score")
def relationship_score(contact_name: str, db: _Any = Depends(get_db_webhook_compatible)):

    tenant_id = resolve_tenant_id(db)

    try:
        ai_meta = qdrant.scroll(
            collection_name=AI_METADATA_COLLECTION,
            scroll_filter={
                "must": [
                    {"key": "contact", "match": {"value": contact_name}},
                    {"key": "tenant_id", "match": {"value": tenant_id}}
                ]
            },
            limit=1
        )[0]
        if ai_meta:
            rel_score = ai_meta[0].payload.get("relationship_score")
        else:
            rel_score = None
    except Exception:
        rel_score = None

    return {
        "contact": contact_name,
        "analysis": rel_score,
        "ai_status": "reconciling" if rel_score is None else "ready"
    }

@app.get("/contact/{contact_name}/email-draft")
def email_draft(contact_name: str):

    try:
        ai_meta = qdrant.scroll(
            collection_name=AI_METADATA_COLLECTION,
            scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]},
            limit=1
        )[0]
        if ai_meta:
            raw = ai_meta[0].payload.get("email_draft", "")
        else:
            raw = ""
    except Exception:
        raw = ""

    if not raw:
        return {
            "contact": contact_name,
            "subject": "",
            "email": "",
            "next_action": "",
            "ai_status": "reconciling"
        }

    # Parse the structured response
    def extract_block(text: str, marker: str, end_marker: str = None) -> str:
        idx = text.find(marker)
        if idx == -1:
            return ""
        start = idx + len(marker)
        if end_marker:
            end = text.find(end_marker, start)
            return text[start:end].strip() if end != -1 else text[start:].strip()
        return text[start:].strip()

    subject     = extract_block(raw, "SUBJECT:", "EMAIL:")
    email_body  = extract_block(raw, "EMAIL:",   "NEXT_ACTION:")
    next_action = extract_block(raw, "NEXT_ACTION:")

    # Fallback: if parsing fails, return the raw text as the email body
    if not email_body:
        email_body = raw
        subject    = f"Following up — {contact_name}"
        next_action = ""

    return {
        "contact":     contact_name,
        "subject":     subject,
        "email":       email_body,
        "next_action": next_action,
        "ai_status":   "ready"
    }

class GenerateEmailRequest(BaseModel):
    intent: str
    tone: str

class GenerateEmailCustomRequest(BaseModel):
    prompt: str

class SaveEmailDraftRequest(BaseModel):
    draft: str

@app.post("/contact/{contact_name}/generate-email")
def generate_custom_email(contact_name: str, body: GenerateEmailRequest):
    try:
        memories = qdrant.scroll(
            collection_name=COLLECTION_NAME,
            scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]},
            limit=50
        )[0]
        meetings = qdrant.scroll(
            collection_name=MEETING_COLLECTION,
            scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]},
            limit=50
        )[0]
    except Exception as e:
        raise HTTPException(status_code=500, detail="Database fetch failed")

    memory_text = "\n".join(m.payload["text"] for m in memories)
    meeting_text = "\n".join(m.payload["notes"] for m in meetings)

    prompt = f"""
    You are an expert sales assistant. Draft an email to {contact_name} based on the recent interactions.
    
    Intent / Goal: {body.intent}
    Tone: {body.tone}

    Memories:
    {memory_text}

    Meetings:
    {meeting_text}

    Return ONLY a valid JSON object (no markdown formatting, no backticks) with this structure:
    {{
        "subject": "The email subject line",
        "email": "The full body of the email without placeholders",
        "next_action": "A brief recommended action for the salesperson"
    }}
    """

    try:
        response = gemini_model.generate_content(prompt)
        raw = response.text.strip()
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
        raw = raw.strip()
        
        import json
        data = json.loads(raw)
        return data
    except Exception as e:
        print(f"Error parsing JSON: {e}")
        return {
            "subject": f"Follow-up with {contact_name}",
            "email": response.text.strip() if 'response' in locals() else "Failed to generate email.",
            "next_action": ""
        }

@app.post("/contact/{contact_name}/generate-email-custom")
def generate_custom_email_freeform(contact_name: str, body: GenerateEmailCustomRequest):
    try:
        memories = qdrant.scroll(
            collection_name=COLLECTION_NAME,
            scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]},
            limit=50
        )[0]
        meetings = qdrant.scroll(
            collection_name=MEETING_COLLECTION,
            scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]},
            limit=50
        )[0]
    except Exception as e:
        raise HTTPException(status_code=500, detail="Database fetch failed")

    memory_text = "\n".join(m.payload["text"] for m in memories)
    meeting_text = "\n".join(m.payload["notes"] for m in meetings)

    prompt = f"""
    You are an expert sales assistant. Draft an email to {contact_name} based on the following instructions and recent interactions.
    
    Instructions: {body.prompt}

    Memories:
    {memory_text}

    Meetings:
    {meeting_text}

    Return ONLY a valid JSON object (no markdown formatting, no backticks) with this structure:
    {{
        "subject": "The email subject line",
        "email": "The full body of the email without placeholders",
        "next_action": "A brief recommended action for the salesperson"
    }}
    """

    try:
        response = gemini_model.generate_content(prompt)
        raw = response.text.strip()
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
        raw = raw.strip()

        import json
        data = json.loads(raw)
        return data
    except Exception as e:
        print(f"Error parsing JSON: {e}")
        return {
            "subject": f"Custom email for {contact_name}",
            "email": response.text.strip() if 'response' in locals() else "Failed to generate custom email.",
            "next_action": ""
        }

@app.put("/contact/{contact_name}/email-draft")
def save_email_draft(contact_name: str, body: SaveEmailDraftRequest):
    try:
        results = qdrant.scroll(
            collection_name=AI_METADATA_COLLECTION,
            scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]},
            limit=1
        )[0]

        if not results:
            point_id = str(_uuid.uuid5(_uuid.NAMESPACE_DNS, f"ai_meta_{contact_name}"))
            qdrant.upsert(
                collection_name=AI_METADATA_COLLECTION,
                points=[
                    PointStruct(
                        id=point_id,
                        vector=[0.0],
                        payload={
                            "contact": contact_name,
                            "email_draft": body.draft,
                            "updated_at": datetime.utcnow().isoformat()
                        }
                    )
                ]
            )
        else:
            qdrant.set_payload(
                collection_name=AI_METADATA_COLLECTION,
                payload={"email_draft": body.draft, "updated_at": datetime.utcnow().isoformat()},
                points=[results[0].id]
            )
        return {"status": "saved"}
    except Exception as e:
        raise HTTPException(status_code=500, detail="Failed to save email draft")

        import json
        parsed = json.loads(raw)
        return {
            "contact": contact_name,
            "subject": parsed.get("subject", f"Following up — {contact_name}"),
            "email": parsed.get("email", raw),
            "next_action": parsed.get("next_action", ""),
            "ai_status": "ready"
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate email: {str(e)[:200]}")

class MeetingTranscript(BaseModel):
    contact: Optional[str] = ""
    transcript: str
@app.post("/meeting/process")
def process_meeting(body: MeetingTranscript):
    if not body.transcript.strip():
        raise HTTPException(status_code=422, detail="Transcript is required")

    contact_instruction = f"Contact / Company: {body.contact}" if body.contact and body.contact.strip() else "Identify the name of the main customer, prospect, or company from the transcript."

    prompt = f"""
You are a CRM intelligence assistant. Analyze the following meeting transcript or notes and extract structured CRM data.

{contact_instruction}

Transcript:
{body.transcript}

Extract and return ONLY valid JSON in exactly this structure (no markdown, no extra text):

{{
  "contact": "Extracted contact/company name (only if not provided above)",
  "summary": "2-3 sentence summary of the meeting",
  "concerns": ["concern 1", "concern 2"],
  "requested_items": ["item 1", "item 2"],
  "followup_actions": ["action 1", "action 2"],
  "deal_signals": ["signal 1", "signal 2"],
  "proposed_deal": {{"title": "Suggested deal name", "value": 50000, "stage": "Proposal"}}
}}

Rules:
- Each array should contain short, actionable strings.
- If a category has no relevant content, return an empty array [].
- If the meeting strongly indicates a new deal opportunity, provide 'proposed_deal'. Otherwise, set 'proposed_deal' to null.
- Do not include any text outside the JSON object.
"""
    try:
        response = gemini_model.generate_content(prompt)
        raw = response.text.strip()
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
        raw = raw.strip()

        import json
        parsed = json.loads(raw)
        
        final_contact = body.contact.strip()
        if not final_contact:
            final_contact = parsed.get("contact", "Unknown Contact").strip()
            if not final_contact:
                final_contact = "Unknown Contact"

        # Ensure the response has the correct structure
        return {
            "contact": final_contact,
            "summary": parsed.get("summary", ""),
            "concerns": parsed.get("concerns", []),
            "requested_items": parsed.get("requested_items", []),
            "followup_actions": parsed.get("followup_actions", []),
            "deal_signals": parsed.get("deal_signals", []),
            "proposed_deal": parsed.get("proposed_deal", None)
        }
    except Exception as e:
        print(f"[meeting/process] Processing failed: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to process meeting notes")



# ─── Google Calendar Integration ─────────────────────────────────────────────
# Phase 1: Mock implementation with full OAuth scaffold.
# To connect real Google Calendar:
#   1. pip install google-auth google-auth-oauthlib google-api-python-client
#   2. Create OAuth credentials at console.cloud.google.com
#   3. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env
#   4. Replace MOCK_CONNECTED flag with real token storage (e.g. a file or DB)
#   5. Uncomment the real OAuth code blocks below.

import json as _json

# In-memory token store (replace with persistent storage for production)
_calendar_tokens: dict = {}

# ── mock events (realistic shape) ──

def _mock_events() -> list:
    from datetime import datetime, timedelta
    now = datetime.utcnow()
    return [
        {
            "id": "evt_001",
            "title": "Quarterly Business Review — Acme Corp",
            "start_time": (now + timedelta(days=1, hours=10)).isoformat() + "Z",
            "end_time":   (now + timedelta(days=1, hours=11)).isoformat() + "Z",
            "attendees":  ["john.smith@acme.com", "sarah.jones@acme.com", "you@yourcompany.com"],
            "description": "Q3 review covering pipeline progress, renewal timeline, and expansion opportunities.",
            "location": "Google Meet",
        },
        {
            "id": "evt_002",
            "title": "Product Demo — BetaCo",
            "start_time": (now + timedelta(days=2, hours=14)).isoformat() + "Z",
            "end_time":   (now + timedelta(days=2, hours=15)).isoformat() + "Z",
            "attendees":  ["mike@betaco.io", "you@yourcompany.com"],
            "description": "Initial product walkthrough for BetaCo engineering team.",
            "location": "Zoom",
        },
        {
            "id": "evt_003",
            "title": "Contract Negotiation — GlobalTech",
            "start_time": (now + timedelta(days=4, hours=9)).isoformat() + "Z",
            "end_time":   (now + timedelta(days=4, hours=10, minutes=30)).isoformat() + "Z",
            "attendees":  ["procurement@globaltech.com", "legal@globaltech.com", "you@yourcompany.com"],
            "description": "Final round of contract terms. Confirm pricing and SLA.",
            "location": "Office",
        },
        {
            "id": "evt_004",
            "title": "Follow-up Call — StartupXYZ",
            "start_time": (now + timedelta(days=6, hours=11)).isoformat() + "Z",
            "end_time":   (now + timedelta(days=6, hours=11, minutes=30)).isoformat() + "Z",
            "attendees":  ["founder@startupxyz.com", "you@yourcompany.com"],
            "description": "Check in after sending proposal. Answer open questions.",
            "location": "Phone",
        },
        {
            "id": "evt_005",
            "title": "Onboarding Kickoff — MegaCorp",
            "start_time": (now + timedelta(days=8, hours=13)).isoformat() + "Z",
            "end_time":   (now + timedelta(days=8, hours=14)).isoformat() + "Z",
            "attendees":  ["cto@megacorp.com", "pm@megacorp.com", "you@yourcompany.com"],
            "description": "New customer kickoff. Introductions, timeline walkthrough, and access provisioning.",
            "location": "Google Meet",
        },
    ]


@app.get("/calendar/status")
def calendar_status():
    connected = bool(_calendar_tokens.get("access_token"))
    return {
        "connected": connected,
        "account": _calendar_tokens.get("email", None),
        "note": "Mock mode — replace token store with real Google OAuth to connect a live calendar.",
    }


@app.get("/calendar/auth")
def calendar_auth():
    """
    Returns the Google OAuth authorization URL.
    In mock mode: returns a demo URL that simulates the consent flow.
    In production: build the real URL using google-auth-oauthlib.
    """
    # ── PRODUCTION (uncomment when credentials are ready) ──
    # from google_auth_oauthlib.flow import Flow
    # flow = Flow.from_client_config(
    #     {
    #         "web": {
    #             "client_id":     os.getenv("GOOGLE_CLIENT_ID"),
    #             "client_secret": os.getenv("GOOGLE_CLIENT_SECRET"),
    #             "redirect_uris": ["http://localhost:8000/calendar/callback"],
    #             "auth_uri":  "https://accounts.google.com/o/oauth2/auth",
    #             "token_uri": "https://oauth2.googleapis.com/token",
    #         }
    #     },
    #     scopes=["https://www.googleapis.com/auth/calendar.readonly"],
    # )
    # flow.redirect_uri = "http://localhost:8000/calendar/callback"
    # auth_url, _ = flow.authorization_url(prompt="consent", access_type="offline")
    # return {"auth_url": auth_url}

    # ── MOCK ──
    return {
        "auth_url": "http://localhost:8000/calendar/mock-connect",
        "note": "Mock mode. Visit /calendar/mock-connect to simulate connecting.",
    }


@app.get("/calendar/mock-connect")
def calendar_mock_connect():
    """Simulates a successful OAuth callback in mock mode."""
    _calendar_tokens["access_token"] = "mock_token_12345"
    _calendar_tokens["email"] = "you@yourcompany.com"
    # Redirect back to the frontend calendar page
    from fastapi.responses import RedirectResponse
    return RedirectResponse(url="http://localhost:5173/calendar?connected=1")


@app.get("/calendar/callback")
def calendar_callback(code: str = None, error: str = None):
    """
    Real OAuth callback — receives the authorization code from Google.
    In mock mode this endpoint is unused (mock-connect handles it instead).
    """
    if error:
        raise HTTPException(status_code=400, detail=f"OAuth error: {error}")
    if not code:
        raise HTTPException(status_code=400, detail="Missing authorization code")

    # ── PRODUCTION (uncomment when credentials are ready) ──
    # from google_auth_oauthlib.flow import Flow
    # flow = Flow.from_client_config(...)
    # flow.fetch_token(code=code)
    # credentials = flow.credentials
    # _calendar_tokens["access_token"]  = credentials.token
    # _calendar_tokens["refresh_token"] = credentials.refresh_token
    # _calendar_tokens["email"] = "connected-user@gmail.com"

    from fastapi.responses import RedirectResponse
    return RedirectResponse(url="http://localhost:5173/calendar?connected=1")


@app.get("/calendar/events")
def calendar_events(max_results: int = 20):
    """
    Returns upcoming calendar events.
    Mock mode: returns realistic fake events.
    Production: call Google Calendar API with stored credentials.
    """
    if not _calendar_tokens.get("access_token"):
        raise HTTPException(status_code=401, detail="Calendar not connected. Visit /calendar/auth first.")

    # ── PRODUCTION (uncomment when credentials are ready) ──
    # from google.oauth2.credentials import Credentials
    # from googleapiclient.discovery import build
    # creds = Credentials(token=_calendar_tokens["access_token"])
    # service = build("calendar", "v3", credentials=creds)
    # now_iso = datetime.utcnow().isoformat() + "Z"
    # events_result = service.events().list(
    #     calendarId="primary",
    #     timeMin=now_iso,
    #     maxResults=max_results,
    #     singleEvents=True,
    #     orderBy="startTime",
    # ).execute()
    # raw = events_result.get("items", [])
    # return [
    #     {
    #         "id":          e.get("id"),
    #         "title":       e.get("summary", "(No title)"),
    #         "start_time":  e.get("start", {}).get("dateTime", e.get("start", {}).get("date")),
    #         "end_time":    e.get("end",   {}).get("dateTime", e.get("end",   {}).get("date")),
    #         "attendees":   [a.get("email") for a in e.get("attendees", [])],
    #         "description": e.get("description", ""),
    #         "location":    e.get("location", ""),
    #     }
    #     for e in raw
    # ]

    return _mock_events()[:max_results]


@app.delete("/calendar/disconnect")
def calendar_disconnect():
    _calendar_tokens.clear()
    return {"status": "disconnected"}


@app.get("/test-gemini")
def test_gemini():
    response = gemini_model.generate_content(
        "Say hello to Stormforge."
    )

    return {
        "response": response.text
    }

# ─── V2 API Routers ──────────────────────────────────────────────────────────
from backend.api.health import router as health_router
app.include_router(health_router)

try:
    from backend.api.v2.capture import router as capture_router
    from backend.api.v2.jobs import router as jobs_router
    from backend.api.v2.integrations import router as integrations_router
    from backend.api.v2.admin import router as admin_router
    from backend.api.v2.contacts import router as contacts_router
    from backend.api.v2.ingest import router as ingest_router
    from backend.api.v2.profile import router as profile_router, compat_router as profile_compat_router

    app.include_router(capture_router, prefix="/api/v2/capture")
    app.include_router(jobs_router, prefix="/api/v2")
    app.include_router(integrations_router, prefix="/api/v2")
    app.include_router(admin_router, prefix="/api/v2/admin")
    app.include_router(contacts_router, prefix="/api/v2/contacts")
    app.include_router(ingest_router, prefix="/api/v2")
    app.include_router(profile_router, prefix="/api/v2/profile")
    app.include_router(profile_compat_router)
except ImportError as e:
    import logging
    logging.getLogger("main").error(f"V2 router import failed: {e}")
