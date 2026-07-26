import api from "./api";

export async function addMemory(payload: {
  contact: string;
  text: string;
  category: string;
  tags: string[];
  source?: string;
}) {
  const response = await api.post("/memory", payload);
  return response.data;
}

export async function addMeeting(payload: {
  contact: string;
  notes: string;
  summary?: string;
  risks?: string;
  requests?: string;
  objections?: string;
  next_actions?: string;
  source?: string;
}) {
  const response = await api.post("/meeting", payload);
  return response.data;
}

export async function addFollowup(payload: {
  contact: string;
  task: string;
  due_date: string;
  priority: string;
  source?: string;
}) {
  const response = await api.post("/followup", payload);
  return response.data;
}

export async function addDeal(payload: {
  contact: string;
  title: string;
  value: number;
  stage: string;
  source?: string;
}) {
  const response = await api.post("/deal", payload);
  return response.data;
}

export type CaptureInputType = 
    | "typed_note"
    | "meeting_transcript"
    | "email"
    | "chat_export"
    | "voice_transcript"
    | "pdf_document"
    | "screenshot"
    | "calendar_event"
    | "api_webhook";

export type CaptureSource = 
    | "webapp"
    | "browser_extension"
    | "meet_extension"
    | "email_forward"
    | "api"
    | "share_sheet"
    | "import";

export interface CaptureRequest {
    input_type: CaptureInputType;
    content: string;
    source?: CaptureSource;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    metadata?: Record<string, any>;
    hint_contact?: string;
}

export interface ResolvedContact {
    id: string | null;
    name: string;
    company: string | null;
    confidence: number;
    is_new: boolean;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    candidates: any[];
}

export type ProposalType = 
    | "create_memory"
    | "create_followup"
    | "create_deal"
    | "update_deal"
    | "create_contact"
    | "update_contact"
    | "merge_contact"
    | "log_interaction"
    | "competitor_mention"
    | "buying_signal"
    | "risk_flag";

export interface SourceContext {
    subject?: string;
    quoted_text?: string;
    timestamp?: string;
}

export interface CaptureProposal {
    id: string;
    type: ProposalType;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    data: Record<string, any>;
    confidence: number;
    reasoning?: string;
    human_summary?: string;
    confidence_reasons?: string[];
    source_context?: SourceContext;
}

export interface CaptureResponse {
    capture_event_id: string;
    resolved_contact: ResolvedContact;
    proposals: CaptureProposal[];
    processing_time_ms: number;
}

export type ProposalAction = "accept" | "reject" | "edit";

export interface CommitDecision {
    proposal_id: string;
    action: ProposalAction;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    edited_data?: Record<string, any>;
}

export interface CommitRequest {
    decisions: CommitDecision[];
}

export interface CommitResponse {
    committed: number;
    rejected: number;
    entities_created: Array<{ type: string; id: string }>;
}

export async function submitCapture(req: CaptureRequest): Promise<CaptureResponse> {
    const response = await api.post("/api/v2/capture", req);
    return response.data;
}

export async function commitProposals(captureEventId: string, req: CommitRequest): Promise<CommitResponse> {
    const response = await api.post(`/api/v2/capture/${captureEventId}/commit`, req);
    return response.data;
}

export async function undoCapture(captureEventId: string): Promise<{status: string, undo_event_id: string}> {
    const response = await api.post(`/api/v2/capture/${captureEventId}/undo`);
    return response.data;
}

export async function submitFeedback(proposalId: string, correction: any, reason: string): Promise<{status: string}> {
    const response = await api.post(`/api/v2/capture/proposals/${proposalId}/feedback`, { correction, reason });
    return response.data;
}
