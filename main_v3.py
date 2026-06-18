from fastapi import FastAPI, HTTPException, Request, BackgroundTasks, Depends
from pydantic import BaseModel, Field
from sentence_transformers import SentenceTransformer
from qdrant_client import QdrantClient
from qdrant_client.models import VectorParams, Distance, PointStruct, PointIdsList, Filter, FieldCondition, MatchValue, UpdateResult, HasIdCondition
import uuid
import uuid as _uuid
import jwt
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
import os
import time as _time
from typing import Any as _Any, Optional, List, Dict
from dotenv import load_dotenv
import google.generativeai as genai
from datetime import datetime
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
load_dotenv()
from tenacity import retry, stop_after_attempt, wait_exponential
from pydantic_settings import BaseSettings
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded

class Settings(BaseSettings):
    gemini_api_key: str
    qdrant_url: str = os.getenv("QDRANT_URL", "http://localhost:6333")
    allowed_origins: str = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:5174,https://meet.google.com")
    supabase_url: str = os.getenv("SUPABASE_URL", "")
    supabase_jwt_secret: str = os.getenv("SUPABASE_JWT_SECRET", "")
    supabase_anon_key: str = os.getenv("SUPABASE_ANON_KEY", "")
    dev_mode: bool = False
    environment: str = "development"

    class Config:
        env_file = ".env"
        extra = "ignore"

settings = Settings()

from supabase import create_client, Client
supabase_client: Client = create_client(settings.supabase_url, settings.supabase_anon_key)

genai.configure(
    api_key=settings.gemini_api_key
)

GEMINI_MODEL = "gemini-2.5-flash"
gemini_model = genai.GenerativeModel(GEMINI_MODEL)

@retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=2, max=10))
def generate_content_with_retry(prompt, **kwargs):
    return gemini_model.generate_content(prompt, **kwargs)

limiter = Limiter(key_func=get_remote_address, default_limits=["100/minute"])
app = FastAPI()
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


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

allowed_origins_env = settings.allowed_origins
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
qdrant_url = settings.qdrant_url
qdrant = QdrantClient(url=qdrant_url)

COLLECTION_NAME = "timeline_events" # Default memories
MEETING_COLLECTION = "meetings"
FOLLOWUP_COLLECTION = "followups"
DEAL_COLLECTION = "deals"
AI_METADATA_COLLECTION = "ai_metadata"
CONTACTS_COLLECTION = "contacts"
USERS_COLLECTION = "users"

# Ensure collections exist
for collection in [COLLECTION_NAME, MEETING_COLLECTION, FOLLOWUP_COLLECTION, DEAL_COLLECTION, AI_METADATA_COLLECTION, CONTACTS_COLLECTION, USERS_COLLECTION]:
    try:
        qdrant.get_collection(collection_name=collection)
    except Exception:
        # 384 is the embedding size for all-MiniLM-L6-v2
        vector_size = 384 if collection in [COLLECTION_NAME, MEETING_COLLECTION, FOLLOWUP_COLLECTION, DEAL_COLLECTION] else 1
        qdrant.create_collection(
            collection_name=collection,
            vectors_config=VectorParams(size=vector_size, distance=Distance.COSINE),
        )

# --- Supabase Auth Setup ---
security = HTTPBearer()

# DEV_MODE Security Implementation
# 1. Controlled only by environment variable.
# DEV_MODE Security Implementation removed. Production Auth Enforced.

class UserModel(BaseModel):
    auth_uid: str
    tenant_id: str
    email: str
    role: str = "admin"
    display_name: str = ""
    age: int | None = None
    created_at: str

def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)) -> UserModel:
    token = credentials.credentials
    try:
        response = supabase_client.auth.get_user(token)
        if not response or not response.user:
            raise Exception("Invalid or expired token")
            
        uid = response.user.id
        email = response.user.email or ''
        
        # Look up user in USERS_COLLECTION
        users_resp = qdrant.scroll(
            collection_name=USERS_COLLECTION,
            scroll_filter=Filter(must=[FieldCondition(key="auth_uid", match=MatchValue(value=uid))]),
            limit=1
        )[0]
        
        if users_resp:
            user_data = users_resp[0].payload
            return UserModel(**user_data)
        else:
            # Provision new user
            tenant_id = str(uuid.uuid4())
            new_user = UserModel(
                auth_uid=uid,
                tenant_id=tenant_id,
                email=email,
                role="admin",
                created_at=datetime.utcnow().isoformat()
            )
            qdrant.upsert(
                collection_name=USERS_COLLECTION,
                points=[PointStruct(id=str(uuid.uuid4()), vector=[0.0], payload=new_user.model_dump())]
            )
            return new_user
    except Exception as e:
        print("JWT ERROR:", str(e))
        raise HTTPException(status_code=401, detail=f"JWT Error: {str(e)}")

def build_tenant_filter(tenant_id: str, existing_filter: Filter = None) -> Filter:
    tenant_match = FieldCondition(key="tenant_id", match=MatchValue(value=tenant_id))
    if existing_filter:
        if existing_filter.must:
            existing_filter.must.append(tenant_match)
        else:
            existing_filter.must = [tenant_match]
        return existing_filter
    else:
        return Filter(must=[tenant_match])

def tenant_upsert(tenant_id: str, client: QdrantClient, collection_name: str, points: list):
    for point in points:
        if isinstance(point, PointStruct):
            if point.payload is None:
                point.payload = {}
            point.payload["tenant_id"] = tenant_id
    return client.upsert(collection_name=collection_name, points=points)

def tenant_delete(tenant_id: str, client: QdrantClient, collection_name: str, point_id: str):
    points = client.retrieve(collection_name=collection_name, ids=[point_id])
    if not points or points[0].payload.get("tenant_id") != tenant_id:
        raise HTTPException(status_code=403, detail="Not authorized or resource not found")
    return client.delete(collection_name=collection_name, points_selector=PointIdsList(points=[point_id]))

VALID_STAGES = {"lead", "qualified", "demo", "proposal", "negotiation", "won", "lost"}
VALID_STATUSES = {"open", "done"}

# Create embedding model
model = SentenceTransformer("BAAI/bge-small-en-v1.5")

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
if CONTACTS_COLLECTION not in existing:
    qdrant.create_collection(
        collection_name=CONTACTS_COLLECTION,
        vectors_config=VectorParams(
            size=1, # Dummy size
            distance=Distance.COSINE
        ),
    )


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
        workspace_summary = generate_content_with_retry(workspace_prompt).text
    except Exception as e:
        print(f"[AI Cache] Workspace summary failed: {e}")

    _time.sleep(2)

    try:
        rel_score = generate_content_with_retry(rel_prompt).text
    except Exception as e:
        print(f"[AI Cache] Relationship score failed: {e}")

    _time.sleep(2)

    try:
        email_draft = generate_content_with_retry(email_prompt).text
    except Exception as e:
        print(f"[AI Cache] Email draft failed: {e}")

    _time.sleep(2)

    try:
        raw_json = generate_content_with_retry(lead_intelligence_prompt).text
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
            relationship_context = existing_payload.get("relationship_context")
        else:
            relationship_context = None
    except Exception:
        relationship_context = None

    point_id = str(_uuid.uuid5(_uuid.NAMESPACE_DNS, f"ai_meta_{contact_name}"))
    tenant_upsert(current_user.tenant_id, qdrant, 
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
                    "relationship_context": relationship_context,
                    "updated_at": datetime.utcnow().isoformat()
                }
            )
        ]
    )

