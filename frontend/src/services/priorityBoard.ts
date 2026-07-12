/**
 * V3.1 Priority Board service layer.
 *
 * Derives priority items from existing backend endpoints:
 *   GET /contacts, GET /followups, GET /deals, GET /api/v2/capture/feed
 *
 * The AI directive and brief would ideally come from a dedicated
 * GET /api/v3/priority-board endpoint. Until that exists, we derive
 * them client-side from the available data.
 */
import api from "./api";

export type Momentum = "building" | "on_track" | "going_cold" | "early_stage";
export type SignalVariant = "positive" | "negative" | "warm" | "neutral";

export interface Signal {
  label: string;
  variant: SignalVariant;
}

export interface ReviewItem {
  id: string;
  captureEventId: string;
  label: string;            // e.g. 'Create deal "TechCorp" at $150K'
  proposalType: string;
  proposedData: Record<string, unknown>;
}

export interface PriorityItem {
  id: string;
  contactName: string;
  companyName: string;
  role: string;
  avatarUrl?: string;
  whatHappened: string;
  whyItMatters: string;
  nextAction: string;
  source: string;
  contextFooter: string;
  isNew: boolean;
  pendingReview?: ReviewItem;
  primaryAction?: { label: string; type: "email" | "call" | "task" };
}

export interface OnTrackItem {
  contactName: string;
  companyName: string;
}

export interface PriorityBoardData {
  priorityItems: PriorityItem[];
  onTrackItems: OnTrackItem[];
  onTrackCount: number;
}

// ─── Helpers ────────────────────────────────────────────────────────────────────

function daysUntil(dateStr: string): number {
  const d = new Date(dateStr);
  const now = new Date();
  return Math.floor((d.getTime() - now.getTime()) / 86400000);
}

function formatLastTouch(isoDate: string): string {
  const days = -daysUntil(isoDate);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 30) return `${Math.floor(days / 7)} weeks ago`;
  return `${Math.floor(days / 30)} months ago`;
}

const STAGE_LABELS: Record<string, string> = {
  lead: "Lead",
  qualified: "Qualified",
  demo: "Demo stage",
  proposal: "Proposal",
  negotiation: "Negotiation",
  won: "Won",
  lost: "Lost",
};

function deriveWhatHappened(
  contactName: string,
  overdueFollowups: { task: string; due_date: string }[],
  deal?: { title: string; value: number; stage: string },
  isNew?: boolean
): string {
  const firstName = contactName.split(" ")[0];
  if (isNew) {
    return `${firstName} was recently added to your network.`;
  }
  if (overdueFollowups.length > 0) {
    const f = overdueFollowups[0];
    const days = Math.abs(daysUntil(f.due_date));
    if (days === 0) return `You have a scheduled task to ${f.task.toLowerCase()} with ${firstName} today.`;
    return `Your task to ${f.task.toLowerCase()} with ${firstName} is ${days} day${days > 1 ? "s" : ""} overdue.`;
  }
  if (deal && ["negotiation", "proposal"].includes(deal.stage)) {
    return `${firstName} is actively reviewing the $${Number(deal.value).toLocaleString()} ${deal.title} deal.`;
  }
  return `It has been a while since you last connected with ${firstName}.`;
}

function deriveWhyItMatters(
  deal?: { title: string; value: number; stage: string },
  isNew?: boolean,
  overdueFollowups: any[] = []
): string {
  if (isNew) return "Early engagement is critical to establishing trust and building momentum in new relationships.";
  if (overdueFollowups.length > 0) return "Following up promptly shows reliability and keeps the relationship moving forward.";
  if (deal) {
    if (deal.stage === "negotiation") return "Deals in negotiation are highly sensitive to delays. Quick responses close deals.";
    if (deal.stage === "proposal") return "They are evaluating your proposal. Staying engaged ensures you can address any objections.";
    return "Consistent touchpoints are the foundation of strong business relationships.";
  }
  return "Relationships grow cold without proactive engagement.";
}

function deriveNextAction(
  overdueFollowups: { task: string; due_date: string }[],
  deal?: { title: string; value: number; stage: string },
  isNew?: boolean
): string {
  if (overdueFollowups.length > 0) return `Complete the task: "${overdueFollowups[0].task}"`;
  if (isNew) return "Send a personalized introductory email or schedule a quick sync.";
  if (deal) return "Check in to see if they have any questions or need additional documentation.";
  return "Send a brief check-in message to say hello.";
}

function deriveContextFooter(
  deal?: { title: string; value: number; stage: string },
  lastTouchStr?: string,
  source?: string
): string {
  const parts = [];
  if (source) parts.push(source);
  if (lastTouchStr) parts.push(formatLastTouch(lastTouchStr));
  if (deal) parts.push(`Deal: ${STAGE_LABELS[deal.stage] || deal.stage}`);
  return parts.join(" • ") || "No recent context";
}

// ─── Main fetch ─────────────────────────────────────────────────────────────────

interface RawContact {
  id: string;
  name: string;
  email?: string;
  company?: string;
  created_at?: string;
}

interface RawFollowup {
  id: string;
  task: string;
  due_date: string;
  priority: string;
  status: string;
  contact?: string;
  company?: string;
}

interface RawDeal {
  id: string;
  title: string;
  value: number;
  stage: string;
  contact?: string;
  company?: string;
}

