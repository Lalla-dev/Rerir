from pydantic import BaseModel, EmailStr, Field
from typing import Optional
from datetime import datetime

class ContactBase(BaseModel):
    canonical_name: str
    email: Optional[str] = None
    phone: Optional[str] = None
    job_title: Optional[str] = None
    linkedin_url: Optional[str] = None
    timezone: Optional[str] = None
    location: Optional[str] = None

class ContactCreate(ContactBase):
    pass

class ContactUpdate(ContactBase):
    canonical_name: Optional[str] = None

class ContactResponse(ContactBase):
    id: str
    tenant_id: str
    company_id: Optional[str] = None
    owner_id: Optional[str] = None
    created_by: Optional[str] = None
    last_interaction_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime

from typing import Any, List, Dict
from enum import Enum

class CaptureInputType(str, Enum):
    typed_note = "typed_note"
    meeting_transcript = "meeting_transcript"
    email = "email"
    chat_export = "chat_export"
    voice_transcript = "voice_transcript"
    pdf_document = "pdf_document"
    screenshot = "screenshot"
    calendar_event = "calendar_event"
    api_webhook = "api_webhook"

class CaptureSource(str, Enum):
    webapp = "webapp"
    browser_extension = "browser_extension"
    meet_extension = "meet_extension"
    email_forward = "email_forward"
    api = "api"
    share_sheet = "share_sheet"
    import_ = "import"

class CaptureRequest(BaseModel):
    input_type: CaptureInputType
    content: str
    source: CaptureSource = CaptureSource.webapp
    metadata: Dict[str, Any] = Field(default_factory=dict)
    hint_contact: Optional[str] = None

class ResolvedContact(BaseModel):
    id: Optional[str] = None
    name: str
    company: Optional[str] = None
    confidence: float
    is_new: bool
    candidates: List[Dict[str, Any]] = Field(default_factory=list)

class ProposalType(str, Enum):
    create_memory = "create_memory"
    create_followup = "create_followup"
    create_deal = "create_deal"
    update_deal = "update_deal"
    create_contact = "create_contact"
    update_contact = "update_contact"
    merge_contact = "merge_contact"
    log_interaction = "log_interaction"
    competitor_mention = "competitor_mention"
    buying_signal = "buying_signal"
    risk_flag = "risk_flag"

class CaptureProposal(BaseModel):
    id: str
    type: ProposalType
    data: Dict[str, Any]
    confidence: float
    reasoning: Optional[str] = None
    human_summary: Optional[str] = None
    confidence_reasons: List[str] = Field(default_factory=list)
    source_context: Dict[str, Any] = Field(default_factory=dict)

class CaptureResponse(BaseModel):
    capture_event_id: str
    resolved_contact: ResolvedContact
    proposals: List[CaptureProposal]
    processing_time_ms: int

class ProposalAction(str, Enum):
    accept = "accept"
    reject = "reject"
    edit = "edit"

class CommitDecision(BaseModel):
    proposal_id: str
    action: ProposalAction
    edited_data: Optional[Dict[str, Any]] = None

class CommitRequest(BaseModel):
    decisions: List[CommitDecision]

class CommitResponse(BaseModel):
    committed: int
    rejected: int
    entities_created: List[Dict[str, str]]
