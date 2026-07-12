import logging
import json
import time
import uuid
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from supabase import Client
from typing import List, Dict, Any
import google.generativeai as genai

from backend.api.deps import get_db, get_db_webhook_compatible
from backend.api.v2.schemas import (
    CaptureRequest, CaptureResponse, CaptureInputType,
    ResolvedContact, CaptureProposal, ProposalType,
    CommitRequest, CommitResponse, ProposalAction
)
from backend.repositories.contacts import ContactRepository

logger = logging.getLogger("rerir.api.v2.capture")
router = APIRouter(tags=["Capture Engine"])

# Using the new schema for structured output from Gemini
CAPTURE_EXTRACTION_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "contact": {
            "type": "OBJECT",
            "properties": {
                "name": {"type": "STRING"},
                "company": {"type": "STRING"},
                "email": {"type": "STRING"},
                "phone": {"type": "STRING"},
                "job_title": {"type": "STRING"},
                "is_existing": {"type": "BOOLEAN"}
            },
            "required": ["name"]
        },
        "interaction_type": {"type": "STRING"},
        "proposals": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "type": {
                        "type": "STRING",
                        "enum": [
                            "create_memory", "create_followup", "create_deal", 
                            "update_deal", "create_contact", "update_contact", 
                            "log_interaction", "competitor_mention", 
                            "buying_signal", "risk_flag"
                        ]
                    },
                    "data": {
                        "type": "OBJECT",
                        "description": "The payload for this proposal. E.g., for create_memory: {'text': '...', 'category': '...', 'tags': [...]}"
                    },
                    "confidence": {"type": "NUMBER"},
                    "reasoning": {"type": "STRING"}
                },
                "required": ["type", "data", "confidence", "reasoning"]
            }
        }
    },
    "required": ["contact", "proposals", "interaction_type"]
}

def _build_extraction_prompt(capture_req: CaptureRequest, existing_contacts: List[Dict]) -> str:
    contacts_str = json.dumps([{"id": c["id"], "name": c["canonical_name"], "company": c.get("company_id")} for c in existing_contacts])
    return f"""
You are Rerir's Capture Engine — an expert CRM intelligence extractor.

INPUT TYPE: {capture_req.input_type.value}
SOURCE: {capture_req.source.value}

RAW INPUT:
{capture_req.content}

ADDITIONAL METADATA:
{json.dumps(capture_req.metadata, indent=2)}

EXISTING CONTACTS IN THIS WORKSPACE:
{contacts_str}

HINT CONTACT: {capture_req.hint_contact or 'None'}

TODAY'S DATE: {datetime.now().strftime('%Y-%m-%d')} ({datetime.now().strftime('%A')})

INSTRUCTIONS:
1. Identify the primary contact and company. Match against existing contacts if possible. If multiple contacts are present, default to the one in the 'From' header unless explicitly overridden.
2. Extract every actionable piece of information.
3. For each extraction, assign a confidence score (0.0-1.0) and a brief reasoning.
4. Resolve relative dates ("next Friday") to actual ISO dates based on TODAY'S DATE and the provided timezone.
5. Detect competitor mentions, buying signals, risks, and sentiment.
6. Only extract RISK_FLAG for deal-breaking events, not standard negotiations.
7. If a deal value or stage change is implied, propose it.
8. Do NOT propose anything you are not reasonably confident about. Do not invent dates.
"""

from backend.events.dispatcher import dispatcher
from backend.events.event_types import DomainEvent
from backend.events.base import EventPayload