def resolve_canonical_entity(name: str, tenant_id: str) -> str:
    if not name: return name
    search_name = name.lower().strip()
    
    results = qdrant.scroll(
        collection_name=CONTACTS_COLLECTION,
        scroll_filter=build_tenant_filter(tenant_id),
        limit=1000
    )[0]
    
    for r in results:
        canonical = r.payload.get("canonical_name")
        if canonical:
            if canonical.lower().strip() == search_name:
                return canonical
            aliases = r.payload.get("aliases", [])
            for alias in aliases:
                if alias.lower().strip() == search_name:
                    return canonical

    canonical_name = name.strip()
    tenant_upsert(tenant_id, qdrant, collection_name=CONTACTS_COLLECTION, points=[
        PointStruct(
            id=str(uuid.uuid4()),
            vector=[0.0],
            payload={
                "canonical_name": canonical_name,
                "aliases": [canonical_name],
                "tenant_id": tenant_id
            }
        )
    ])
    return canonical_name

def update_relationship_context(contact_name: str, tenant_id: str):
    try:
        memories = qdrant.scroll(collection_name=COLLECTION_NAME, scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]}, limit=50)[0]
        meetings = qdrant.scroll(collection_name=MEETING_COLLECTION, scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]}, limit=10)[0]
        deals = qdrant.scroll(collection_name=DEAL_COLLECTION, scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]}, limit=10)[0]
        followups = qdrant.scroll(collection_name=FOLLOWUP_COLLECTION, scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]}, limit=50)[0]
        
        existing_meta = qdrant.scroll(
            collection_name=AI_METADATA_COLLECTION,
            scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]},
            limit=1
        )[0]
    except Exception:
        return

    memory_text = "\n".join(m.payload.get("text", "") for m in memories)
    meeting_text = "\n".join(m.payload.get("notes", "") for m in meetings)
    deal_text = "\n".join(f"{d.payload.get('title', '')} | {d.payload.get('stage', '')} | ${d.payload.get('value', 0)}" for d in deals)
    followup_text = "\n".join(f"{f.payload.get('task', '')} | Status: {f.payload.get('status', '')} | Due: {f.payload.get('due_date', '')}" for f in followups)
    
    existing_ctx = existing_meta[0].payload.get("relationship_context", {}) if existing_meta else {}
    
    prompt = f"""
    Analyze the relationship with {contact_name}.
    Memories: {memory_text}
    Meetings: {meeting_text}
    Deals: {deal_text}
    Follow-ups: {followup_text}
    
    Existing Relationship Context (this may contain explicit manual notes from the user):
    {json.dumps(existing_ctx)}

    Recalculate the relationship score based on: sentiment, deal momentum, followup completion, risk severity, champions, response latency, and meeting activity.
    PRESERVE the core intent of any existing strategic, political, or manual notes while integrating new context.
    
    Provide a concise JSON object containing:
    "score": (integer 0-100),
    "health": (string, e.g. "Healthy", "At Risk"),
    "known_risks": (string),
    "known_opportunities": (string),
    "champion": (string),
    "decision_maker": (string),
    "political_notes": (string),
    "strategic_notes": (string),
    "next_steps": (string)
    """

    try:
        raw_json = generate_content_with_retry(prompt).text.strip()
        if raw_json.startswith("```json"): raw_json = raw_json[7:]
        if raw_json.startswith("```"): raw_json = raw_json[3:]
        if raw_json.endswith("```"): raw_json = raw_json[:-3]
        import json
        ctx = json.loads(raw_json.strip())

        point_id = existing_meta[0].id if existing_meta else str(_uuid.uuid5(_uuid.NAMESPACE_DNS, f"ai_meta_{contact_name}"))
        payload = existing_meta[0].payload if existing_meta else {"contact": contact_name, "updated_at": datetime.utcnow().isoformat()}
        
        # Merge carefully to avoid wiping out user edits if the AI omits a key
        if existing_ctx:
            merged_ctx = {**existing_ctx, **ctx}
        else:
            merged_ctx = ctx
            
        payload["relationship_context"] = merged_ctx
        payload["updated_at"] = datetime.utcnow().isoformat()
        
        tenant_upsert(tenant_id, qdrant, collection_name=AI_METADATA_COLLECTION, points=[
            PointStruct(id=point_id, vector=[0.0], payload=payload)
        ])
    except Exception as e:
        print(f"[AI Cache] update_relationship_context failed: {e}")

@app.put("/contact/{contact_name}/relationship-context")
def update_contact_relationship_context(contact_name: str, payload: RelationshipContext, current_user: UserModel = Depends(get_current_user)):
    existing_meta = qdrant.scroll(
        collection_name=AI_METADATA_COLLECTION,
        scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]},
        limit=1
    )[0]
    point_id = existing_meta[0].id if existing_meta else str(uuid.uuid4())
    existing_payload = existing_meta[0].payload if existing_meta else {"contact": contact_name, "updated_at": datetime.utcnow().isoformat()}
    
    existing_ctx = existing_payload.get("relationship_context", {})
    merged_ctx = {**existing_ctx, **payload.dict(exclude_unset=True)}
    
    existing_payload["relationship_context"] = merged_ctx
    existing_payload["updated_at"] = datetime.utcnow().isoformat()
    
    tenant_upsert(current_user.tenant_id, qdrant, collection_name=AI_METADATA_COLLECTION, points=[
        PointStruct(id=point_id, vector=[0.0], payload=existing_payload)
    ])
    return {"status": "success", "relationship_context": merged_ctx}

class Memory(BaseModel):
    text: str
    tags: list[str]
    category: str
    contact: str
    created_at: str = datetime.utcnow().isoformat()
    source: str = "manual"


class RelationshipContext(BaseModel):
    score: Optional[int] = None
    health: Optional[str] = ""
    known_risks: Optional[str] = ""
    known_opportunities: Optional[str] = ""
    champion: Optional[str] = ""
    decision_maker: Optional[str] = ""
    political_notes: Optional[str] = ""
    strategic_notes: Optional[str] = ""
    next_steps: Optional[str] = ""

class Meeting(BaseModel):
    contact: str
    notes: str
    summary: Optional[str] = ""
    risks: Optional[str] = ""
    requests: Optional[str] = ""
    objections: Optional[str] = ""
    next_actions: Optional[str] = ""
    created_at: str = datetime.utcnow().isoformat()
    source: str = "manual"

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
    source: str = "manual"

class Deal(BaseModel):
    contact: str
    title: str
    value: float
    stage: str
    source: str = "manual"

class UpdateDeal(BaseModel):
    title: str
    value: float
    stage: str

class UpdateDealStage(BaseModel):
    stage: str

class UpdateFollowupStatus(BaseModel):
    status: str

class ComposeEmailRequest(BaseModel):
    mode: str
    tone: str
    length: str
    custom_instructions: Optional[str] = None

class EmailDraftResponse(BaseModel):
    subject: str
    body: str
    key_objective: str
    recommended_cta: str

# ─── Data Studio Endpoints ───
from fastapi import APIRouter
from pydantic import BaseModel
from typing import List, Dict, Any

router = APIRouter(prefix="/data-studio", tags=["DataStudio"])

