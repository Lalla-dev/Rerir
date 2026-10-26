import logging
import json
import time
import uuid
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from supabase import Client
from typing import List, Dict, Any, Optional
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
from backend.events.dispatcher import dispatcher
from backend.events.event_types import DomainEvent
from backend.events.base import EventPayload

from backend.ai.prompt_builder import (
    load_prompt_template,
    build_extraction_prompt,
    get_schema,
    get_configured_prompt_version,
)

def _to_vector(text: str) -> List[float]:
    import main
    vec = main.model.encode(text)
    return vec.tolist() if hasattr(vec, "tolist") else list(vec)

def _tenant_upsert(tenant_id: str, client, collection_name: str, points: list):
    import main
    if hasattr(main, "tenant_upsert"):
        return main.tenant_upsert(tenant_id, client, collection_name, points)
    for point in points:
        if hasattr(point, "payload"):
            if point.payload is None:
                point.payload = {}
            point.payload["tenant_id"] = tenant_id
    if hasattr(client, "upsert"):
        return client.upsert(collection_name=collection_name, points=points)

def _build_extraction_prompt(
    capture_req: CaptureRequest,
    existing_contacts: List[Dict],
    template: Optional[dict] = None,
    template_version: Optional[str] = None,
) -> str:
    """Thin wrapper that adapts the CaptureRequest to the shared prompt builder."""
    return build_extraction_prompt(
        input_type=capture_req.input_type.value,
        source=capture_req.source.value,
        content=capture_req.content,
        existing_contacts=existing_contacts,
        hint_contact=capture_req.hint_contact,
        metadata=capture_req.metadata,
        template=template,
        template_version=template_version,
    )