def process_capture(
    req: CaptureRequest,
    db: Client
) -> CaptureResponse:
    start_time = time.time()
    
    # 1. Resolve tenant_id
    user_res = db.table("users").select("tenant_id, id").execute()
    if not user_res.data:
        # Fallback to fetching the first tenant and an admin if using API key without active user session
        user_res = db.table("users").select("tenant_id, id").limit(1).execute()
        if not user_res.data:
            raise HTTPException(status_code=403, detail="User not found")
            
    tenant_id = user_res.data[0]["tenant_id"]
    user_id = user_res.data[0]["id"]
    
    # 2. Store Capture Event (Pending)
    capture_event = db.table("capture_events").insert({
        "tenant_id": tenant_id,
        "user_id": user_id,
        "input_type": req.input_type.value,
        "source": req.source.value,
        "raw_content": req.content,
        "metadata": req.metadata,
        "status": "pending"
    }).execute().data[0]
    
    # 3. Fetch existing contacts for context
    repo = ContactRepository(db)
    contacts = repo.list_all(limit=1000)
    
    # 4. Generate AI extraction
    import main
    prompt = _build_extraction_prompt(req, contacts)
    try:
        response = main.gemini_model.generate_content(
            prompt,
            generation_config=genai.GenerationConfig(
                response_mime_type="application/json",
                response_schema=CAPTURE_EXTRACTION_SCHEMA,
            )
        )
        ai_data = json.loads(response.text)
    except Exception as e:
        logger.error(f"Gemini extraction failed: {e}")
        db.table("capture_events").update({"status": "failed"}).eq("id", capture_event["id"]).execute()
        raise HTTPException(status_code=500, detail="AI processing failed")
        
    # 5. Resolve Contact
    ai_contact = ai_data.get("contact", {})
    resolved_contact = None
    
    contact_name = ai_contact.get("name", "")
    if req.hint_contact:
        contact_name = req.hint_contact
        
    if contact_name:
        for c in contacts:
            if c["canonical_name"].lower() == contact_name.lower():
                resolved_contact = c
                break
                
    if resolved_contact:
        res_contact = ResolvedContact(
            id=resolved_contact["id"],
            name=resolved_contact["canonical_name"],
            company=resolved_contact.get("company_id"),
            confidence=0.95,
            is_new=False
        )
    else:
        res_contact = ResolvedContact(
            name=contact_name or "Unknown",
            company=ai_contact.get("company"),
            confidence=0.8,
            is_new=True
        )
        
    db.table("capture_events").update({
        "status": "proposals_ready",
        "processed_at": datetime.utcnow().isoformat(),
        "resolved_contact_id": res_contact.id if not res_contact.is_new else None,
        "resolved_contact_name": res_contact.name
    }).eq("id", capture_event["id"]).execute()
    
    # 6. Save Proposals
    proposals_response = []
    proposals_insert = []
    
    for p in ai_data.get("proposals", []):
        proposal_id = str(uuid.uuid4())
        p_type = p.get("type", "log_interaction")
        
        proposals_insert.append({
            "id": proposal_id,
            "capture_event_id": capture_event["id"],
            "tenant_id": tenant_id,
            "proposal_type": p_type,
            "proposed_data": p.get("data", {}),
            "confidence": float(p.get("confidence", 0.5)),
            "reasoning": p.get("reasoning", ""),
            "status": "pending"
        })
        
        proposals_response.append(CaptureProposal(
            id=proposal_id,
            type=ProposalType(p_type),
            data=p.get("data", {}),
            confidence=float(p.get("confidence", 0.5)),
            reasoning=p.get("reasoning", "")
        ))
        
    if proposals_insert:
        db.table("capture_proposals").insert(proposals_insert).execute()
        
    processing_time = int((time.time() - start_time) * 1000)
    
    return CaptureResponse(
        capture_event_id=capture_event["id"],
        resolved_contact=res_contact,
        proposals=proposals_response,
        processing_time_ms=processing_time
    )

@router.get("/feed")
def get_feed(db: Client = Depends(get_db)):
    user_res = db.table("users").select("tenant_id").limit(1).execute()
    if not user_res.data:
        raise HTTPException(status_code=403, detail="User not found")
    tenant_id = user_res.data[0]["tenant_id"]

    events = db.table("capture_events").select("*").eq("tenant_id", tenant_id).order("created_at", desc=True).limit(50).execute()
    
    event_ids = [e["id"] for e in events.data]
    proposals = []
    if event_ids:
        proposals_res = db.table("capture_proposals").select("*").in_("capture_event_id", event_ids).execute()
        proposals = proposals_res.data
        
    for e in events.data:
        e["proposals"] = [p for p in proposals if p["capture_event_id"] == e["id"]]
        
    return {"items": events.data}