# Mapping of entity to collection name
device_collection_map = {
    "contacts": CONTACTS_COLLECTION,
    "deals": DEAL_COLLECTION,
    "followups": FOLLOWUP_COLLECTION,
    "meetings": MEETING_COLLECTION,
    "timeline": COLLECTION_NAME,
}

class DataStudioEdit(BaseModel):
    id: str
    updates: Dict[str, Any]

class AICommandRequest(BaseModel):
    entity: str
    command: str

@router.get("/{entity}")
async def get_entity_data(entity: str, search: str = "", sort: str = "", filter: str = "", current_user: UserModel = Depends(get_current_user)):
    if entity not in device_collection_map:
        raise HTTPException(status_code=404, detail="Entity not found")
    collection = device_collection_map[entity]
    # Simple fetch all (could add pagination, filtering, search later)
    points = qdrant.scroll(scroll_filter=build_tenant_filter(current_user.tenant_id), collection_name=collection, limit=1000)[0]
    # Apply basic search filter on payload values (client-side could handle)
    result = []
    for p in points:
        payload = p.payload.copy()
        payload["id"] = p.id
        result.append(payload)
    return result

@router.patch("/{entity}")
async def patch_entity_data(entity: str, edits: List[DataStudioEdit], current_user: UserModel = Depends(get_current_user)):
    if entity not in device_collection_map:
        raise HTTPException(status_code=404, detail="Entity not found")
    collection = device_collection_map[entity]
    updated_points = []
    for edit in edits:
        # Retrieve existing point
        existing = qdrant.retrieve(collection_name=collection, ids=[edit.id])
        if not existing:
            continue
        point = existing[0]
        payload = point.payload.copy()
        payload.update(edit.updates)
        updated_points.append(PointStruct(id=edit.id, vector=point.vector, payload=payload))
    if updated_points:
        tenant_upsert(current_user.tenant_id, qdrant, collection_name=collection, points=updated_points)
    return {"status": "updated", "count": len(updated_points)}

@router.post("/{entity}")
async def create_entity_data(entity: str, payload: dict, current_user: UserModel = Depends(get_current_user)):
    if entity not in device_collection_map:
        raise HTTPException(status_code=404, detail="Entity not found")
    collection = device_collection_map[entity]
    
    # Generate vector
    text_to_encode = ""
    if entity == "timeline":
        text_to_encode = payload.get("text", "")
    elif entity == "meetings":
        text_to_encode = payload.get("notes", "")
    elif entity == "followups":
        text_to_encode = str(payload.get("task", "")) + " " + str(payload.get("description", ""))
    elif entity == "deals":
        text_to_encode = str(payload.get("title", ""))
    
    if collection in [COLLECTION_NAME, MEETING_COLLECTION, FOLLOWUP_COLLECTION, DEAL_COLLECTION]:
        vector = model.encode(text_to_encode).tolist()
    else:
        vector = [0.0] # for contacts or ai metadata
        
    if "created_at" not in payload:
        payload["created_at"] = datetime.utcnow().isoformat()
        
    point_id = str(uuid.uuid4())
    tenant_upsert(current_user.tenant_id, qdrant, 
        collection_name=collection,
        points=[PointStruct(id=point_id, vector=vector, payload=payload)]
    )
    return {"status": "created", "id": point_id, "created_at": payload["created_at"]}

@router.delete("/{entity}/{id}")
async def delete_entity_data(entity: str, id: str, current_user: UserModel = Depends(get_current_user)):
    if entity not in device_collection_map:
        raise HTTPException(status_code=404, detail="Entity not found")
    collection = device_collection_map[entity]
    tenant_delete(current_user.tenant_id, qdrant, collection, id)
    return {"status": "deleted"}

@router.post("/ai/command")
async def ai_command(request: AICommandRequest, current_user: UserModel = Depends(get_current_user)):
    # Simple placeholder: invoke Gemini with the command and entity name
    prompt = f"You are an AI assistant for CRM data cleaning. The user wants to run the following command on the {request.entity} entity: '{request.command}'. Return a diff preview in JSON format with keys 'id', 'field', 'old', 'new' for each change. If no changes are needed, return an empty list."
    try:
        response = generate_content_with_retry(prompt).text
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    return {"diff": response}

class ImportRow(BaseModel):
    data: Dict[str, _Any]

class ImportRequest(BaseModel):
    rows: List[ImportRow]
    import_mode: str = "skip"  # "skip", "update", "create"
    dry_run: bool = False

