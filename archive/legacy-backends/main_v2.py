from fastapi import FastAPI
from pydantic import BaseModel
from sentence_transformers import SentenceTransformer
from qdrant_client import QdrantClient
from qdrant_client.models import VectorParams, Distance, PointStruct
import uuid
import os
from dotenv import load_dotenv
import google.generativeai as genai
from datetime import datetime

load_dotenv()

genai.configure(
    api_key=os.getenv("GEMINI_API_KEY")
)

GEMINI_MODEL = "gemini-2.5-flash"
gemini_model = genai.GenerativeModel(GEMINI_MODEL)
app = FastAPI()

# Connect to Qdrant
qdrant = QdrantClient("localhost", port=6333)

COLLECTION_NAME = "memories"
MEETING_COLLECTION = "meetings"
FOLLOWUP_COLLECTION = "followups"
DEAL_COLLECTION = "deals"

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

class Deal(BaseModel):
    contact: str
    title: str
    value: float
    stage: str

@app.get("/")
def home():
    return {"message": "AI Workspace Running"}

@app.post("/memory")
def add_memory(memory: Memory):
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

    return {"status": "memory stored"}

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
def get_contact_memories(contact_name: str):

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
            "text": r.payload["text"],
            "tags": r.payload["tags"],
            "category": r.payload["category"],
            "contact": r.payload["contact"],
        }
        for r in results
    ]

@app.get("/contact/{contact_name}/summary")
def contact_summary(contact_name: str):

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

    response = gemini_model.generate_content(prompt)

    return {
        "contact": contact_name,
        "memory_count": len(results),
        "summary": response.text
    }

@app.get("/contact/{contact_name}/action")
def contact_action(contact_name: str):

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

    response = gemini_model.generate_content(prompt)

    return {
        "contact": contact_name,
        "action_plan": response.text
    }

@app.post("/meeting")
def add_meeting(meeting: Meeting):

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

    return {
        "status": "meeting stored"
    }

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
def contact_dashboard(contact_name: str):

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

    response = gemini_model.generate_content(prompt)

    return {
        "contact": contact_name,
        "memory_count": len(memories),
        "meeting_count": len(meetings),
        "dashboard": response.text
    }

@app.get("/contact/{contact_name}/timeline")
def contact_timeline(contact_name: str):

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
            "type": "memory",
            "content": m.payload["text"],
            "created_at": m.payload.get("created_at")
        })

    for m in meetings:
        events.append({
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
def add_followup(followup: FollowUp):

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
                  "status": followup.status
}
            )
        ]
    )

    return {
        "status": "followup stored"
    }

@app.get("/followups")
def get_followups():

    results = qdrant.scroll(
        collection_name=FOLLOWUP_COLLECTION,
        limit=100
    )[0]

    return [
        r.payload
        for r in results
    ]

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

            overdue.append(
                r.payload
            )

    return overdue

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
def workspace(contact_name: str):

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

    memory_text = "\n".join(
        m.payload["text"]
        for m in memories
    )

    meeting_text = "\n".join(
        m.payload["notes"]
        for m in meetings
    )

    deal_text = "\n".join(
        f"{d.payload['title']} | {d.payload['stage']} | ${d.payload['value']}"
        for d in deals
    )

    prompt = f"""
    Customer: {contact_name}

    Memories:
    {memory_text}

    Meetings:
    {meeting_text}

    Deals:
    {deal_text}

    Generate:

    1. Executive Summary
    2. Current Status
    3. Risks
    4. Opportunities
    5. Recommended Next Action

    Keep it concise.
    """

    response = gemini_model.generate_content(prompt)

    return {
        "contact": contact_name,

        "counts": {
            "memories": len(memories),
            "meetings": len(meetings),
            "followups": len(followups),
            "deals": len(deals)
        },

        "workspace_summary": response.text,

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

        "followups": [
            f.payload
            for f in followups
        ],

        "deals": [
            d.payload
            for d in deals
        ]
    }

@app.post("/deal")
def add_deal(deal: Deal):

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

    return {
        "status": "deal stored"
    }

@app.get("/deals")
def get_deals():

    results = qdrant.scroll(
        collection_name=DEAL_COLLECTION,
        limit=100
    )[0]

    return [
        r.payload
        for r in results
    ]

@app.get("/pipeline")
def pipeline():

    results = qdrant.scroll(
        collection_name=DEAL_COLLECTION,
        limit=100
    )[0]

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
            pipeline[stage].append(
                r.payload
            )

    return pipeline

@app.get("/pipeline")
def pipeline():

    results = qdrant.scroll(
        collection_name=DEAL_COLLECTION,
        limit=100
    )[0]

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
            pipeline[stage].append(
                r.payload
            )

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

    response = gemini_model.generate_content(prompt)

    return {
        "pipeline_insights": response.text
    }

@app.get("/contacts")
def get_contacts():

    memories = qdrant.scroll(
        collection_name=COLLECTION_NAME,
        limit=1000
    )[0]

    contacts = set()

    for m in memories:
        contact = m.payload.get("contact")

        if contact:
            contacts.add(contact)

    return sorted(list(contacts))

@app.get("/contact/{contact_name}/relationship-score")
def relationship_score(contact_name: str):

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

    memory_text = "\n".join(
        m.payload["text"]
        for m in memories
    )

    meeting_text = "\n".join(
        m.payload["notes"]
        for m in meetings
    )

    deal_text = "\n".join(
        d.payload["title"]
        for d in deals
    )

    prompt = f"""
    Analyze this customer relationship.

    Customer:
    {contact_name}

    Memories:
    {memory_text}

    Meetings:
    {meeting_text}

    Deals:
    {deal_text}

    Return:

    Relationship Score (0-100)
    Buying Intent
    Risk Level
    Reasoning

    Keep concise.
    """

    response = gemini_model.generate_content(prompt)

    return {
        "contact": contact_name,
        "analysis": response.text
    }

@app.get("/test-gemini")
def test_gemini():
    response = gemini_model.generate_content(
        "Say hello to Stormforge."
    )

    return {
        "response": response.text
    }