def process_capture(
    req: CaptureRequest,
    db: Client
) -> CaptureResponse:
    start_time = time.time()
    
    # 1. Resolve tenant_id and user_id strictly
    tenant_id = getattr(db, "auth_tenant_id", None)
    if not isinstance(tenant_id, str):
        tenant_id = None
    user_id = getattr(db, "auth_user_id", None)
    if not isinstance(user_id, str):
        user_id = None

    if not tenant_id:
        user_res = db.table("users").select("tenant_id, id").execute()
        if not user_res.data:
            user_res = db.table("users").select("tenant_id, id").limit(1).execute()
            if not user_res.data:
                raise HTTPException(status_code=403, detail="User not found")
        tenant_id = user_res.data[0]["tenant_id"]
        user_id = user_res.data[0].get("id")
    elif not user_id:
        user_res = db.table("users").select("id").eq("tenant_id", tenant_id).order("created_at").limit(1).execute()
        user_id = user_res.data[0]["id"] if user_res.data else str(uuid.uuid4())
        
    # 2. Resolve configured prompt version & store Capture Event (Pending)
    active_version = get_configured_prompt_version()
    template = load_prompt_template(active_version)
    event_metadata = dict(req.metadata or {})
    event_metadata["prompt_version"] = active_version

    capture_event = db.table("capture_events").insert({
        "tenant_id": tenant_id,
        "user_id": user_id,
        "input_type": req.input_type.value,
        "source": req.source.value,
        "raw_content": req.content,
        "metadata": event_metadata,
        "status": "pending"
    }).execute().data[0]
    
    # 3. Fetch existing contacts for context
    repo = ContactRepository(db)
    contacts = repo.list_all(limit=1000)
    
    # 4. Generate AI extraction using configured production prompt
    import main
    logger.info(f"Capture Engine using prompt: {template.get('id', 'unknown')} (v{template.get('version', active_version)})")
    prompt = _build_extraction_prompt(req, contacts, template)
    try:
        response = main.gemini_model.generate_content(
            prompt,
            generation_config=genai.GenerationConfig(
                response_mime_type="application/json",
                response_schema=get_schema(template),
            )
        )
        ai_data = json.loads(response.text)
        
        tokens_used = 0
        llm_cost = 0.0
        if hasattr(response, "usage_metadata"):
            tokens_used = response.usage_metadata.total_token_count
            input_tokens = response.usage_metadata.prompt_token_count
            output_tokens = response.usage_metadata.candidates_token_count
            # Gemini 2.5 Flash pricing: $0.075/1M input, $0.30/1M output
            llm_cost = (input_tokens / 1_000_000 * 0.075) + (output_tokens / 1_000_000 * 0.30)
            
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
        "resolved_contact_name": res_contact.name,
        "tokens_used": tokens_used,
        "llm_cost": float(llm_cost)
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
            "human_summary": p.get("human_summary", ""),
            "confidence_reasons": p.get("confidence_reasons", []),
            "source_context": p.get("source_context", {}),
            "status": "pending"
        })
        
        proposals_response.append(CaptureProposal(
            id=proposal_id,
            type=ProposalType(p_type),
            data=p.get("data", {}),
            confidence=float(p.get("confidence", 0.5)),
            reasoning=p.get("reasoning", ""),
            human_summary=p.get("human_summary", ""),
            confidence_reasons=p.get("confidence_reasons", []),
            source_context=p.get("source_context", {})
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
@router.post("", response_model=CaptureResponse, include_in_schema=False)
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
    db: Client = Depends(get_db_webhook_compatible)
):
    start_time = time.time()
    # 1. Resolve tenant_id and user_id strictly
    tenant_id = getattr(db, "auth_tenant_id", None)
    if not isinstance(tenant_id, str):
        tenant_id = None
    user_id = getattr(db, "auth_user_id", None)
    if not isinstance(user_id, str):
        user_id = None
    if not tenant_id:
        user_res = db.table("users").select("tenant_id, id").execute()
        if not user_res.data:
            raise HTTPException(status_code=403, detail="User not found")
        tenant_id = user_res.data[0]["tenant_id"]
        user_id = user_res.data[0].get("id")
    
    # Check event belongs strictly to this tenant
    event_res = db.table("capture_events").select("*").eq("id", capture_event_id).eq("tenant_id", tenant_id).execute()
    if not event_res.data:
        raise HTTPException(status_code=404, detail="Capture event not found")
    event = event_res.data[0]
    
    if event["status"] in ["committed", "rejected"]:
        # Idempotency: return success if already processed to prevent duplicate writes on retries
        return CommitResponse(committed=0, rejected=0, entities_created=[])
        
    proposals_res = db.table("capture_proposals").select("*").eq("capture_event_id", capture_event_id).eq("tenant_id", tenant_id).execute()
    proposals_map = {p["id"]: p for p in proposals_res.data}
    
    import main # to use Qdrant and other logic
    
    committed_count = 0
    rejected_count = 0
    failed_count = 0
    entities_created = []
    
    contact_name = event.get("resolved_contact_name") or "Unknown"
    resolved_contact_id = event.get("resolved_contact_id")
    
    # Sort decisions so contact creation/merging occurs FIRST.
    # This guarantees that if a new contact is created or an alias is merged,
    # the canonical contact_id is resolved before downstream interactions, followups, or deals are created.
    def decision_priority(decision):
        p = proposals_map.get(decision.proposal_id)
        if not p:
            return 99
        pt = p.get("proposal_type")
        if pt == "create_contact":
            return 0
        if pt == "merge_contact":
            return 1
        return 2

    sorted_decisions = sorted(req.decisions, key=decision_priority)
        
    for decision in sorted_decisions:
        prop = proposals_map.get(decision.proposal_id)
        if not prop:
            continue
            
        # Verify proposal belongs strictly to this tenant
        if prop.get("tenant_id") and prop["tenant_id"] != tenant_id:
            logger.warning(f"Cross-tenant proposal mutation attempt blocked: {prop['id']}")
            continue

        # Skip already committed proposals on retry to prevent duplicate writes
        if prop.get("status") in ["accepted", "edited"] and prop.get("committed_entity_id"):
            committed_count += 1
            entities_created.append({
                "type": prop.get("committed_entity_type") or prop["proposal_type"],
                "id": prop["committed_entity_id"]
            })
            continue

        if decision.action == ProposalAction.reject.value:
            db.table("capture_proposals").update({
                "status": "rejected",
                "decided_at": datetime.utcnow().isoformat()
            }).eq("id", prop["id"]).eq("tenant_id", tenant_id).execute()
            rejected_count += 1
            continue
            
        final_data = decision.edited_data if decision.edited_data else prop["proposed_data"]
        status = "edited" if decision.action == ProposalAction.edit.value else "accepted"
        
        ptype = prop["proposal_type"]
        new_entity_id = str(uuid.uuid4())
        
        try:
            if ptype == "create_contact":
                c_name = final_data.get("canonical_name") or final_data.get("name") or contact_name
                email = final_data.get("email")
                
                # Check if contact already exists in this tenant by name or email
                existing_contact = None
                existing_name = db.table("contacts").select("id, canonical_name").eq("tenant_id", tenant_id).ilike("canonical_name", c_name).execute()
                if existing_name.data:
                    existing_contact = existing_name.data[0]
                elif email:
                    existing_email = db.table("contacts").select("id, canonical_name").eq("tenant_id", tenant_id).eq("email", email).execute()
                    if existing_email.data:
                        existing_contact = existing_email.data[0]
                
                if existing_contact and isinstance(existing_contact.get("id"), str):
                    new_contact_id = existing_contact["id"]
                else:
                    new_contact_id = str(uuid.uuid4())
                    contact_record = {
                        "id": new_contact_id,
                        "tenant_id": tenant_id,
                        "canonical_name": c_name,
                        "email": email,
                        "phone": final_data.get("phone"),
                        "job_title": final_data.get("job_title"),
                        "linkedin_url": final_data.get("linkedin_url"),
                        "timezone": final_data.get("timezone"),
                        "location": final_data.get("location"),
                        "created_by": user_id or event.get("user_id"),
                    }
                    contact_record = {k: v for k, v in contact_record.items() if v is not None}
                    db.table("contacts").insert(contact_record).execute()
                
                resolved_contact_id = new_contact_id
                contact_name = c_name
                event["resolved_contact_id"] = new_contact_id
                event["resolved_contact_name"] = contact_name
                db.table("capture_events").update({
                    "resolved_contact_id": new_contact_id,
                    "resolved_contact_name": contact_name
                }).eq("id", capture_event_id).eq("tenant_id", tenant_id).execute()
                
                new_entity_id = new_contact_id
                entities_created.append({"type": "contact", "id": new_contact_id})

            elif ptype == "merge_contact":
                # Target-aware merge: preserve validated v3.2 behavior
                target_id = final_data.get("target_contact_id")
                if target_id:
                    resolved_contact_id = target_id
                    event["resolved_contact_id"] = target_id
                    target_name = final_data.get("target_contact_name")
                    if target_name:
                        contact_name = target_name
                        event["resolved_contact_name"] = target_name
                    db.table("capture_events").update({
                        "resolved_contact_id": target_id,
                        "resolved_contact_name": contact_name
                    }).eq("id", capture_event_id).eq("tenant_id", tenant_id).execute()
                    new_entity_id = target_id
                entities_created.append({"type": "contact_merge", "id": new_entity_id})

            elif ptype == "update_contact":
                target_id = final_data.get("contact_id") or resolved_contact_id
                if target_id:
                    allowed_fields = ["email", "phone", "job_title", "linkedin_url", "timezone", "location"]
                    update_data = {k: v for k, v in final_data.items() if k in allowed_fields and v is not None}
                    if update_data:
                        db.table("contacts").update(update_data).eq("id", target_id).eq("tenant_id", tenant_id).execute()
                    new_entity_id = target_id
                entities_created.append({"type": "contact_update", "id": new_entity_id})

            elif ptype in ["create_memory", "log_interaction"]:
                text = final_data.get("text", event["raw_content"])
                category = final_data.get("category", "note")
                tags = final_data.get("tags", [])
                
                point = main.PointStruct(
                    id=new_entity_id,
                    vector=_to_vector(text),
                    payload={
                        "contact": contact_name,
                        "text": text,
                        "category": category,
                        "tags": tags,
                        "created_at": datetime.utcnow().isoformat(),
                        "tenant_id": tenant_id,
                        "source": event["source"],
                        "capture_event_id": capture_event_id
                    }
                )
                _tenant_upsert(tenant_id, main.qdrant, main.COLLECTION_NAME, [point])
                entities_created.append({"type": "memory", "id": new_entity_id})
                
                db.table("interactions").insert({
                    "id": new_entity_id,
                    "tenant_id": tenant_id,
                    "contact_id": resolved_contact_id,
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
                    vector=_to_vector(f"{task} (Due: {due_date})"),
                    payload={
                        "contact": contact_name,
                        "task": task,
                        "due_date": due_date,
                        "priority": priority,
                        "status": "open",
                        "created_at": datetime.utcnow().isoformat(),
                        "tenant_id": tenant_id,
                        "capture_event_id": capture_event_id
                    }
                )
                _tenant_upsert(tenant_id, main.qdrant, main.FOLLOWUP_COLLECTION, [point])
                entities_created.append({"type": "followup", "id": new_entity_id})
                
                db.table("followups").insert({
                    "id": new_entity_id,
                    "tenant_id": tenant_id,
                    "contact_id": resolved_contact_id,
                    "task": task,
                    "due_date": due_date,
                    "priority": priority,
                    "capture_event_id": capture_event_id
                }).execute()
                
            elif ptype == "create_deal":
                title = final_data.get("title", f"Deal with {contact_name}")
                value = final_data.get("value", 0)
                raw_stage = final_data.get("stage", "lead")
                valid_stages = ['lead', 'qualified', 'demo', 'proposal', 'negotiation', 'won', 'lost']
                stage_str = str(raw_stage).lower().replace("closed-", "").replace("closed_", "")
                stage = stage_str if stage_str in valid_stages else 'lead'
                
                point = main.PointStruct(
                    id=new_entity_id,
                    vector=_to_vector(f"Deal: {title} (${value}) in {stage}"),
                    payload={
                        "contact": contact_name,
                        "title": title,
                        "value": value,
                        "stage": stage,
                        "created_at": datetime.utcnow().isoformat(),
                        "tenant_id": tenant_id,
                        "capture_event_id": capture_event_id
                    }
                )
                _tenant_upsert(tenant_id, main.qdrant, main.DEAL_COLLECTION, [point])
                entities_created.append({"type": "deal", "id": new_entity_id})
                
                db.table("deals").insert({
                    "id": new_entity_id,
                    "tenant_id": tenant_id,
                    "contact_id": resolved_contact_id,
                    "title": title,
                    "value": value,
                    "stage": stage
                }).execute()

            elif ptype == "update_deal":
                deal_id = final_data.get("deal_id")
                if not deal_id and resolved_contact_id:
                    existing_deals = db.table("deals").select("id, title, value").eq("tenant_id", tenant_id).eq("contact_id", resolved_contact_id).is_("deleted_at", "null").order("created_at", desc=True).limit(1).execute()
                    if existing_deals.data:
                        deal_id = existing_deals.data[0]["id"]
                
                if not deal_id:
                    raise ValueError(f"Cannot update deal: no existing deal found for contact '{contact_name}' (ID: {resolved_contact_id}) and no deal_id provided.")
                
                valid_stages = ['lead', 'qualified', 'demo', 'proposal', 'negotiation', 'won', 'lost']
                update_fields = {}
                raw_stage = final_data.get("stage")
                if raw_stage:
                    stage_str = str(raw_stage).lower().replace("closed-", "").replace("closed_", "")
                    if stage_str in valid_stages:
                        update_fields["stage"] = stage_str
                if "value" in final_data:
                    update_fields["value"] = final_data["value"]
                if "title" in final_data:
                    update_fields["title"] = final_data["title"]
                if user_id:
                    update_fields["updated_by"] = user_id
                update_fields["updated_at"] = datetime.utcnow().isoformat()
                
                if not update_fields:
                    raise ValueError(f"Cannot update deal {deal_id}: no valid fields to update.")
                
                update_res = db.table("deals").update(update_fields).eq("id", deal_id).eq("tenant_id", tenant_id).execute()
                if not update_res.data and hasattr(update_res, "count") and update_res.count == 0:
                    raise ValueError(f"Deal {deal_id} not found in tenant {tenant_id}.")
                new_entity_id = deal_id
                
                # Also update Qdrant
                deal_title = final_data.get("title") or "Updated Deal"
                deal_value = final_data.get("value") or 0
                deal_stage = update_fields.get("stage", "lead")
                point = main.PointStruct(
                    id=deal_id,
                    vector=_to_vector(f"Deal: {deal_title} (${deal_value}) in {deal_stage}"),
                    payload={
                        "contact": contact_name,
                        "title": deal_title,
                        "value": deal_value,
                        "stage": deal_stage,
                        "updated_at": datetime.utcnow().isoformat(),
                        "tenant_id": tenant_id,
                        "capture_event_id": capture_event_id
                    }
                )
                _tenant_upsert(tenant_id, main.qdrant, main.DEAL_COLLECTION, [point])
                entities_created.append({"type": "deal_update", "id": new_entity_id})
                
            elif ptype in ["competitor_mention", "buying_signal", "risk_flag"]:
                text = final_data.get("competitor", final_data.get("signal", final_data.get("risk", str(final_data))))
                point = main.PointStruct(
                    id=new_entity_id,
                    vector=_to_vector(text),
                    payload={
                        "contact": contact_name,
                        "text": text,
                        "category": ptype,
                        "tags": [ptype],
                        "created_at": datetime.utcnow().isoformat(),
                        "tenant_id": tenant_id,
                        "source": event["source"],
                        "capture_event_id": capture_event_id
                    }
                )
                _tenant_upsert(tenant_id, main.qdrant, main.COLLECTION_NAME, [point])
                entities_created.append({"type": "memory", "id": new_entity_id})

            # AI Audit Log entry
            audit_prompt_version = (event.get("metadata") or {}).get("prompt_version") or get_configured_prompt_version()
            db.table("ai_audit_logs").insert({
                "tenant_id": tenant_id,
                "user_id": event.get("user_id"),
                "capture_event_id": capture_event_id,
                "prompt_version": audit_prompt_version,
                "model": "gemini-2.5-flash",
                "confidence": prop.get("confidence", 0.5),
                "evidence": prop.get("source_context", {}),
                "action": ptype,
                "user_approved": True,
                "execution_time_ms": 0 # Tracked globally at the end
            }).execute()
            
            db.table("capture_proposals").update({
                "status": status,
                "user_edited_data": decision.edited_data,
                "committed_entity_type": ptype,
                "committed_entity_id": new_entity_id,
                "decided_at": datetime.utcnow().isoformat()
            }).eq("id", prop["id"]).eq("tenant_id", tenant_id).execute()
            
            committed_count += 1
            
        except Exception as e:
            logger.error(f"Failed to commit proposal {prop['id']}: {e}")
            failed_count += 1
            db.table("capture_proposals").update({
                "status": "failed",
                "reasoning": str(e)
            }).eq("id", prop["id"]).eq("tenant_id", tenant_id).execute()
            
    commit_latency = int((time.time() - start_time) * 1000)
    
    # Event status accurately reflects partial failure or complete success
    final_event_status = "partially_committed" if (failed_count > 0 and committed_count > 0) else ("failed" if (failed_count > 0 and committed_count == 0) else "committed")
    
    db.table("capture_events").update({
        "status": final_event_status,
        "committed_at": datetime.utcnow().isoformat(),
        "metadata": {
            **(event.get("metadata") or {}),
            "commit_latency_ms": commit_latency,
            "committed_count": committed_count,
            "failed_count": failed_count,
            "rejected_count": rejected_count
        }
    }).eq("id", capture_event_id).eq("tenant_id", tenant_id).execute()
    
    # Dispatch CAPTURE_COMMITTED event via Event Bus instead of hardcoded side effects
    from backend.events.dispatcher import dispatcher
    from backend.events.event_types import DomainEvent
    from backend.events.base import EventPayload
    dispatcher.publish(EventPayload(
        event_type=DomainEvent.CAPTURE_COMMITTED,
        tenant_id=tenant_id,
        user_id=event.get("user_id", "system"),
        data={
            "capture_event_id": capture_event_id,
            "contact_name": contact_name,
            "contact_id": resolved_contact_id,
            "source": event.get("source"),
            "entities_created": entities_created
        }
    ))
    
    return CommitResponse(
        committed=committed_count,
        rejected=rejected_count,
        entities_created=entities_created
    )

@router.post("/{capture_event_id}/undo")
def undo_capture(
    capture_event_id: str,
    db: Client = Depends(get_db)
):
    user_res = db.table("users").select("tenant_id, id").execute()
    if not user_res.data:
        raise HTTPException(status_code=403, detail="User not found")
    tenant_id = user_res.data[0]["tenant_id"]
    user_id = user_res.data[0]["id"]
    
    event_res = db.table("capture_events").select("*").eq("id", capture_event_id).eq("tenant_id", tenant_id).execute()
    if not event_res.data:
        raise HTTPException(status_code=404, detail="Capture event not found")
        
    undo_event_id = str(uuid.uuid4())
    now = datetime.utcnow().isoformat()
    
    # Soft delete in Postgres
    db.table("deals").update({"deleted_at": now, "deleted_by": user_id, "undo_event_id": undo_event_id}).eq("tenant_id", tenant_id).eq("capture_event_id", capture_event_id).execute()
    db.table("followups").update({"deleted_at": now, "deleted_by": user_id, "undo_event_id": undo_event_id}).eq("tenant_id", tenant_id).eq("capture_event_id", capture_event_id).execute()
    db.table("interactions").update({"deleted_at": now, "deleted_by": user_id, "undo_event_id": undo_event_id}).eq("tenant_id", tenant_id).eq("capture_event_id", capture_event_id).execute()
    
    db.table("capture_events").update({"status": "undone", "metadata": {**(event_res.data[0].get("metadata") or {}), "undo_event_id": undo_event_id}}).eq("id", capture_event_id).execute()
    
    # Remove from Qdrant
    import main
    try:
        # Assuming Qdrant scroll and delete or delete by match
        # This deletes points with the specific capture_event_id payload
        filter_obj = main.models.Filter(
            must=[
                main.models.FieldCondition(
                    key="capture_event_id",
                    match=main.models.MatchValue(value=capture_event_id)
                )
            ]
        )
        main.qdrant.delete(collection_name=main.COLLECTION_NAME, points_selector=filter_obj)
        main.qdrant.delete(collection_name=main.FOLLOWUP_COLLECTION, points_selector=filter_obj)
        main.qdrant.delete(collection_name=main.DEAL_COLLECTION, points_selector=filter_obj)
    except Exception as e:
        logger.error(f"Failed to delete vectors from Qdrant: {e}")

    # Add to AI Audit Log
    db.table("ai_audit_logs").insert({
        "tenant_id": tenant_id,
        "user_id": user_id,
        "capture_event_id": capture_event_id,
        "model": "system",
        "action": "undo",
        "undo_id": undo_event_id,
        "user_approved": True
    }).execute()
        
    return {"status": "success", "undo_event_id": undo_event_id}

@router.post("/proposals/{proposal_id}/feedback")
def submit_feedback(
    proposal_id: str,
    payload: Dict[str, Any],
    db: Client = Depends(get_db)
):
    user_res = db.table("users").select("tenant_id, id").execute()
    if not user_res.data:
        raise HTTPException(status_code=403, detail="User not found")
        
    db.table("capture_feedback").insert({
        "tenant_id": user_res.data[0]["tenant_id"],
        "user_id": user_res.data[0]["id"],
        "capture_proposal_id": proposal_id,
        "correction": payload.get("correction", {}),
        "reason": payload.get("reason", "")
    }).execute()
    
    return {"status": "success"}
