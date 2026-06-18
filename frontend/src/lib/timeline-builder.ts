import { toMs, fmtShortDate, fmtMonthYear } from "./dates";

export type RawEvent = {
  id?: string;
  type: string;
  content: string;
  created_at: string | null;
  tags?: string[];
  category?: string;
  summary?: string;
  risks?: string;
  requests?: string;
  objections?: string;
  next_actions?: string;
  source?: string;
};

export type Followup = {
  id?: string;
  task: string;
  due_date: string;
  priority: string;
  status: string;
  source?: string;
};

export type Deal = {
  id?: string;
  title: string;
  value: number;
  stage: string;
  source?: string;
};

export type TimelineItem = {
  id?:           string;
  kind:          "memory" | "meeting" | "followup" | "deal";
  content:       string;
  date:          string | null;
  absoluteDate?: string;
  meta?:         string;
  metaClass?:    string;
  done?:         boolean;
  overdue?:      boolean;
  tags?:         string[];
  category?:     string;
  summary?:      string;
  risks?:        string;
  requests?:     string;
  objections?:   string;
  next_actions?: string;
  source?:       string;
};

export const STAGE_BADGE: Record<string, string> = {
  lead: "badge-neutral", qualified: "badge-blue", demo: "badge-blue",
  proposal: "badge-amber", negotiation: "badge-amber", won: "badge-green", lost: "badge-red",
};

export const STAGE_LABEL: Record<string, string> = {
  lead: "Lead", qualified: "Qualified", demo: "Demo",
  proposal: "Proposal", negotiation: "Negotiation", won: "Won", lost: "Lost",
};

export const DEFAULT_GAP_DAYS = 21;

export function daysBetween(laterIso: string | null, earlierIso: string | null): number {
  if (!laterIso || !earlierIso) return 0;
  return Math.round((toMs(laterIso) - toMs(earlierIso)) / 86400000);
}

export function buildTimeline(
  events:      RawEvent[],
  followups:   Followup[],
  includeDeals: boolean,
  deals:       Deal[]
): TimelineItem[] {
  const items: TimelineItem[] = [];

  for (const e of events) {
    items.push({
      id:           e.id,
      kind:         e.type === "memory" ? "memory" : "meeting",
      content:      e.content,
      date:         e.created_at ?? null,
      absoluteDate: fmtShortDate(e.created_at),
      tags:         e.tags,
      category:     e.category,
      summary:      e.summary,
      risks:        e.risks,
      requests:     e.requests,
      objections:   e.objections,
      next_actions: e.next_actions,
      source:       e.source,
    });
  }

  for (const f of followups) {
    if (f.status !== "done") continue;
    items.push({
      id:           f.id,
      kind:         "followup",
      content:      f.task,
      date:         f.due_date,
      absoluteDate: fmtShortDate(f.due_date),
      meta:         "Done",
      metaClass:    "badge-neutral",
      done:         true,
      source:       f.source,
    });
  }

  if (includeDeals) {
    for (const d of deals) {
      items.push({
        id:        d.id,
        kind:      "deal",
        content:   `${d.title} — $${Number(d.value).toLocaleString()}`,
        date:      null,
        meta:      STAGE_LABEL[d.stage] ?? d.stage,
        metaClass: STAGE_BADGE[d.stage] ?? "badge-neutral",
        source:    d.source,
      });
    }
  }

  items.sort((a, b) => {
    if (!a.date && !b.date) return 0;
    if (!a.date) return 1;
    if (!b.date) return -1;
    return toMs(b.date) - toMs(a.date);
  });

  return items;
}

export type Group = { heading: string; items: TimelineItem[] };

export function groupByMonth(items: TimelineItem[]): Group[] {
  const groups: Group[] = [];
  let current: Group | null = null;

  for (const item of items) {
    const heading = fmtMonthYear(item.date);
    if (!current || current.heading !== heading) {
      current = { heading, items: [] };
      groups.push(current);
    }
    current.items.push(item);
  }
  return groups;
}