@router.post("/import/csv")
async def import_csv_data(request: ImportRequest, current_user: UserModel = Depends(get_current_user)):
    imported = 0
    skipped = 0
    updated = 0
    errors = []

    print("Fetching existing data from Qdrant...")
    # PRE-FETCH CACHE FOR DEDUPLICATION
    # Fetch Contacts
    existing_contacts = []
    offset = None
    while True:
        res = qdrant.scroll(
            collection_name=CONTACTS_COLLECTION,
            scroll_filter=Filter(must=[FieldCondition(key="tenant_id", match=MatchValue(value=current_user.tenant_id))]),
            limit=10000,
            offset=offset
        )
        existing_contacts.extend(res[0])
        if res[1] is None:
            break
        offset = res[1]

    # Fetch Deals
    existing_deals = []
    offset = None
    while True:
        res = qdrant.scroll(
            collection_name=DEAL_COLLECTION,
            scroll_filter=Filter(must=[FieldCondition(key="tenant_id", match=MatchValue(value=current_user.tenant_id))]),
            limit=10000,
            offset=offset
        )
        existing_deals.extend(res[0])
        if res[1] is None:
            break
        offset = res[1]

    # Fetch Notes
    existing_notes = []
    offset = None
    while True:
        res = qdrant.scroll(
            collection_name=COLLECTION_NAME,
            scroll_filter=Filter(must=[FieldCondition(key="tenant_id", match=MatchValue(value=current_user.tenant_id))]),
            limit=10000,
            offset=offset
        )
        existing_notes.extend(res[0])
        if res[1] is None:
            break
        offset = res[1]

    print(f"Fetched {len(existing_contacts)} contacts, {len(existing_deals)} deals, {len(existing_notes)} notes.")


    contact_by_email = {}
    contact_by_name_company = {}
    for c in existing_contacts:
        email = c.payload.get("email", "").strip()
        name = c.payload.get("contact", "").strip()
        company = c.payload.get("company", "").strip()
        if email:
            contact_by_email[email] = c
        if name and company:
            contact_by_name_company[(name, company)] = c

    deal_by_name_title = {}
    for d in existing_deals:
        name = d.payload.get("contact", "").strip()
        title = d.payload.get("title", "").strip()
        deal_by_name_title[(name, title)] = d

    note_by_name_text = {}
    for n in existing_notes:
        name = n.payload.get("contact", "").strip()
        text = n.payload.get("text", "").strip()
        note_by_name_text[(name, text)] = n

    contact_points = []
    deal_points = []
    note_points = []

    for idx, row in enumerate(request.rows):
        data = row.data
        name = data.get("Name", "").strip()
        email = data.get("Email", "").strip()
        company = data.get("Company", "").strip()
        phone = data.get("Contact No.", "").strip() or data.get("Phone", "").strip()
        industry = data.get("Industry", "").strip()
        
        if not name:
            skipped += 1
            errors.append(f"Row {idx + 1}: Missing 'Name'")
            continue

        try:
            # Duplicate Detection
            duplicate_contact = contact_by_email.get(email)
            if not duplicate_contact and name and company:
                duplicate_contact = contact_by_name_company.get((name, company))
            
            if duplicate_contact and request.import_mode == "skip":
                skipped += 1
                errors.append(f"Row {idx + 1}: Skipped duplicate '{name}'")
                continue
            
            contact_id = str(uuid.uuid4())
            contact_payload = {
                "contact": name,
                "email": email,
                "company": company,
                "phone": phone,
                "industry": industry,
                "created_at": datetime.utcnow().isoformat()
            }

            if duplicate_contact and request.import_mode == "update":
                contact_id = duplicate_contact.id
                existing_payload = duplicate_contact.payload.copy()
                for k in ["contact", "email", "company", "phone", "industry"]:
                    if contact_payload[k]:
                        existing_payload[k] = contact_payload[k]
                contact_payload = existing_payload
                
            c_point = PointStruct(id=contact_id, vector=[0.0], payload=contact_payload)

            # 2. Create Deal if value exists
            d_point = None
            deal_val_str = data.get("Deal Value", "").strip()
            stage_str = data.get("Stage", "").strip().lower() or "lead"
            if deal_val_str or data.get("Stage", "").strip():
                clean_val = deal_val_str.replace("$", "").replace(",", "") if deal_val_str else "0"
                deal_val = float(clean_val) if clean_val else 0
                title = f"Deal with {name}"
                
                deal_payload = {
                    "contact": name,
                    "title": title,
                    "value": deal_val,
                    "stage": stage_str,
                    "created_at": datetime.utcnow().isoformat()
                }
                
                duplicate_deal = deal_by_name_title.get((name, title))
                if duplicate_deal and request.import_mode == "update":
                    deal_id = duplicate_deal.id
                    existing_payload = duplicate_deal.payload.copy()
                    if deal_val: existing_payload["value"] = deal_val
                    if stage_str: existing_payload["stage"] = stage_str
                    deal_payload = existing_payload
                elif duplicate_deal and request.import_mode == "skip":
                    pass # We shouldn't reach here if we skipped row, but just in case
                else:
                    deal_id = str(uuid.uuid4())
                
                if not (duplicate_deal and request.import_mode == "skip"):
                    vector = model.encode(deal_payload["title"]).tolist()
                    d_point = PointStruct(id=deal_id, vector=vector, payload=deal_payload)

            # 3. Create Note if notes exist
            n_point = None
            notes = data.get("Notes", "").strip()
            if notes:
                note_payload = {
                    "contact": name,
                    "text": notes,
                    "category": "note",
                    "tags": ["import"],
                    "created_at": datetime.utcnow().isoformat()
                }
                
                duplicate_note = note_by_name_text.get((name, notes))
                if duplicate_note and request.import_mode == "update":
                    pass # Skip inserting exact duplicate note
                elif duplicate_note and request.import_mode == "skip":
                    pass
                else:
                    note_id = str(uuid.uuid4())
                    vector = model.encode(notes).tolist()
                    n_point = PointStruct(id=note_id, vector=vector, payload=note_payload)

            # Atomicity check passed. Append to staging lists.
            contact_points.append(c_point)
            if d_point:
                deal_points.append(d_point)
            if n_point:
                note_points.append(n_point)
                
            # Update cache for intra-batch duplicates
            if email: contact_by_email[email] = c_point
            if name and company: contact_by_name_company[(name, company)] = c_point
            if d_point: deal_by_name_title[(name, title)] = d_point
            if n_point: note_by_name_text[(name, notes)] = n_point
            
            if duplicate_contact and request.import_mode == "update":
                updated += 1
            else:
                imported += 1

        except ValueError:
            skipped += 1
            errors.append(f"Row {idx + 1}: Invalid Deal Value '{deal_val_str}'")
        except Exception as e:
            skipped += 1
            errors.append(f"Row {idx + 1}: {str(e)}")

    if not request.dry_run:
        # Perform Batch Upserts (chunk by 500 points to be safe for Qdrant payload limits)
        for i in range(0, len(contact_points), 500):
            tenant_upsert(current_user.tenant_id, qdrant, collection_name=CONTACTS_COLLECTION, points=contact_points[i:i+500])
        for i in range(0, len(deal_points), 500):
            tenant_upsert(current_user.tenant_id, qdrant, collection_name=DEAL_COLLECTION, points=deal_points[i:i+500])
        for i in range(0, len(note_points), 500):
            tenant_upsert(current_user.tenant_id, qdrant, collection_name=COLLECTION_NAME, points=note_points[i:i+500])

    return {"imported": imported, "updated": updated, "skipped": skipped, "errors": errors}

# Register router with the main app
app.include_router(router)

@app.get("/health")
def health_check():
    qdrant_status = "ok"
    try:
        qdrant.get_collections()
    except Exception:
        qdrant_status = "error"
    return {"status": "ok", "timestamp": datetime.utcnow().isoformat(), "qdrant_status": qdrant_status}

class ProfileUpdate(BaseModel):
    display_name: str
    age: int | None = None

@app.get("/profile")
def get_profile(current_user: UserModel = Depends(get_current_user)):
    return {"display_name": current_user.display_name, "age": current_user.age}

@app.post("/profile")
def update_profile(profile: ProfileUpdate, current_user: UserModel = Depends(get_current_user)):
    # Look up user in USERS_COLLECTION
    users_resp = qdrant.scroll(
        collection_name=USERS_COLLECTION,
        scroll_filter=Filter(must=[FieldCondition(key="auth_uid", match=MatchValue(value=current_user.auth_uid))]),
        limit=1
    )[0]
    if users_resp:
        point_id = users_resp[0].id
        payload = users_resp[0].payload
        payload["display_name"] = profile.display_name
        payload["age"] = profile.age
        qdrant.upsert(
            collection_name=USERS_COLLECTION,
            points=[PointStruct(id=point_id, vector=[0.0], payload=payload)]
        )
    return {"status": "success", "display_name": profile.display_name, "age": profile.age}

@app.get("/")
def home(current_user: UserModel = Depends(get_current_user)):
    return {"message": "AI Workspace Running"}

@app.post("/memory")
def add_memory(memory: Memory, background_tasks: BackgroundTasks, current_user: UserModel = Depends(get_current_user)):
    memory.contact = resolve_canonical_entity(memory.contact, current_user.tenant_id)
    vector = model.encode(memory.text).tolist()

    tenant_upsert(current_user.tenant_id, qdrant, 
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
    "created_at": memory.created_at,
    "source": memory.source
}
            )
        ]
    )

    background_tasks.add_task(generate_and_cache_intelligence, memory.contact)
    return {"status": "memory stored"}

@app.put("/memory/{memory_id}")
def update_memory(memory_id: str, memory: Memory, background_tasks: BackgroundTasks, current_user: UserModel = Depends(get_current_user)):
    vector = model.encode(memory.text).tolist()
    tenant_upsert(current_user.tenant_id, qdrant, 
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
                    "created_at": memory.created_at,
                    "source": memory.source
                }
            )
        ]
    )
    background_tasks.add_task(generate_and_cache_intelligence, memory.contact)
    return {"status": "memory updated"}