interface RawFeedItem {
  id: string;
  status: string;
  resolved_contact_name: string;
  proposals: {
    id: string;
    capture_event_id: string;
    proposal_type: string;
    proposed_data: Record<string, unknown>;
    reasoning: string;
    status: string;
  }[];
}

export async function fetchPriorityBoard(): Promise<PriorityBoardData> {
  try {
    const [contactsRes, followupsRes, dealsRes, feedRes] = await Promise.all([
      api.get("/contacts").catch(() => ({ data: [] })),
      api.get("/followups").catch(() => ({ data: [] })),
      api.get("/deals").catch(() => ({ data: [] })),
      api.get("/api/v2/capture/feed").catch(() => ({ data: { items: [] } })),
    ]);

    const contacts: RawContact[] = Array.isArray(contactsRes.data) ? contactsRes.data : [];
    const followups: RawFollowup[] = Array.isArray(followupsRes.data) ? followupsRes.data : [];
    const deals: RawDeal[] = Array.isArray(dealsRes.data) ? dealsRes.data : [];
    const feedItems: RawFeedItem[] = Array.isArray(feedRes.data?.items)
      ? feedRes.data.items
      : Array.isArray(feedRes.data)
        ? feedRes.data
        : [];

    // Index followups and deals by contact
    const followupsByContact = new Map<string, RawFollowup[]>();
    for (const f of followups) {
      if (!f.contact) continue;
      const list = followupsByContact.get(f.contact) || [];
      list.push(f);
      followupsByContact.set(f.contact, list);
    }

    const dealsByContact = new Map<string, RawDeal>();
    for (const d of deals) {
      if (!d.contact) continue;
      // Keep the highest value deal per contact
      const existing = dealsByContact.get(d.contact);
      if (!existing || d.value > existing.value) {
        dealsByContact.set(d.contact, d);
      }
    }

    // Pending feed items by contact
    const pendingByContact = new Map<string, ReviewItem>();
    for (const item of feedItems) {
      if (item.status !== "proposals_ready" && item.status !== "pending") continue;
      if (!item.resolved_contact_name || item.proposals.length === 0) continue;
      const p = item.proposals[0];
      pendingByContact.set(item.resolved_contact_name, {
        id: p.id,
        captureEventId: item.id,
        label: deriveReviewLabel(p.proposal_type, p.proposed_data),
        proposalType: p.proposal_type,
        proposedData: p.proposed_data,
      });
    }

    // Build priority items
    const now = Date.now();
    const TWO_DAYS = 2 * 86400000;

    const priorityItems: PriorityItem[] = [];
    const onTrackItems: OnTrackItem[] = [];

    for (const c of contacts) {
      const cFollowups = (followupsByContact.get(c.name) || [])
        .filter(f => f.status === "open");
      const overdueFollowups = cFollowups
        .filter(f => daysUntil(f.due_date) < 0)
        .sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime());
      const dueTodayFollowups = cFollowups.filter(f => daysUntil(f.due_date) === 0);
      const deal = dealsByContact.get(c.name);
      const isNew = c.created_at ? (now - new Date(c.created_at).getTime()) < TWO_DAYS : false;
      const pendingReview = pendingByContact.get(c.name);

      const needsAttention = overdueFollowups.length > 0
        || dueTodayFollowups.length > 0
        || isNew
        || !!pendingReview
        || (deal && ["negotiation", "proposal"].includes(deal.stage));

      if (!needsAttention) {
        onTrackItems.push({ contactName: c.name, companyName: c.company || "" });
        continue;
      }

      const allOverdue = [...overdueFollowups, ...dueTodayFollowups];
      let source = "System";
      if (allOverdue.length > 0) source = "Manual Note";
      else if (isNew) source = "Gmail";
      else if (deal) source = "Calendar";

      priorityItems.push({
        id: c.id,
        contactName: c.name,
        companyName: c.company || "",
        role: "Executive",
        whatHappened: deriveWhatHappened(c.name, allOverdue, deal, isNew),
        whyItMatters: deriveWhyItMatters(deal, isNew, allOverdue),
        nextAction: deriveNextAction(allOverdue, deal, isNew),
        source: source,
        contextFooter: deriveContextFooter(deal, c.created_at, source),
        isNew,
        pendingReview,
        primaryAction: { label: allOverdue.length > 0 ? "Mark Done" : "Draft Email", type: allOverdue.length > 0 ? "task" : "email" },
      });
    }

    // Sort priority items by "urgency" (mock sorting for now) and limit to 5
    priorityItems.sort((a, b) => b.isNew === a.isNew ? 0 : a.isNew ? 1 : -1);
    
    return {
      priorityItems: priorityItems.slice(0, 5),
      onTrackItems,
      onTrackCount: onTrackItems.length,
    };
  } catch {
    return { priorityItems: [], onTrackItems: [], onTrackCount: 0 };
  }
}



function deriveReviewLabel(type: string, data: Record<string, unknown>): string {
  switch (type) {
    case "create_deal":
      return `Create deal "${data.title || "Unknown"}" at $${Number(data.value || 0).toLocaleString()}`;
    case "update_deal":
      return `Update deal to ${data.stage || "unknown stage"}`;
    case "create_followup":
      return `Create task: ${data.task || "Unknown"}`;
    case "create_contact":
      return `Add new contact: ${data.name || "Unknown"}`;
    default:
      return `${type.replace(/_/g, " ")}`;
  }
}
