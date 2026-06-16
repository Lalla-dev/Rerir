// Central TypeScript type definitions for the frontend

export interface Contact {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  company?: string;
}

export type DealStage =
  | "lead"
  | "qualified"
  | "demo"
  | "proposal"
  | "negotiation"
  | "won"
  | "lost";

export interface Deal {
  id: string;
  title: string;
  value: number;
  stage: DealStage;
  company?: string;
  contact?: string;
}

export interface Followup {
  id: string;
  task: string;
  due_date: string; // ISO string
  priority: string;
  status: "open" | "done";
  company?: string;
  contact?: string;
}

export interface Meeting {
  id: string;
  date: string; // ISO
  summary?: string;
  risks?: string;
  requests?: string;
  objections?: string;
  next_actions?: string;
  notes?: string;
}

export interface TimelineEvent {
  id: string;
  type: string; // e.g., "meeting", "note", "followup"
  content: string;
  created_at: string | null; // ISO, nullable for undated events
  tags?: string[];
  category?: string;
  summary?: string;
}

export interface EmailDraft {
  contact: string;
  subject: string;
  email: string;
  next_action: string;
}

export interface InsightCard {
  id: string;
  title: string;
  content: string;
}

export interface RelationshipScore {
  contactId: string;
  score: number; // 0‑100
}

export interface RelationshipContextData {
  score: number;
  health: "At Risk" | "Stable" | "Growing" | "Champion";
  known_risks: string;
  known_opportunities: string;
  champion: string;
  decision_maker: string;
  political_notes: string;
  strategic_notes: string;
  next_steps: string;
}

/** Shape of the workspace data returned by GET /contact/:name/workspace */
export interface WorkspaceData {
  contact: string;
  counts: {
    memories: number;
    meetings: number;
    followups: number;
    deals: number;
  };
  workspace_summary: string | null;
  created_at?: string;
  first_interaction?: string;
  deals: Deal[];
  followups: Followup[];
  lead_intelligence?: Record<string, unknown>;
}

export type APIResponse<T> = {
  data: T;
  error?: string;
};