@app.delete("/memory/{memory_id}")
def delete_memory(memory_id: str, background_tasks: BackgroundTasks, current_user: UserModel = Depends(get_current_user)):
    res = qdrant.retrieve(collection_name=COLLECTION_NAME, ids=[memory_id])
    contact = res[0].payload.get("contact") if res else None
    tenant_delete(current_user.tenant_id, qdrant, COLLECTION_NAME, memory_id)
    if contact:
        background_tasks.add_task(generate_and_cache_intelligence, contact)
    return {"status": "memory deleted"}

@app.get("/search")
def search_memory(query: str, category: str = None, current_user: UserModel = Depends(get_current_user)):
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
def get_contact_memories(contact_name: str, current_user: UserModel = Depends(get_current_user)):

    results = qdrant.scroll(
        collection_name=COLLECTION_NAME,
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
def contact_summary(contact_name: str, current_user: UserModel = Depends(get_current_user)):

    results = qdrant.scroll(
        collection_name=COLLECTION_NAME,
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

    response = generate_content_with_retry(prompt)

    return {
        "contact": contact_name,
        "memory_count": len(results),
        "summary": response.text
    }

@app.get("/contact/{contact_name}/action")
def contact_action(contact_name: str, current_user: UserModel = Depends(get_current_user)):

    results = qdrant.scroll(
        collection_name=COLLECTION_NAME,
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

    response = generate_content_with_retry(prompt)

    return {
        "contact": contact_name,
        "action_plan": response.text
    }

@app.post("/meeting")
def add_meeting(meeting: Meeting, background_tasks: BackgroundTasks, current_user: UserModel = Depends(get_current_user)):
    meeting.contact = resolve_canonical_entity(meeting.contact, current_user.tenant_id)

    vector = model.encode(meeting.notes).tolist()

    tenant_upsert(current_user.tenant_id, qdrant, 
        collection_name=MEETING_COLLECTION,
        points=[
            PointStruct(
                id=str(uuid.uuid4()),
                vector=vector,
                payload={
                    "contact": meeting.contact,
                    "notes": meeting.notes,
                    "summary": meeting.summary,
                    "risks": meeting.risks,
                    "requests": meeting.requests,
                    "objections": meeting.objections,
                    "next_actions": meeting.next_actions,
                    "created_at": meeting.created_at,
                    "source": meeting.source
                }
            )
        ]
    )

    timeline_points = []
    
    if meeting.objections:
        for obj in meeting.objections.split('\n'):
            if obj.strip():
                timeline_points.append(
                    PointStruct(
                        id=str(uuid.uuid4()),
                        vector=model.encode(obj).tolist(),
                        payload={
                            "contact": meeting.contact,
                            "text": f"Objection raised: {obj.strip()}",
                            "category": "risk",
                            "tags": ["objection", "meeting-extracted"],
                            "created_at": meeting.created_at or datetime.utcnow().isoformat(),
                            "tenant_id": current_user.tenant_id
                        }
                    )
                )

    if meeting.risks:
        for risk in meeting.risks.split('\n'):
            if risk.strip():
                timeline_points.append(
                    PointStruct(
                        id=str(uuid.uuid4()),
                        vector=model.encode(risk).tolist(),
                        payload={
                            "contact": meeting.contact,
                            "text": f"Identified Risk: {risk.strip()}",
                            "category": "risk",
                            "tags": ["risk", "meeting-extracted"],
                            "created_at": meeting.created_at or datetime.utcnow().isoformat(),
                            "tenant_id": current_user.tenant_id
                        }
                    )
                )

    if meeting.next_actions:
        for act in meeting.next_actions.split('\n'):
            if act.strip():
                timeline_points.append(
                    PointStruct(
                        id=str(uuid.uuid4()),
                        vector=model.encode(act).tolist(),
                        payload={
                            "contact": meeting.contact,
                            "text": f"Next Action: {act.strip()}",
                            "category": "action",
                            "tags": ["next-action", "meeting-extracted"],
                            "created_at": meeting.created_at or datetime.utcnow().isoformat(),
                            "tenant_id": current_user.tenant_id
                        }
                    )
                )

    if timeline_points:
        tenant_upsert(current_user.tenant_id, qdrant, collection_name=COLLECTION_NAME, points=timeline_points)

    background_tasks.add_task(generate_and_cache_intelligence, meeting.contact)
    background_tasks.add_task(update_relationship_context, meeting.contact, current_user.tenant_id)
    return {
        "status": "meeting stored"
    }

@app.put("/meeting/{meeting_id}")
def update_meeting(meeting_id: str, meeting: Meeting, background_tasks: BackgroundTasks, current_user: UserModel = Depends(get_current_user)):
    vector = model.encode(meeting.notes).tolist()
    tenant_upsert(current_user.tenant_id, qdrant, 
        collection_name=MEETING_COLLECTION,
        points=[
            PointStruct(
                id=meeting_id,
                vector=vector,
                payload={
                    "contact": meeting.contact,
                    "notes": meeting.notes,
                    "summary": meeting.summary,
                    "risks": meeting.risks,
                    "requests": meeting.requests,
                    "objections": meeting.objections,
                    "next_actions": meeting.next_actions,
                    "created_at": meeting.created_at,
                    "source": meeting.source
                }
            )
        ]
    )
    background_tasks.add_task(generate_and_cache_intelligence, meeting.contact)
    return {"status": "meeting updated"}

@app.delete("/meeting/{meeting_id}")
def delete_meeting(meeting_id: str, background_tasks: BackgroundTasks, current_user: UserModel = Depends(get_current_user)):
    res = qdrant.retrieve(collection_name=MEETING_COLLECTION, ids=[meeting_id])
    contact = res[0].payload.get("contact") if res else None
    tenant_delete(current_user.tenant_id, qdrant, MEETING_COLLECTION, meeting_id)
    if contact:
        background_tasks.add_task(generate_and_cache_intelligence, contact)
    return {"status": "meeting deleted"}

@app.get("/contact/{contact_name}/meeting-summary")
def meeting_summary(contact_name: str, current_user: UserModel = Depends(get_current_user)):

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

    response = generate_content_with_retry(prompt)

    return {
        "contact": contact_name,
        "meeting_count": len(results),
        "meeting_summary": response.text
    }

@app.get("/api/stats")
def get_global_stats(current_user: UserModel = Depends(get_current_user)):
    contacts_res = qdrant.scroll(collection_name=CONTACTS_COLLECTION, scroll_filter=build_tenant_filter(current_user.tenant_id), limit=10000)[0]
    deals_res = qdrant.scroll(collection_name=DEAL_COLLECTION, scroll_filter=build_tenant_filter(current_user.tenant_id), limit=10000)[0]
    followups_res = qdrant.scroll(collection_name=FOLLOWUP_COLLECTION, scroll_filter=build_tenant_filter(current_user.tenant_id), limit=10000)[0]
    meetings_res = qdrant.scroll(collection_name=MEETING_COLLECTION, scroll_filter=build_tenant_filter(current_user.tenant_id), limit=10000)[0]
    
    pipeline_val = sum(float(d.payload.get("value", 0)) for d in deals_res if str(d.payload.get("stage", "")).lower() not in ["won", "lost"])
    
    return {
        "contacts": len(contacts_res),
        "deals": len(deals_res),
        "followups": len(followups_res),
        "meetings": len(meetings_res),
        "pipeline_value": pipeline_val,
        "total_crm_records": len(contacts_res) + len(deals_res) + len(followups_res) + len(meetings_res)
    }

@app.get("/contact/{contact_name}/dashboard")
def contact_dashboard(contact_name: str, current_user: UserModel = Depends(get_current_user)):

    memories = qdrant.scroll(
        collection_name=COLLECTION_NAME,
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

    meetings = qdrant.scroll(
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

    response = generate_content_with_retry(prompt)

    return {
        "contact": contact_name,
        "memory_count": len(memories),
        "meeting_count": len(meetings),
        "dashboard": response.text
    }

@app.get("/contact/{contact_name}/timeline")
def contact_timeline(contact_name: str, current_user: UserModel = Depends(get_current_user)):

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
            "created_at": m.payload.get("created_at"),
            "summary": m.payload.get("summary", ""),
            "risks": m.payload.get("risks", ""),
            "requests": m.payload.get("requests", ""),
            "objections": m.payload.get("objections", ""),
            "next_actions": m.payload.get("next_actions", "")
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
def add_followup(followup: FollowUp, background_tasks: BackgroundTasks, current_user: UserModel = Depends(get_current_user)):
    followup.contact = resolve_canonical_entity(followup.contact, current_user.tenant_id)

    vector = model.encode(followup.task).tolist()

    tenant_upsert(current_user.tenant_id, qdrant, 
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
                  "modification_history": followup.modification_history,
                  "source": followup.source
}
            )
        ]
    )

    background_tasks.add_task(generate_and_cache_intelligence, followup.contact)
    return {
        "status": "followup stored"
    }

@app.get("/followups")
def get_followups(current_user: UserModel = Depends(get_current_user)):

    results = qdrant.scroll(scroll_filter=build_tenant_filter(current_user.tenant_id), 
        collection_name=FOLLOWUP_COLLECTION,
        limit=100)[0]

    return [{"id": str(r.id), **r.payload} for r in results]

@app.get("/overdue-followups")
def overdue_followups(current_user: UserModel = Depends(get_current_user)):

    results = qdrant.scroll(scroll_filter=build_tenant_filter(current_user.tenant_id), 
        collection_name=FOLLOWUP_COLLECTION,
        limit=100)[0]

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
def update_followup(followup_id: str, followup: FollowUp, background_tasks: BackgroundTasks, current_user: UserModel = Depends(get_current_user)):
    vector = model.encode(followup.task).tolist()
    tenant_upsert(current_user.tenant_id, qdrant, 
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
                  "modification_history": followup.modification_history,
                  "source": followup.source
                }
            )
        ]
    )
    background_tasks.add_task(generate_and_cache_intelligence, followup.contact)
    return {"status": "followup updated"}