@router.post("/", response_model=CaptureResponse)
def capture_input(
    req: CaptureRequest,
    db: Client = Depends(get_db_webhook_compatible)
):
    return process_capture(req, db)

@router.post("/{capture_event_id}/commit", response_model=CommitResponse)
def commit_capture(
    capture_event_id: str,
    req: CommitRequest,
    background_tasks: BackgroundTasks,
    db: Client = Depends(get_db)
):
    start_time = time.time()
    # 1. Resolve tenant_id
    user_res = db.table("users").select("tenant_id, id").execute()
    if not user_res.data:
        raise HTTPException(status_code=403, detail="User not found")
    tenant_id = user_res.data[0]["tenant_id"]
    
    # Check event
    event_res = db.table("capture_events").select("*").eq("id", capture_event_id).eq("tenant_id", tenant_id).execute()
    if not event_res.data:
        raise HTTPException(status_code=404, detail="Capture event not found")
    event = event_res.data[0]
    
    if event["status"] in ["committed", "rejected"]:
        # Idempotency: return success if already processed to prevent duplicate writes on retries
        return CommitResponse(committed=0, rejected=0, entities_created=[])
        
    proposals_res = db.table("capture_proposals").select("*").eq("capture_event_id", capture_event_id).execute()
    proposals_map = {p["id"]: p for p in proposals_res.data}
    
    import main # to use Qdrant and other logic
    
    committed_count = 0
    rejected_count = 0
    entities_created = []
    
    contact_name = event["resolved_contact_name"]
        
    for decision in req.decisions:
        prop = proposals_map.get(decision.proposal_id)
        if not prop:
            continue
            
        if decision.action == ProposalAction.reject.value:
            db.table("capture_proposals").update({"status": "rejected", "decided_at": datetime.utcnow().isoformat()}).eq("id", prop["id"]).execute()
            rejected_count += 1
            continue
            
        final_data = decision.edited_data if decision.edited_data else prop["proposed_data"]
        status = "edited" if decision.action == ProposalAction.edit.value else "accepted"
        
        ptype = prop["proposal_type"]
        new_entity_id = str(uuid.uuid4())
        
        try:
            if ptype in ["create_memory", "log_interaction"]:
                text = final_data.get("text", event["raw_content"])
                category = final_data.get("category", "note")
                tags = final_data.get("tags", [])
                
                point = main.PointStruct(
                    id=new_entity_id,
                    vector=main.model.encode(text).tolist(),
                    payload={
                        "contact": contact_name,
                        "text": text,
                        "category": category,
                        "tags": tags,
                        "created_at": datetime.utcnow().isoformat(),
                        "tenant_id": tenant_id,
                        "source": event["source"]
                    }
                )
                main.tenant_upsert(tenant_id, main.qdrant, main.COLLECTION_NAME, [point])
                entities_created.append({"type": "memory", "id": new_entity_id})
                
                db.table("interactions").insert({
                    "tenant_id": tenant_id,
                    "contact_id": event["resolved_contact_id"],
                    "type": "note",
                    "raw_content": text,
                    "capture_event_id": capture_event_id
                }).execute()
                
            elif ptype == "create_followup":
                task = final_data.get("task", "")
                due_date = final_data.get("due_date", datetime.utcnow().isoformat())
                priority = final_data.get("priority", "medium")
                
                point = main.PointStruct(
                    id=new_entity_id,
                    vector=main.model.encode(f"{task} (Due: {due_date})").tolist(),
                    payload={
                        "contact": contact_name,
                        "task": task,
                        "due_date": due_date,
                        "priority": priority,
                        "status": "open",
                        "created_at": datetime.utcnow().isoformat(),
                        "tenant_id": tenant_id
                    }
                )
                main.tenant_upsert(tenant_id, main.qdrant, main.FOLLOWUP_COLLECTION, [point])
                entities_created.append({"type": "followup", "id": new_entity_id})
                
                db.table("followups").insert({
                    "tenant_id": tenant_id,
                    "contact_id": event["resolved_contact_id"],
                    "task": task,
                    "priority": priority,
                    "capture_event_id": capture_event_id
                }).execute()
                
            elif ptype == "create_deal":
                title = final_data.get("title", f"Deal with {contact_name}")
                value = final_data.get("value", 0)
                stage = final_data.get("stage", "lead")
                
                point = main.PointStruct(
                    id=new_entity_id,
                    vector=main.model.encode(f"Deal: {title} (${value}) in {stage}").tolist(),
                    payload={
                        "contact": contact_name,
                        "title": title,
                        "value": value,
                        "stage": stage,
                        "created_at": datetime.utcnow().isoformat(),
                        "tenant_id": tenant_id
                    }
                )
                main.tenant_upsert(tenant_id, main.qdrant, main.DEAL_COLLECTION, [point])
                entities_created.append({"type": "deal", "id": new_entity_id})
                
                valid_stages = ['lead', 'qualified', 'demo', 'proposal', 'negotiation', 'won', 'lost']
                db.table("deals").insert({
                    "tenant_id": tenant_id,
                    "contact_id": event["resolved_contact_id"],
                    "title": title,
                    "value": value,
                    "stage": stage if stage in valid_stages else 'lead'
                }).execute()
                
            elif ptype in ["competitor_mention", "buying_signal", "risk_flag"]:
                text = final_data.get("competitor", final_data.get("signal", final_data.get("risk", str(final_data))))
                point = main.PointStruct(
                    id=new_entity_id,
                    vector=main.model.encode(text).tolist(),
                    payload={
                        "contact": contact_name,
                        "text": text,
                        "category": ptype,
                        "tags": [ptype],
                        "created_at": datetime.utcnow().isoformat(),
                        "tenant_id": tenant_id,
                        "source": event["source"]
                    }
                )
                main.tenant_upsert(tenant_id, main.qdrant, main.COLLECTION_NAME, [point])
                entities_created.append({"type": "memory", "id": new_entity_id})
            
            db.table("capture_proposals").update({
                "status": status,
                "user_edited_data": decision.edited_data,
                "committed_entity_type": ptype,
                "committed_entity_id": new_entity_id,
                "decided_at": datetime.utcnow().isoformat()
            }).eq("id", prop["id"]).execute()
            
            committed_count += 1
            
        except Exception as e:
            logger.error(f"Failed to commit proposal {prop['id']}: {e}")
            db.table("capture_proposals").update({"status": "failed", "reasoning": str(e)}).eq("id", prop["id"]).execute()
            
    commit_latency = int((time.time() - start_time) * 1000)
    db.table("capture_events").update({
        "status": "committed",
        "committed_at": datetime.utcnow().isoformat(),
        "metadata": {**(event.get("metadata") or {}), "commit_latency_ms": commit_latency}
    }).eq("id", capture_event_id).execute()
    
    # Dispatch CAPTURE_COMMITTED event via Event Bus instead of hardcoded side effects
    dispatcher.publish(EventPayload(
        event_type=DomainEvent.CAPTURE_COMMITTED,
        tenant_id=tenant_id,
        user_id=event.get("user_id", "system"),
        data={
            "capture_event_id": capture_event_id,
            "contact_name": contact_name,
            "contact_id": event.get("resolved_contact_id"),
            "source": event.get("source"),
            "entities_created": entities_created
        }
    ))
    
    return CommitResponse(
        committed=committed_count,
        rejected=rejected_count,
        entities_created=entities_created
    )
