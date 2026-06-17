export type Deal     = { id: string; contact: string; title: string; value: number; stage: string };
export type Followup = { id: string; contact: string; task: string; due_date: string; priority: string; status: string };

export const AT_RISK_STAGES = ["proposal", "negotiation"];
export const PRIORITY_RANK: Record<string, number> = { high: 0, medium: 1, low: 2 };

export const STAGE_LABEL: Record<string, string> = {
  lead: "Lead", qualified: "Qualified", demo: "Demo",
  proposal: "Proposal", negotiation: "Negotiation", won: "Won", lost: "Lost",
};

export function greeting(name?: string): string {
  const h = new Date().getHours();
  let base = "Good evening";
  if (h < 5 || h >= 22) base = "Good night";
  else if (h < 12) base = "Good morning";
  else if (h < 17) base = "Good afternoon";

  if (name) {
    const firstName = name.split(" ")[0];
    const capitalizedName = firstName.charAt(0).toUpperCase() + firstName.slice(1);
    return `${base}, ${capitalizedName}`;
  }
  return base;
}

export function todayLabel(): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long", month: "long", day: "numeric",
  }).format(new Date());
}

export function daysUntil(d: string): number {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const [y, m, day] = d.split("-").map(Number);
  const target = new Date(y, m - 1, day);
  return Math.ceil((target.getTime() - today.getTime()) / 86400000);
}

export function parseScore(raw: string): number | null {
  const m = /relationship\s*score[^0-9]*(\d{1,3})/i.exec(raw);
  return m ? Math.min(100, parseInt(m[1], 10)) : null;
}

export function scoreColor(s: number): string {
  return s >= 70 ? "var(--c-green)" : s >= 40 ? "var(--c-amber)" : "var(--c-red)";
}

export function insightSection(text: string, n: number): string {
  const sr = new RegExp(`(?:^|\\n)\\**${n}[.)].*`, "i");
  const er = n < 4 ? new RegExp(`(?:^|\\n)\\**${n + 1}[.)].*`, "i") : null;
  const sm = sr.exec(text);
  if (!sm) return text.slice(0, 300).replace(/\*\*/g, "");
  const from = sm.index + sm[0].length;
  if (er) {
    const em = er.exec(text.slice(sm.index + 1));
    if (em) return text.slice(from, from + em.index).replace(/\*\*/g, "").trim();
  }
  return text.slice(from).replace(/\*\*/g, "").trim();
}

export function derivePriorities(
  followups: Followup[],
  deals: Deal[]
): Array<{ contact: string; reason: string; action: string; urgency: "critical" | "high" | "normal" }> {
  const items: Array<{ contact: string; reason: string; action: string; urgency: "critical" | "high" | "normal"; rank: number }> = [];

  for (const f of followups) {
    if (f.status !== "open") continue;
    const days = daysUntil(f.due_date);
    if (days < 0 && f.priority === "high") {
      items.push({ contact: f.contact, reason: `High-priority follow-up ${Math.abs(days)}d overdue`, action: f.task, urgency: "critical", rank: 0 });
    } else if (days < 0) {
      items.push({ contact: f.contact, reason: `Follow-up ${Math.abs(days)}d overdue`, action: f.task, urgency: "high", rank: 1 });
    } else if (days === 0 && f.priority === "high") {
      items.push({ contact: f.contact, reason: "High-priority task due today", action: f.task, urgency: "high", rank: 2 });
    }
  }

  for (const d of deals) {
    if (!AT_RISK_STAGES.includes(d.stage)) continue;
    const contactFollowups = followups.filter(f => f.contact === d.contact && f.status === "open");
    if (contactFollowups.length === 0) {
      items.push({ contact: d.contact, reason: `Deal in ${STAGE_LABEL[d.stage]} with no open follow-up`, action: `Schedule next step for "${d.title}"`, urgency: "high", rank: 3 });
    }
  }

  for (const f of followups) {
    if (f.status !== "open") continue;
    const days = daysUntil(f.due_date);
    if (days === 0 && f.priority !== "high") {
      items.push({ contact: f.contact, reason: "Follow-up due today", action: f.task, urgency: "normal", rank: 4 });
    }
  }

  const seen = new Set<string>();
  const deduped = items
    .sort((a, b) => a.rank - b.rank)
    .filter(i => { if (seen.has(i.contact)) return false; seen.add(i.contact); return true; });

  return deduped.slice(0, 3);
}