@app.put("/followup/{followup_id}/status")
def update_followup_status(followup_id: str, body: UpdateFollowupStatus, background_tasks: BackgroundTasks, current_user: UserModel = Depends(get_current_user)):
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
def delete_followup(followup_id: str, current_user: UserModel = Depends(get_current_user)):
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
    tenant_delete(current_user.tenant_id, qdrant, FOLLOWUP_COLLECTION, followup_id)

    return {"status": "deleted", "id": followup_id}

@app.get("/contact/{contact_name}/generate-followups")
def generate_followups(contact_name: str, current_user: UserModel = Depends(get_current_user)):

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

    response = generate_content_with_retry(prompt)

    return {
        "contact": contact_name,
        "suggested_followups": response.text
    }

@app.get("/contact/{contact_name}/workspace")
def workspace(contact_name: str, current_user: UserModel = Depends(get_current_user)):

    # Wrap entire handler so any Qdrant or payload exception raises HTTPException
    # rather than letting an unhandled exception escape to ServerErrorMiddleware
    # (which sits outside CORSMiddleware and would strip CORS headers).
    try:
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

        followups = qdrant.scroll(
            collection_name=FOLLOWUP_COLLECTION,
            scroll_filter={
                "must": [{
                    "key": "contact",
                    "match": {"value": contact_name}
                }]
            },
            limit=100
        )[0]

        deals = qdrant.scroll(
            collection_name=DEAL_COLLECTION,
            scroll_filter={
                "must": [{
                    "key": "contact",
                    "match": {"value": contact_name}
                }]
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
            scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]},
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
def add_deal(deal: Deal, background_tasks: BackgroundTasks, current_user: UserModel = Depends(get_current_user)):
    deal.contact = resolve_canonical_entity(deal.contact, current_user.tenant_id)

    vector = model.encode(deal.title).tolist()

    tenant_upsert(current_user.tenant_id, qdrant, 
        collection_name=DEAL_COLLECTION,
        points=[
            PointStruct(
                id=str(uuid.uuid4()),
                vector=vector,
                payload={
                    "contact": deal.contact,
                    "title": deal.title,
                    "value": deal.value,
                    "stage": deal.stage,
                    "source": deal.source
                }
            )
        ]
    )

    background_tasks.add_task(generate_and_cache_intelligence, deal.contact)
    return {
        "status": "deal stored"
    }

@app.get("/deals")
def get_deals(current_user: UserModel = Depends(get_current_user)):

    results = qdrant.scroll(scroll_filter=build_tenant_filter(current_user.tenant_id), 
        collection_name=DEAL_COLLECTION,
        limit=100)[0]

    return [{"id": str(r.id), **r.payload} for r in results]

@app.post("/contact/{contact_name}/email/compose", response_model=EmailDraftResponse)
@limiter.limit("10/minute")
def compose_email_v2(request: Request, contact_name: str, req: ComposeEmailRequest, current_user: UserModel = Depends(get_current_user)):
    try:
        memories = qdrant.scroll(
            collection_name=COLLECTION_NAME,
            scroll_filter=Filter(must=[FieldCondition(key="contact", match=MatchValue(value=contact_name)), FieldCondition(key="tenant_id", match=MatchValue(value=current_user.tenant_id))]),
            limit=10
        )[0]
        meetings = qdrant.scroll(
            collection_name=MEETING_COLLECTION,
            scroll_filter=Filter(must=[FieldCondition(key="contact", match=MatchValue(value=contact_name)), FieldCondition(key="tenant_id", match=MatchValue(value=current_user.tenant_id))]),
            limit=3
        )[0]
        deals = qdrant.scroll(
            collection_name=DEAL_COLLECTION,
            scroll_filter=Filter(must=[FieldCondition(key="contact", match=MatchValue(value=contact_name)), FieldCondition(key="tenant_id", match=MatchValue(value=current_user.tenant_id))]),
            limit=5
        )[0]
        followups = qdrant.scroll(
            collection_name=FOLLOWUP_COLLECTION,
            scroll_filter=Filter(must=[FieldCondition(key="contact", match=MatchValue(value=contact_name)), FieldCondition(key="status", match=MatchValue(value="open")), FieldCondition(key="tenant_id", match=MatchValue(value=current_user.tenant_id))]),
            limit=5
        )[0]
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Database fetch failed: {str(e)}")

@app.get("/api/contacts/{contact_name}/score")
def get_contact_score(contact_name: str, current_user: UserModel = Depends(get_current_user)):
    try:
        existing_meta = qdrant.scroll(
            collection_name=AI_METADATA_COLLECTION,
            scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]},
            limit=1
        )[0]
        if existing_meta:
            ctx = existing_meta[0].payload.get("relationship_context", {})
            return ctx
    except Exception:
        pass
    return {}

    # Fetch AI generated insights (which fetches relations context too)
    insights = _get_gemini_insights(contact_name, current_user.tenant_id)
    
    memory_text = "\n".join(f"- {m.payload.get('text', '')}" for m in memories)
    meeting_text = "\n".join(f"- {m.payload.get('summary', m.payload.get('notes', ''))}" for m in meetings)
    deal_text = "\n".join(f"- {d.payload.get('title', '')} | Stage: {d.payload.get('stage', '')} | Value: ${d.payload.get('value', 0)}" for d in deals)
    followup_text = "\n".join(f"- {f.payload.get('task', '')} (Due: {f.payload.get('due_date', '')})" for f in followups)
    
    prompt = f"""
    You are an expert executive assistant drafting a hyper-personalized email to {contact_name}.
    You have attended every meeting, understand the relationship deeply, and know the current deal stage.
    
    CONTEXT:
    - Relationship Health: {insights.get('health_status', 'Unknown')} (Score: {insights.get('relationship_score', 'N/A')})
    - Key Risks: {insights.get('key_risks', 'None identified')}
    - Suggested Next Action: {insights.get('suggested_action', 'N/A')}
    
    TIMELINE / NOTES (Last 10):
    {memory_text if memory_text else 'None'}
    
    MEETING SUMMARIES (Last 3):
    {meeting_text if meeting_text else 'None'}
    
    ACTIVE DEALS:
    {deal_text if deal_text else 'None'}
    
    OPEN FOLLOWUPS:
    {followup_text if followup_text else 'None'}
    
    INSTRUCTIONS:
    - Mode: {req.mode}
    - Tone: {req.tone}
    - Length: {req.length}
    {f'- Custom Instructions: {req.custom_instructions}' if req.custom_instructions else ''}
    
    OUTPUT EXPECTATIONS:
    Return exactly a JSON object matching this schema:
    {{
        "subject": "The email subject line",
        "body": "The main email body text (use newlines \\n for formatting)",
        "key_objective": "A 1-sentence summary of what this email aims to achieve",
        "recommended_cta": "The specific call to action included in the email"
    }}
    Do not use placeholders (like [Your Name]). Infer context and write a complete, ready-to-send draft.
    """

    try:
        response = generate_content_with_retry(
            prompt,
            generation_config=genai.GenerationConfig(
                response_mime_type="application/json",
            )
        )
        import json
        return json.loads(response.text)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI Generation failed: {str(e)}")

@app.post("/contact/{contact_name}/email/save")
def save_email_to_timeline(contact_name: str, payload: dict, current_user: UserModel = Depends(get_current_user)):
    # Re-use memory collection with a special category
    text = f"Subject: {payload.get('subject', '')}\n\n{payload.get('body', '')}"
    vector = model.encode(text).tolist()
    point_id = str(uuid.uuid4())
    point = PointStruct(
        id=point_id,
        vector=vector,
        payload={
            "contact": contact_name,
            "text": text,
            "category": "email",
            "tags": ["AI Generated Email", payload.get("mode", "Draft")],
            "created_at": datetime.utcnow().isoformat(),
            "tenant_id": current_user.tenant_id,
            "source": "ai_generated"
        }
    )
    tenant_upsert(current_user.tenant_id, qdrant, collection_name=COLLECTION_NAME, points=[point])
    return {"status": "success", "id": point_id}

@app.put("/deal/{deal_id}/stage")
def update_deal_stage(deal_id: str, body: UpdateDealStage, background_tasks: BackgroundTasks, current_user: UserModel = Depends(get_current_user)):
    # 1. UUID format validation
    if not is_valid_uuid_v4(deal_id):
        raise HTTPException(status_code=422, detail="Invalid deal ID format")

    # 2. Existence check — normalize UUID to lowercase to match Qdrant's stored format
    results = qdrant.scroll(
        collection_name=DEAL_COLLECTION,
        scroll_filter=Filter(must=[HasIdCondition(has_id=[deal_id.lower()])]),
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
    
    # Log to timeline
    tenant_upsert(current_user.tenant_id, qdrant, collection_name=COLLECTION_NAME, points=[
        PointStruct(
            id=str(uuid.uuid4()),
            vector=model.encode(f"Deal '{r.payload['title']}' moved to {stage}").tolist(),
            payload={
                "contact": r.payload["contact"],
                "text": f"Deal '{r.payload['title']}' moved to {stage}",
                "category": "deal_update",
                "tags": ["deal", stage],
                "created_at": datetime.utcnow().isoformat(),
                "tenant_id": current_user.tenant_id
            }
        )
    ])

    background_tasks.add_task(generate_and_cache_intelligence, r.payload["contact"])
    background_tasks.add_task(update_relationship_context, r.payload["contact"], current_user.tenant_id)
    return {
        "id": str(r.id),
        "contact": r.payload["contact"],
        "title": r.payload["title"],
        "value": r.payload["value"],
        "stage": stage
    }

@app.put("/deal/{deal_id}")
def update_deal(deal_id: str, body: UpdateDeal, background_tasks: BackgroundTasks, current_user: UserModel = Depends(get_current_user)):
    if not is_valid_uuid_v4(deal_id):
        raise HTTPException(status_code=422, detail="Invalid deal ID format")

    results = qdrant.scroll(
        collection_name=DEAL_COLLECTION,
        scroll_filter=Filter(must=[HasIdCondition(has_id=[deal_id.lower()])]),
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
def delete_deal(deal_id: str, background_tasks: BackgroundTasks, current_user: UserModel = Depends(get_current_user)):
    if not is_valid_uuid_v4(deal_id):
        raise HTTPException(status_code=422, detail="Invalid deal ID format")

    results = qdrant.scroll(
        collection_name=DEAL_COLLECTION,
        scroll_filter=Filter(must=[HasIdCondition(has_id=[deal_id.lower()])]),
        limit=1
    )[0]
    if not results:
        raise HTTPException(status_code=404, detail="Deal not found")

    contact = results[0].payload.get("contact")
    tenant_delete(current_user.tenant_id, qdrant, DEAL_COLLECTION, deal_id)
    if contact:
        background_tasks.add_task(generate_and_cache_intelligence, contact)
    return {"status": "deal deleted"}

@app.get("/pipeline")
def pipeline(current_user: UserModel = Depends(get_current_user)):

    results = qdrant.scroll(scroll_filter=build_tenant_filter(current_user.tenant_id), 
        collection_name=DEAL_COLLECTION,
        limit=100)[0]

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
def pipeline_insights(current_user: UserModel = Depends(get_current_user)):

    results = qdrant.scroll(scroll_filter=build_tenant_filter(current_user.tenant_id), 
        collection_name=DEAL_COLLECTION,
        limit=100)[0]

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
        response = generate_content_with_retry(prompt)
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
def get_contacts(current_user: UserModel = Depends(get_current_user)):

    memories = qdrant.scroll(scroll_filter=build_tenant_filter(current_user.tenant_id), 
        collection_name=COLLECTION_NAME,
        limit=1000)[0]
        
    explicit_contacts = qdrant.scroll(scroll_filter=build_tenant_filter(current_user.tenant_id), 
        collection_name=CONTACTS_COLLECTION,
        limit=1000)[0]

    contacts = set()

    for m in memories:
        contact = m.payload.get("contact")
        if contact:
            contacts.add(contact)
            
    for c in explicit_contacts:
        contact = c.payload.get("contact")
        if contact:
            contacts.add(contact)

    return sorted(list(contacts))

@app.get("/contact/{contact_name}/relationship-score")
def relationship_score(contact_name: str, current_user: UserModel = Depends(get_current_user)):

    try:
        ai_meta = qdrant.scroll(
            collection_name=AI_METADATA_COLLECTION,
            scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]},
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

@app.get("/contact/{contact_name}/relationship-context")
def get_relationship_context(contact_name: str, current_user: UserModel = Depends(get_current_user)):
    try:
        ai_meta = qdrant.scroll(
            collection_name=AI_METADATA_COLLECTION,
            scroll_filter=Filter(must=[FieldCondition(key="contact", match=MatchValue(value=contact_name))]),
            limit=1
        )[0]
        if ai_meta:
            rel_context = ai_meta[0].payload.get("relationship_context", {})
        else:
            rel_context = {}
    except Exception:
        rel_context = {}

    return {
        "contact": contact_name,
        "context": rel_context
    }

@app.post("/contact/{contact_name}/relationship-context")
def update_relationship_context(contact_name: str, payload: RelationshipContext, current_user: UserModel = Depends(get_current_user)):
    # Fetch existing metadata to merge
    try:
        existing_meta = qdrant.scroll(
            collection_name=AI_METADATA_COLLECTION,
            scroll_filter=Filter(must=[FieldCondition(key="contact", match=MatchValue(value=contact_name))]),
            limit=1
        )[0]
        if existing_meta:
            existing_payload = existing_meta[0].payload
            point_id = existing_meta[0].id
        else:
            existing_payload = {"contact": contact_name}
            point_id = str(_uuid.uuid5(_uuid.NAMESPACE_DNS, f"ai_meta_{contact_name}"))
    except Exception:
        existing_payload = {"contact": contact_name}
        point_id = str(_uuid.uuid5(_uuid.NAMESPACE_DNS, f"ai_meta_{contact_name}"))

    existing_payload["relationship_context"] = payload.model_dump()
    existing_payload["updated_at"] = datetime.utcnow().isoformat()

    tenant_upsert(current_user.tenant_id, qdrant, 
        collection_name=AI_METADATA_COLLECTION,
        points=[
            PointStruct(
                id=point_id,
                vector=[0.0],
                payload=existing_payload
            )
        ]
    )
    return {"status": "success"}

@app.get("/contact/{contact_name}/email-draft")
def email_draft(contact_name: str, current_user: UserModel = Depends(get_current_user)):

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

@app.post("/contact/{contact_name}/email/custom")
@limiter.limit("10/minute")
def generate_custom_email(request: Request, contact_name: str, body: GenerateEmailRequest, current_user: UserModel = Depends(get_current_user)):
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
        response = generate_content_with_retry(prompt)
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

@app.post("/contact/{contact_name}/email/custom/freeform")
@limiter.limit("10/minute")
def generate_custom_email_freeform(request: Request, contact_name: str, body: GenerateEmailCustomRequest, current_user: UserModel = Depends(get_current_user)):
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
        response = generate_content_with_retry(prompt)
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
def save_email_draft(contact_name: str, body: SaveEmailDraftRequest, current_user: UserModel = Depends(get_current_user)):
    try:
        results = qdrant.scroll(
            collection_name=AI_METADATA_COLLECTION,
            scroll_filter={"must": [{"key": "contact", "match": {"value": contact_name}}]},
            limit=1
        )[0]

        if not results:
            point_id = str(_uuid.uuid5(_uuid.NAMESPACE_DNS, f"ai_meta_{contact_name}"))
            tenant_upsert(current_user.tenant_id, qdrant, 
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
    contact: Optional[str] = Field(default="", max_length=200)
    transcript: str = Field(..., max_length=500000)
@app.post("/meeting/process")
@limiter.limit("10/minute")
def process_meeting(request: Request, body: MeetingTranscript, current_user: UserModel = Depends(get_current_user)):
    if not body.transcript.strip():
        raise HTTPException(status_code=422, detail="Transcript is required")

    existing_contacts = get_contacts(current_user=current_user)
    existing_str = ", ".join(existing_contacts) if existing_contacts else "None yet"

    contact_instruction = f"Contact / Company: {body.contact}" if body.contact and body.contact.strip() else f"Identify the name of the main customer, prospect, or company from the transcript. IMPORTANT: If the company corresponds to an existing contact, use the EXACT name from this list: [{existing_str}]. If it is new, provide a clean, normalized name (e.g. 'Acme Corp' not 'Acme_corp')."

    prompt = f"""
You are a CRM intelligence assistant. Analyze the following meeting transcript or notes and extract structured CRM data.

{contact_instruction}

Transcript:
{body.transcript}

Extract and return ONLY valid JSON in exactly this structure (no markdown, no extra text):

{{
  "contact": "Extracted contact/company name (normalized or matching existing)",
  "category": "Industry or category of the company (e.g. 'Technology', 'Healthcare')",
  "summary": "2-3 sentence summary of the meeting",
  "risks": ["risk 1", "risk 2"],
  "requests": ["request 1", "request 2"],
  "objections": ["objection 1", "objection 2"],
  "next_actions": ["action 1", "action 2"],
  "proposed_deal": {{"title": "Suggested deal name", "value": 50000, "stage": "Proposal"}}
}}

Rules:
- Each array should contain short, actionable strings.
- If a category has no relevant content, return an empty array [].
- If the meeting strongly indicates a new deal opportunity, provide 'proposed_deal'. Otherwise, set 'proposed_deal' to null.
- Do not include any text outside the JSON object.
"""
    try:
        response = generate_content_with_retry(prompt)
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
            "category": parsed.get("category", "Uncategorized"),
            "summary": parsed.get("summary", ""),
            "risks": parsed.get("risks", []),
            "requests": parsed.get("requests", []),
            "objections": parsed.get("objections", []),
            "next_actions": parsed.get("next_actions", []),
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
def calendar_status(current_user: UserModel = Depends(get_current_user)):
    connected = bool(_calendar_tokens.get("access_token"))
    return {
        "connected": connected,
        "account": _calendar_tokens.get("email", None),
        "note": "Mock mode — replace token store with real Google OAuth to connect a live calendar.",
    }


@app.get("/calendar/auth")
def calendar_auth(current_user: UserModel = Depends(get_current_user)):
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
def calendar_mock_connect(current_user: UserModel = Depends(get_current_user)):
    """Simulates a successful OAuth callback in mock mode."""
    _calendar_tokens["access_token"] = "mock_token_12345"
    _calendar_tokens["email"] = "you@yourcompany.com"
    # Redirect back to the frontend calendar page
    from fastapi.responses import RedirectResponse
    return RedirectResponse(url="http://localhost:5173/calendar?connected=1")


@app.get("/calendar/callback")
def calendar_callback(code: str = None, error: str = None, current_user: UserModel = Depends(get_current_user)):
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
def calendar_events(max_results: int = 20, current_user: UserModel = Depends(get_current_user)):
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
def calendar_disconnect(current_user: UserModel = Depends(get_current_user)):
    _calendar_tokens.clear()
    return {"status": "disconnected"}


@app.get("/test-gemini")
def test_gemini(current_user: UserModel = Depends(get_current_user)):
    response = generate_content_with_retry(
        "Say hello to Stormforge."
    )

    return {
        "response": response.text
    }
