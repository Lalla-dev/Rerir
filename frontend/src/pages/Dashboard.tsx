/**
 * Dashboard — Morning Briefing / Command Center
 *
 * "Tell me what I should do today" — not "show me my CRM data."
 *
 * Data sources (all existing endpoints, no new backend needed):
 *   GET /contacts              → contact names
 *   GET /deals                 → all deals with stage + value
 *   GET /followups             → all followups with status + due_date
 *   GET /pipeline-insights     → AI pipeline narrative
 *   GET /contact/:n/relationship-score (top-5 contacts, parallel)
 */

import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  getContacts, getDeals, getFollowups,
  getPipelineInsights, getRelationshipScore,
} from "../services/dashboard";
import { ContactTrigger } from "../context/DrawerContext";

// ─── Types ────────────────────────────────────────────────────────────────────

type Deal     = { id: string; contact: string; title: string; value: number; stage: string };
type Followup = { id: string; contact: string; task: string; due_date: string; priority: string; status: string };

// ─── Constants ────────────────────────────────────────────────────────────────

const AT_RISK_STAGES = ["proposal", "negotiation"];
const PRIORITY_RANK: Record<string, number> = { high: 0, medium: 1, low: 2 };

const STAGE_LABEL: Record<string, string> = {
  lead: "Lead", qualified: "Qualified", demo: "Demo",
  proposal: "Proposal", negotiation: "Negotiation", won: "Won", lost: "Lost",
};

// ─── Pure helpers ─────────────────────────────────────────────────────────────

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function todayLabel(): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long", month: "long", day: "numeric",
  }).format(new Date());
}

function daysUntil(d: string): number {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const [y, m, day] = d.split("-").map(Number);
  const target = new Date(y, m - 1, day);
  return Math.ceil((target.getTime() - today.getTime()) / 86400000);
}

function parseScore(raw: string): number | null {
  const m = /relationship\s*score[^0-9]*(\d{1,3})/i.exec(raw);
  return m ? Math.min(100, parseInt(m[1], 10)) : null;
}

function scoreColor(s: number): string {
  return s >= 70 ? "var(--c-green)" : s >= 40 ? "var(--c-amber)" : "var(--c-red)";
}

/** Extract a specific numbered section from Gemini pipeline-insights text */
function insightSection(text: string, n: number): string {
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

/**
 * Derive "Today's Priorities" from raw followup + deal data.
 * Returns up to 3 actionable items, each with a contact, reason, and action.
 */
function derivePriorities(
  followups: Followup[],
  deals: Deal[]
): Array<{ contact: string; reason: string; action: string; urgency: "critical" | "high" | "normal" }> {
  const items: Array<{ contact: string; reason: string; action: string; urgency: "critical" | "high" | "normal"; rank: number }> = [];

  // Overdue high-priority follow-ups
  for (const f of followups) {
    if (f.status !== "open") continue;
    const days = daysUntil(f.due_date);
    if (days < 0 && f.priority === "high") {
      items.push({
        contact: f.contact,
        reason: `High-priority follow-up ${Math.abs(days)}d overdue`,
        action: f.task,
        urgency: "critical",
        rank: 0,
      });
    } else if (days < 0) {
      items.push({
        contact: f.contact,
        reason: `Follow-up ${Math.abs(days)}d overdue`,
        action: f.task,
        urgency: "high",
        rank: 1,
      });
    } else if (days === 0 && f.priority === "high") {
      items.push({
        contact: f.contact,
        reason: "High-priority task due today",
        action: f.task,
        urgency: "high",
        rank: 2,
      });
    }
  }

  // At-risk deals in late stages
  for (const d of deals) {
    if (!AT_RISK_STAGES.includes(d.stage)) continue;
    const contactFollowups = followups.filter(f => f.contact === d.contact && f.status === "open");
    if (contactFollowups.length === 0) {
      items.push({
        contact: d.contact,
        reason: `Deal in ${STAGE_LABEL[d.stage]} with no open follow-up`,
        action: `Schedule next step for "${d.title}"`,
        urgency: "high",
        rank: 3,
      });
    }
  }

  // Due today (any priority)
  for (const f of followups) {
    if (f.status !== "open") continue;
    const days = daysUntil(f.due_date);
    if (days === 0 && f.priority !== "high") {
      items.push({
        contact: f.contact,
        reason: "Follow-up due today",
        action: f.task,
        urgency: "normal",
        rank: 4,
      });
    }
  }

  // Deduplicate by contact (keep highest-urgency per contact)
  const seen = new Set<string>();
  const deduped = items
    .sort((a, b) => a.rank - b.rank)
    .filter(i => { if (seen.has(i.contact)) return false; seen.add(i.contact); return true; });

  return deduped.slice(0, 3);
}

// ─── Primitive UI ─────────────────────────────────────────────────────────────

function Skel({ w = "100%", h = 12 }: { w?: string; h?: number }) {
  return <div className="skel" style={{ width: w, height: h }} aria-hidden />;
}

function SectionHeader({ label, count, to }: { label: string; count?: number; to?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
      <span style={{
        fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase",
        letterSpacing: "0.07em", color: "var(--c-ink-3)",
      }}>
        {label}
      </span>
      {count !== undefined && (
        <span style={{
          fontSize: "0.65rem", fontWeight: 600,
          background: "var(--c-muted)", color: "var(--c-ink-2)",
          borderRadius: 999, padding: "1px 7px",
        }}>
          {count}
        </span>
      )}
      {to && (
        <Link to={to} style={{
          marginLeft: "auto", fontSize: "0.72rem", color: "var(--c-ink-3)",
          textDecoration: "none", transition: "color 0.1s",
        }}
          onMouseEnter={e => (e.currentTarget.style.color = "var(--c-ink)")}
          onMouseLeave={e => (e.currentTarget.style.color = "var(--c-ink-3)")}
        >
          View all →
        </Link>
      )}
    </div>
  );
}

function UrgencyDot({ urgency }: { urgency: "critical" | "high" | "normal" }) {
  const color = urgency === "critical" ? "var(--c-red)" : urgency === "high" ? "var(--c-amber)" : "var(--c-ink-3)";
  return (
    <div style={{
      width: 7, height: 7, borderRadius: "50%",
      background: color, flexShrink: 0, marginTop: 6,
    }} />
  );
}

// ─── Section: Briefing Header ─────────────────────────────────────────────────

function BriefingHeader({
  deals, followups, insightsLoading,
}: {
  deals: Deal[]; followups: Followup[]; insightsLoading: boolean;
}) {
  const overdue    = followups.filter(f => f.status === "open" && daysUntil(f.due_date) < 0);
  const atRisk     = deals.filter(d => AT_RISK_STAGES.includes(d.stage));
  const priorities = derivePriorities(followups, deals);
  const critical   = priorities.filter(p => p.urgency === "critical").length;

  const parts: string[] = [];
  if (critical > 0)       parts.push(`${critical} critical action${critical > 1 ? "s" : ""}`);
  if (overdue.length > 0) parts.push(`${overdue.length} overdue follow-up${overdue.length > 1 ? "s" : ""}`);
  if (atRisk.length > 0)  parts.push(`${atRisk.length} at-risk deal${atRisk.length > 1 ? "s" : ""}`);

  const summary = parts.length === 0
    ? "Everything looks on track."
    : parts.join(", ") + ".";

  return (
    <div style={{ marginBottom: 32 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginBottom: 4 }}>
        <h1 style={{
          fontSize: "1.55rem", fontWeight: 800, letterSpacing: "-0.035em",
          color: "var(--c-ink)", margin: 0, lineHeight: 1.2,
        }}>
          {greeting()}.
        </h1>
        <span style={{ fontSize: "0.8rem", color: "var(--c-ink-3)", fontWeight: 400 }}>
          {todayLabel()}
        </span>
      </div>
      {insightsLoading ? (
        <Skel w="55%" h={13} />
      ) : (
        <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--c-ink-2)", lineHeight: 1.5, fontWeight: 400 }}>
          {summary}
        </p>
      )}
    </div>
  );
}

// ─── Section: Today's Priorities ─────────────────────────────────────────────

function TodaysPriorities({
  followups, deals, loading,
}: {
  followups: Followup[]; deals: Deal[]; loading: boolean;
}) {
  const navigate = useNavigate();
  const priorities = derivePriorities(followups, deals);

  return (
    <div className="card">
      <SectionHeader label="Today's Priorities" count={priorities.length} to="/followups" />

      {loading && (
        <div style={{ display: "grid", gap: 10 }}>
          {[1, 2, 3].map(i => (
            <div key={i} style={{ display: "flex", gap: 10 }}>
              <Skel w="7px" h={7} />
              <div style={{ flex: 1, display: "grid", gap: 6 }}>
                <Skel w="60%" h={11} />
                <Skel w="80%" h={10} />
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && priorities.length === 0 && (
        <div className="empty" style={{ padding: "30px 20px" }}>
          <div className="empty-icon" style={{ fontSize: "1.8rem", color: "var(--c-green)" }}>✓</div>
          <div className="empty-title">You're all caught up!</div>
          <p className="empty-desc">No critical actions today. Take a breather or add new tasks.</p>
        </div>
      )}

      {!loading && priorities.length > 0 && (
        <div style={{ display: "grid", gap: 2 }}>
          {priorities.map((p, i) => (
            <div key={i} style={{
              display: "flex", gap: 12, alignItems: "flex-start",
              padding: "10px 0",
              borderBottom: i < priorities.length - 1 ? "1px solid var(--c-border)" : "none",
            }}>
              <UrgencyDot urgency={p.urgency} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 3 }}>
                  <ContactTrigger name={p.contact} style={{
                    fontSize: "0.83rem", fontWeight: 600, color: "var(--c-ink)",
                  }}>
                    {p.contact}
                  </ContactTrigger>
                  <span style={{
                    fontSize: "0.68rem", color: "var(--c-ink-3)",
                    background: "var(--c-subtle)", borderRadius: 4,
                    padding: "1px 6px", flexShrink: 0,
                  }}>
                    {p.reason}
                  </span>
                </div>
                <p style={{
                  margin: 0, fontSize: "0.8rem", color: "var(--c-ink-2)",
                  lineHeight: 1.5, overflow: "hidden", textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}>
                  → {p.action}
                </p>
              </div>
              <button
                className="btn btn-ghost btn-xs"
                style={{ flexShrink: 0, color: "var(--c-ink-3)" }}
                onClick={() => navigate(`/workspace/${encodeURIComponent(p.contact)}`)}
              >
                Open
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Section: At-Risk Deals ───────────────────────────────────────────────────

function AtRiskDeals({ deals, followups, loading, error, onRetry }: {
  deals: Deal[]; followups: Followup[]; loading: boolean;
  error: string | null; onRetry: () => void;
}) {
  const navigate = useNavigate();

  const atRisk = deals
    .filter(d => AT_RISK_STAGES.includes(d.stage))
    .sort((a, b) => Number(b.value) - Number(a.value))
    .slice(0, 5);

  // Annotate each deal with its open followup count for context
  const annotated = atRisk.map(d => ({
    ...d,
    openFollowups: followups.filter(f => f.contact === d.contact && f.status === "open").length,
    suggestedAction: d.stage === "negotiation"
      ? "Confirm pricing decision"
      : "Schedule demo review or send proposal",
  }));

  return (
    <div className="card">
      <SectionHeader label="At-Risk Deals" count={atRisk.length} to="/pipeline" />

      {loading && (
        <div style={{ display: "grid", gap: 10 }}>
          {[1, 2].map(i => <Skel key={i} h={52} />)}
        </div>
      )}

      {!loading && error && (
        <div className="error-box">
          <span>{error}</span>
          <button className="btn btn-xs btn-danger" onClick={onRetry}>Retry</button>
        </div>
      )}

      {!loading && !error && atRisk.length === 0 && (
        <div className="empty" style={{ padding: "30px 20px" }}>
          <div className="empty-icon" style={{ fontSize: "1.8rem" }}>🛡️</div>
          <div className="empty-title">Pipeline secure</div>
          <p className="empty-desc">No deals in late stages are currently flagged as at-risk.</p>
        </div>
      )}

      {!loading && !error && annotated.length > 0 && (
        <div style={{ display: "grid", gap: 8 }}>
          {annotated.map(d => (
            <div
              key={d.id}
              className="briefing-deal-row"
              onClick={() => navigate(`/workspace/${encodeURIComponent(d.contact)}`)}
              title={`Open ${d.contact}'s workspace`}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 3 }}>
                  <span style={{ fontSize: "0.83rem", fontWeight: 600, color: "var(--c-ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {d.title}
                  </span>
                  <span style={{
                    fontSize: "0.65rem", padding: "1px 6px", borderRadius: 4,
                    background: "var(--c-amber-bg)", color: "var(--c-amber)",
                    fontWeight: 600, flexShrink: 0, textTransform: "capitalize",
                  }}>
                    {STAGE_LABEL[d.stage] ?? d.stage}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: "0.72rem", color: "var(--c-ink-3)" }}>
                    <ContactTrigger name={d.contact}>{d.contact}</ContactTrigger>
                  </span>
                  <span style={{ fontSize: "0.7rem", color: "var(--c-ink-3)" }}>·</span>
                  <span style={{ fontSize: "0.72rem", color: "var(--c-ink-3)" }}>
                    {d.openFollowups === 0 ? (
                      <span style={{ color: "var(--c-red)", fontWeight: 500 }}>No open tasks</span>
                    ) : (
                      `${d.openFollowups} open task${d.openFollowups > 1 ? "s" : ""}`
                    )}
                  </span>
                </div>
              </div>
              <div style={{ flexShrink: 0, textAlign: "right" }}>
                <div style={{ fontSize: "0.9rem", fontWeight: 700, color: "var(--c-ink)", fontVariantNumeric: "tabular-nums" }}>
                  ${Number(d.value).toLocaleString()}
                </div>
                <div style={{ fontSize: "0.68rem", color: "var(--c-ink-3)", marginTop: 2, maxWidth: 160, textAlign: "right", lineHeight: 1.3 }}>
                  {d.suggestedAction}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Section: Overdue Follow-ups ──────────────────────────────────────────────

function OverdueFollowups({ followups, loading, error, onRetry }: {
  followups: Followup[]; loading: boolean; error: string | null; onRetry: () => void;
}) {
  const overdue = followups
    .filter(f => f.status === "open" && daysUntil(f.due_date) < 0)
    .sort((a, b) => {
      const pa = PRIORITY_RANK[a.priority] ?? 9;
      const pb = PRIORITY_RANK[b.priority] ?? 9;
      return pa !== pb ? pa - pb : new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
    })
    .slice(0, 6);

  const dueToday = followups.filter(f => f.status === "open" && daysUntil(f.due_date) === 0);

  return (
    <div className="card">
      <SectionHeader label="Overdue & Due Today" count={overdue.length + dueToday.length} to="/followups" />

      {loading && (
        <div style={{ display: "grid", gap: 8 }}>
          {[1, 2, 3].map(i => <Skel key={i} h={36} />)}
        </div>
      )}

      {!loading && error && (
        <div className="error-box">
          <span>{error}</span>
          <button className="btn btn-xs btn-danger" onClick={onRetry}>Retry</button>
        </div>
      )}

      {!loading && !error && overdue.length === 0 && dueToday.length === 0 && (
        <div className="empty" style={{ padding: "30px 20px" }}>
          <div className="empty-icon" style={{ fontSize: "1.8rem", color: "var(--c-green)" }}>🎉</div>
          <div className="empty-title">Nothing overdue</div>
          <p className="empty-desc">You're completely on top of your follow-ups.</p>
        </div>
      )}

      {!loading && !error && (overdue.length > 0 || dueToday.length > 0) && (
        <div style={{ display: "grid", gap: 5 }}>
          {/* Overdue */}
          {overdue.map(f => {
            const days = daysUntil(f.due_date);
            return (
              <div key={f.id} style={{
                display: "flex", alignItems: "center", gap: 10,
                padding: "8px 10px",
                background: "var(--c-red-bg)",
                border: "1px solid #FECACA",
                borderRadius: "var(--r-md)",
              }}>
                <div style={{
                  width: 5, height: 5, borderRadius: "50%",
                  background: f.priority === "high" ? "var(--c-red)" : "var(--c-amber)",
                  flexShrink: 0,
                }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: "0.8rem", fontWeight: 500, color: "var(--c-ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {f.task}
                  </div>
                  <div style={{ fontSize: "0.7rem", color: "var(--c-ink-3)", marginTop: 1 }}>
                    <ContactTrigger name={f.contact}>{f.contact}</ContactTrigger>
                  </div>
                </div>
                <span style={{ fontSize: "0.68rem", fontWeight: 700, color: "var(--c-red)", flexShrink: 0 }}>
                  {Math.abs(days)}d overdue
                </span>
              </div>
            );
          })}

          {/* Due today */}
          {dueToday.slice(0, 3).map(f => (
            <div key={f.id} style={{
              display: "flex", alignItems: "center", gap: 10,
              padding: "8px 10px",
              background: "var(--c-amber-bg)",
              border: "1px solid #FDE68A",
              borderRadius: "var(--r-md)",
            }}>
              <div style={{
                width: 5, height: 5, borderRadius: "50%",
                background: "var(--c-amber)", flexShrink: 0,
              }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: "0.8rem", fontWeight: 500, color: "var(--c-ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {f.task}
                </div>
                <div style={{ fontSize: "0.7rem", color: "var(--c-ink-3)", marginTop: 1 }}>
                  <ContactTrigger name={f.contact}>{f.contact}</ContactTrigger>
                </div>
              </div>
              <span style={{ fontSize: "0.68rem", fontWeight: 600, color: "var(--c-amber)", flexShrink: 0 }}>
                Due today
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Section: Relationship Intelligence ──────────────────────────────────────

function RelationshipIntelligence({ contacts, contactsLoading }: {
  contacts: string[]; contactsLoading: boolean;
}) {
  type RelRow = { contact: string; score: number | null; raw: string };

  const [rows, setRows] = useState<RelRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fetchedFor = useRef<string>("");

  async function load(list: string[]) {
    if (!list.length) return;
    const key = list.slice(0, 5).join(",");
    if (key === fetchedFor.current) return;
    fetchedFor.current = key;

    setLoading(true); setError(null);
    const top = list.slice(0, 5);

    // Serialize calls with a small gap to avoid hitting Gemini RPM limits.
    // Progressive: each result populates as it arrives rather than waiting for all 5.
    const parsed: Array<{ contact: string; score: number | null; raw: string }> = [];
    for (let i = 0; i < top.length; i++) {
      try {
        const r = await getRelationshipScore(top[i]);
        parsed.push({
          contact: top[i],
          score: parseScore(r.analysis ?? ""),
          raw: r.analysis ?? "",
        });
      } catch {
        parsed.push({ contact: top[i], score: null, raw: "" });
      }
      // Small gap between calls: 600ms apart = 5 calls spread over ~2.4s
      if (i < top.length - 1) await new Promise(res => setTimeout(res, 600));
    }

    parsed.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    setRows(parsed);
    setLoading(false);
  }

  useEffect(() => {
    if (!contactsLoading && contacts.length) {
      load(contacts);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contactsLoading]);

  const navigate = useNavigate();
  const isLoading = contactsLoading || loading;

  // Classify into improving / at-risk based on score
  const strong    = rows.filter(r => r.score !== null && r.score >= 70);
  const needsWork = rows.filter(r => r.score !== null && r.score < 50);
  const mid       = rows.filter(r => r.score !== null && r.score >= 50 && r.score < 70);

  return (
    <div className="card">
      <SectionHeader label="Relationship Intelligence" to="/contacts" />

      {isLoading && (
        <div style={{ display: "grid", gap: 8 }}>
          {[1, 2, 3, 4].map(i => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Skel w="28px" h={28} />
              <div style={{ flex: 1, display: "grid", gap: 5 }}>
                <Skel w="40%" h={10} />
                <Skel w="100%" h={4} />
              </div>
              <Skel w="24px" h={10} />
            </div>
          ))}
        </div>
      )}

      {!isLoading && error && (
        <div className="error-box">
          <span>{error}</span>
          <button className="btn btn-xs btn-danger" onClick={() => { fetchedFor.current = ""; load(contacts); }}>Retry</button>
        </div>
      )}

      {!isLoading && !error && rows.length === 0 && (
        <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--c-ink-3)", textAlign: "center", padding: "18px 0" }}>
          No contacts yet.
        </p>
      )}

      {!isLoading && !error && rows.length > 0 && (
        <div style={{ display: "grid", gap: 6 }}>
          {/* Strong relationships */}
          {strong.length > 0 && (
            <div style={{ fontSize: "0.65rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em", color: "var(--c-green)", marginBottom: 2 }}>
              Strong
            </div>
          )}
          {strong.map(r => <RelRow key={r.contact} r={r} navigate={navigate} />)}

          {/* Mid relationships */}
          {mid.length > 0 && (
            <div style={{ fontSize: "0.65rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em", color: "var(--c-ink-3)", marginTop: strong.length > 0 ? 8 : 0, marginBottom: 2 }}>
              Engaged
            </div>
          )}
          {mid.map(r => <RelRow key={r.contact} r={r} navigate={navigate} />)}

          {/* Needs attention */}
          {needsWork.length > 0 && (
            <div style={{ fontSize: "0.65rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em", color: "var(--c-red)", marginTop: (strong.length > 0 || mid.length > 0) ? 8 : 0, marginBottom: 2 }}>
              Needs attention
            </div>
          )}
          {needsWork.map(r => <RelRow key={r.contact} r={r} navigate={navigate} />)}
        </div>
      )}
    </div>
  );
}

function RelRow({ r, navigate }: { r: { contact: string; score: number | null }; navigate: ReturnType<typeof useNavigate> }) {
  return (
    <button
      type="button"
      onClick={() => navigate(`/workspace/${encodeURIComponent(r.contact)}`)}
      style={{
        display: "flex", alignItems: "center", gap: 10, width: "100%",
        background: "none", border: "none", cursor: "pointer", padding: "5px 0",
        textAlign: "left",
      }}
    >
      <div style={{
        width: 28, height: 28, borderRadius: "50%",
        background: "var(--c-muted)", border: "1px solid var(--c-border)",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: "0.7rem", fontWeight: 700, color: "var(--c-ink-2)", flexShrink: 0,
      }}>
        {r.contact.charAt(0).toUpperCase()}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: "0.82rem", fontWeight: 500, color: "var(--c-ink)", marginBottom: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {r.contact}
        </div>
        {r.score !== null && (
          <div style={{ height: 3, borderRadius: 999, background: "var(--c-muted)", overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${r.score}%`, background: scoreColor(r.score), borderRadius: 999, transition: "width 0.6s ease" }} />
          </div>
        )}
      </div>
      {r.score !== null && (
        <span style={{ fontSize: "0.78rem", fontWeight: 700, color: scoreColor(r.score), flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>
          {r.score}
        </span>
      )}
    </button>
  );
}

// ─── Section: AI Pipeline Signal ─────────────────────────────────────────────

function AIPipelineSignal() {
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true); setError(null);
    try {
      const d = await getPipelineInsights();
      if (d.error) { setError(d.error); return; }
      setText(d.pipeline_insights ?? null);
    } catch (e: any) {
      setError(e?.response?.data?.detail ?? e?.message ?? "Failed");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const recommended = text ? insightSection(text, 4) : null;
  const health      = text ? insightSection(text, 3) : null;

  return (
    <div className="card">
      <SectionHeader label="AI Recommended Actions" />

      {loading && (
        <div style={{ display: "grid", gap: 8 }}>
          {[90, 75, 82, 60].map((w, i) => <Skel key={i} w={`${w}%`} h={11} />)}
        </div>
      )}

      {!loading && error && (
        <div className="error-box">
          <span style={{ fontSize: "0.78rem" }}>{error === "No deals found" ? "Add deals to generate AI recommendations." : error}</span>
          <button className="btn btn-xs btn-danger" onClick={load}>Retry</button>
        </div>
      )}

      {!loading && !error && text && (
        <div style={{ display: "grid", gap: 8 }}>
          {(recommended || health || text).split("\n")
            .map(l => l.replace(/\*\*/g, "").replace(/^[-*•]\s*/, "").trim())
            .filter(Boolean)
            .slice(0, 6)
            .map((line, i) => (
              <div key={i} style={{ display: "flex", gap: 8, fontSize: "0.82rem", color: "var(--c-ink-2)", lineHeight: 1.6 }}>
                <span style={{ color: "var(--c-green)", flexShrink: 0, marginTop: 2, fontWeight: 700 }}>→</span>
                <span>{line}</span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

// ─── Section: Quick Actions ───────────────────────────────────────────────────

function QuickActions() {
  const actions = [
    { label: "Capture Note",     to: "/capture",             icon: "+" },
    { label: "Log Meeting",      to: "/capture",             icon: "◆", state: { tab: "meeting" } },
    { label: "Add Follow-up",    to: "/capture",             icon: "✓", state: { tab: "followup" } },
    { label: "Open Pipeline",    to: "/pipeline",            icon: "⬡" },
    { label: "Process Meeting",  to: "/meeting-processor",   icon: "◎" },
  ];

  return (
    <div className="card">
      <SectionHeader label="Quick Actions" />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))", gap: 8 }}>
        {actions.map(a => (
          <Link
            key={a.label}
            to={a.to}
            state={a.state}
            style={{
              display: "flex", flexDirection: "column", alignItems: "center",
              gap: 7, padding: "14px 10px",
              background: "var(--c-subtle)", border: "1px solid var(--c-border)",
              borderRadius: "var(--r-md)", textDecoration: "none",
              transition: "background 0.1s, border-color 0.1s, box-shadow 0.1s",
              cursor: "pointer",
            }}
            onMouseEnter={e => {
              e.currentTarget.style.background = "var(--c-muted)";
              e.currentTarget.style.borderColor = "var(--c-border-md)";
              e.currentTarget.style.boxShadow = "var(--s-xs)";
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = "var(--c-subtle)";
              e.currentTarget.style.borderColor = "var(--c-border)";
              e.currentTarget.style.boxShadow = "none";
            }}
          >
            <span style={{ fontSize: "1.1rem", color: "var(--c-ink-2)", lineHeight: 1 }}>{a.icon}</span>
            <span style={{ fontSize: "0.73rem", fontWeight: 500, color: "var(--c-ink-2)", textAlign: "center", lineHeight: 1.3 }}>
              {a.label}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

// ─── Section: Pipeline Pulse (compact metric strip) ───────────────────────────

function PipelinePulse({ contacts, deals, followups, loading }: {
  contacts: string[]; deals: Deal[]; followups: Followup[]; loading: boolean;
}) {
  const openDeals     = deals.filter(d => !["won", "lost"].includes(d.stage)).length;
  const openFollowups = followups.filter(f => f.status === "open").length;
  const pipelineVal   = deals.reduce((s, d) => s + Number(d.value || 0), 0);
  const overdue       = followups.filter(f => f.status === "open" && daysUntil(f.due_date) < 0).length;

  const metrics = [
    { label: "Contacts",       value: contacts.length,                           to: "/contacts"  },
    { label: "Open Deals",     value: openDeals,                                 to: "/pipeline"  },
    { label: "Open Tasks",     value: openFollowups,                             to: "/followups" },
    { label: "Pipeline Value", value: `$${pipelineVal.toLocaleString()}`,         to: "/pipeline"  },
    { label: "Overdue",        value: overdue, urgent: overdue > 0,              to: "/followups" },
  ];

  return (
    <div style={{
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
      gap: 8,
      marginBottom: 24,
    }}>
      {metrics.map(m => (
        <Link
          key={m.label}
          to={m.to}
          style={{
            display: "block", textDecoration: "none",
            background: "var(--c-surface)",
            border: `1px solid ${m.urgent ? "#FECACA" : "var(--c-border)"}`,
            borderRadius: "var(--r-md)",
            padding: "13px 16px",
            boxShadow: "var(--s-xs)",
            transition: "box-shadow 0.12s, border-color 0.12s",
          }}
          onMouseEnter={e => { e.currentTarget.style.boxShadow = "var(--s-sm)"; e.currentTarget.style.borderColor = m.urgent ? "#FCA5A5" : "var(--c-border-md)"; }}
          onMouseLeave={e => { e.currentTarget.style.boxShadow = "var(--s-xs)"; e.currentTarget.style.borderColor = m.urgent ? "#FECACA" : "var(--c-border)"; }}
        >
          {loading ? (
            <>
              <Skel w="45%" h={9} />
              <div style={{ marginTop: 8 }}><Skel w="40%" h={22} /></div>
            </>
          ) : (
            <>
              <div style={{
                fontSize: "0.67rem", fontWeight: 700, textTransform: "uppercase",
                letterSpacing: "0.07em",
                color: m.urgent ? "var(--c-red)" : "var(--c-ink-3)",
                marginBottom: 6,
              }}>
                {m.label}
              </div>
              <div style={{
                fontSize: "1.55rem", fontWeight: 800, letterSpacing: "-0.04em",
                color: m.urgent ? "var(--c-red)" : "var(--c-ink)",
                lineHeight: 1, fontVariantNumeric: "tabular-nums",
              }}>
                {m.value}
              </div>
            </>
          )}
        </Link>
      ))}
    </div>
  );
}

// ─── Section: Whale Risk Matrix ───────────────────────────────────────────────

function WhaleRiskMatrix({ deals }: { deals: Deal[] }) {
  const [scores, setScores] = useState<Record<string, number | null>>({});
  const [loading, setLoading] = useState(false);
  const fetched = useRef(false);

  const activeDeals = deals.filter(d => !["won", "lost"].includes(d.stage))
                           .sort((a, b) => Number(b.value) - Number(a.value))
                           .slice(0, 10);

  useEffect(() => {
    if (activeDeals.length === 0 || fetched.current) return;
    fetched.current = true;
    setLoading(true);

    const contacts = Array.from(new Set(activeDeals.map(d => d.contact)));
    const fetchScores = async () => {
      const results: Record<string, number | null> = {};
      for (let i = 0; i < contacts.length; i++) {
        try {
          const r = await getRelationshipScore(contacts[i]);
          results[contacts[i]] = parseScore(r.analysis ?? "");
        } catch {
          results[contacts[i]] = null;
        }
        if (i < contacts.length - 1) await new Promise(res => setTimeout(res, 600));
      }
      setScores(results);
      setLoading(false);
    };
    fetchScores();
  }, [activeDeals]);

  if (deals.length === 0) return null;

  const maxVal = Math.max(...activeDeals.map(d => Number(d.value)), 10000);
  
  return (
    <div className="card">
      <SectionHeader label="Whale Risk Matrix" />
      <p style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", marginBottom: 12 }}>
        Top 10 active deals. High value + Low relationship score = Fire Alarm.
      </p>

      {loading && Object.keys(scores).length === 0 ? (
        <div style={{ height: 200, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Skel w="100%" h={200} />
        </div>
      ) : (
        <div style={{ position: "relative", width: "100%", height: 220, background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: "var(--r-md)", overflow: "hidden" }}>
          {/* Fire Alarm Quadrant (Top Left) */}
          <div style={{ position: "absolute", top: 0, left: 0, width: "50%", height: "50%", background: "rgba(254, 202, 202, 0.15)" }} />
          
          {/* Crosshairs */}
          <div style={{ position: "absolute", top: "50%", left: 0, right: 0, borderTop: "1px dashed var(--c-border-md)" }} />
          <div style={{ position: "absolute", top: 0, bottom: 0, left: "50%", borderLeft: "1px dashed var(--c-border-md)" }} />
          
          {/* Axis Labels */}
          <span style={{ position: "absolute", bottom: 4, left: "50%", transform: "translateX(-50%)", fontSize: "0.6rem", color: "var(--c-ink-3)", fontWeight: 600 }}>RELATIONSHIP SCORE (50)</span>
          <span style={{ position: "absolute", top: "50%", left: 4, transform: "translateY(-50%)", fontSize: "0.6rem", color: "var(--c-ink-3)", fontWeight: 600, writingMode: "vertical-rl" }}>MEDIAN VALUE</span>

          {/* Dots */}
          <svg width="100%" height="100%" style={{ position: "absolute", top: 0, left: 0, overflow: "visible" }}>
            {activeDeals.map(deal => {
              const score = scores[deal.contact];
              if (score === undefined || score === null) return null;
              
              // X: Score 0-100 -> 10% to 90% width (0 is left, 100 is right)
              const xPercent = 10 + (score / 100) * 80;
              // Y: Value 0-max -> 90% to 10% height (bottom to top)
              const yPercent = 90 - (Number(deal.value) / maxVal) * 80;

              const isLate = ["proposal", "negotiation"].includes(deal.stage);
              const dotColor = isLate ? "var(--c-amber)" : "var(--c-blue)";

              return (
                <circle
                  key={deal.id}
                  cx={`${xPercent}%`}
                  cy={`${yPercent}%`}
                  r={7}
                  fill={dotColor}
                  stroke="var(--c-surface)"
                  strokeWidth={2}
                  style={{ cursor: "pointer", transition: "all 0.2s ease" }}
                  onMouseEnter={(e) => { e.currentTarget.setAttribute("r", "10"); }}
                  onMouseLeave={(e) => { e.currentTarget.setAttribute("r", "7"); }}
                >
                  <title>{`${deal.title}\nContact: ${deal.contact}\nValue: $${Number(deal.value).toLocaleString()}\nScore: ${score}`}</title>
                </circle>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}

// ─── Section: Pipeline Funnel ─────────────────────────────────────────────────

function PipelineFunnel({ deals }: { deals: Deal[] }) {
  const STAGES = ["lead", "qualified", "demo", "proposal", "negotiation", "won"] as const;
  
  if (deals.length === 0) return null;

  const stats = STAGES.map((stage, idx) => {
    // Cumulative logic: all deals currently in this stage or any subsequent stage
    const count = deals.filter(d => STAGES.indexOf(d.stage as any) >= idx).length;
    const value = deals.filter(d => STAGES.indexOf(d.stage as any) >= idx).reduce((acc, d) => acc + Number(d.value), 0);
    return { stage, count, value };
  });

  const maxCount = Math.max(...stats.map(s => s.count), 1);

  return (
    <div className="card">
      <SectionHeader label="Pipeline Conversion Funnel" />
      <p style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", marginBottom: 16 }}>
        Cumulative volume throughput per stage.
      </p>

      <div style={{ display: "grid", gap: 12 }}>
        {stats.map((stat, idx) => {
          const widthPct = (stat.count / maxCount) * 100;
          const prevCount = idx > 0 ? stats[idx - 1].count : stat.count;
          const conversion = prevCount > 0 ? Math.round((stat.count / prevCount) * 100) : 0;
          
          return (
            <div key={stat.stage} style={{ position: "relative" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", marginBottom: 4 }}>
                <span style={{ fontWeight: 600, textTransform: "capitalize", color: "var(--c-ink)" }}>
                  {STAGE_LABEL[stat.stage] ?? stat.stage}
                </span>
                <span style={{ color: "var(--c-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                  {stat.count} deals (${stat.value.toLocaleString()})
                </span>
              </div>
              
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ flex: 1, background: "var(--c-muted)", height: 24, borderRadius: 4, overflow: "hidden" }}>
                  <div style={{ 
                    width: `${widthPct}%`, 
                    height: "100%", 
                    background: idx === STAGES.length - 1 ? "var(--c-green)" : "var(--c-blue)",
                    transition: "width 0.5s ease"
                  }} />
                </div>
                {idx > 0 && (
                  <div style={{ fontSize: "0.7rem", fontWeight: 700, color: conversion < 50 ? "var(--c-red)" : "var(--c-green)", width: 40, textAlign: "right", flexShrink: 0 }}>
                    {conversion}%
                  </div>
                )}
                {idx === 0 && <div style={{ width: 40, flexShrink: 0 }} />}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function Dashboard() {
  const [contacts,  setContacts]  = useState<string[]>([]);
  const [deals,     setDeals]     = useState<Deal[]>([]);
  const [followups, setFollowups] = useState<Followup[]>([]);

  const [cL, setCL] = useState(true);
  const [dL, setDL] = useState(true);
  const [fL, setFL] = useState(true);

  const [dE, setDE] = useState<string | null>(null);
  const [fE, setFE] = useState<string | null>(null);

  async function loadC() { setCL(true); try { setContacts(await getContacts()); } catch { /* silent */ } finally { setCL(false); } }
  async function loadD() { setDL(true); setDE(null); try { setDeals(await getDeals()); } catch (e: any) { setDE(e?.message ?? "Failed"); } finally { setDL(false); } }
  async function loadF() { setFL(true); setFE(null); try { setFollowups(await getFollowups()); } catch (e: any) { setFE(e?.message ?? "Failed"); } finally { setFL(false); } }

  useEffect(() => { loadC(); loadD(); loadF(); }, []);

  const coreLoading = cL || dL || fL;

  return (
    <div>
      {/* ── Morning greeting ── */}
      <BriefingHeader
        deals={deals}
        followups={followups}
        insightsLoading={coreLoading}
      />

      {/* ── Metric pulse strip — all clickable ── */}
      <PipelinePulse
        contacts={contacts}
        deals={deals}
        followups={followups}
        loading={coreLoading}
      />

      {/* ── Main briefing grid ── */}
      <div className="briefing-grid">

        {/* Left column: action-oriented */}
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <TodaysPriorities
            followups={followups}
            deals={deals}
            loading={fL || dL}
          />
          <AtRiskDeals
            deals={deals}
            followups={followups}
            loading={dL}
            error={dE}
            onRetry={loadD}
          />
          <AIPipelineSignal />
        </div>

        {/* Right column: intelligence & context */}
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <OverdueFollowups
            followups={followups}
            loading={fL}
            error={fE}
            onRetry={loadF}
          />
          <RelationshipIntelligence
            contacts={contacts}
            contactsLoading={cL}
          />
          <QuickActions />
        </div>

      </div>

      {/* ── Business Intelligence Section ── */}
      <h2 style={{ fontSize: "1.1rem", fontWeight: 800, color: "var(--c-ink)", marginTop: 40, marginBottom: 16 }}>
        Business Intelligence
      </h2>
      <div className="briefing-grid">
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <WhaleRiskMatrix deals={deals} />
        </div>
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <PipelineFunnel deals={deals} />
        </div>
      </div>

      {/* ── Pipeline Momentum Strip ── */}
      <div style={{ marginTop: 24, marginBottom: 40 }}>
        <PipelineMomentumStrip deals={deals} />
      </div>
    </div>
  );
}

// ─── Section: Pipeline Momentum Strip ─────────────────────────────────────────

function PipelineMomentumStrip({ deals }: { deals: Deal[] }) {
  if (deals.length === 0) return null;

  const STAGES = ["lead", "qualified", "demo", "proposal", "negotiation", "won"] as const;
  
  const stageValues = STAGES.reduce((acc, stage) => {
    acc[stage] = deals.filter(d => d.stage === stage).reduce((sum, d) => sum + Number(d.value || 0), 0);
    return acc;
  }, {} as Record<string, number>);

  const totalPipelineValue = Object.values(stageValues).reduce((a, b) => a + b, 0);

  if (totalPipelineValue === 0) return null;

  const colorMap: Record<string, string> = {
    lead: "#9CA3AF",        // neutral gray
    qualified: "#60A5FA",   // blue
    demo: "#3B82F6",        // darker blue
    proposal: "#FBBF24",    // amber
    negotiation: "#F59E0B", // darker amber
    won: "#10B981"          // green
  };

  return (
    <div className="card fade-in" style={{ padding: "16px 24px", background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: "var(--r-lg)", boxShadow: "var(--s-md)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 16 }}>
        <h3 style={{ fontSize: "0.85rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--c-ink)", margin: 0 }}>
          Pipeline Momentum
        </h3>
        <span style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", fontWeight: 500 }}>
          Total Value: <span style={{ color: "var(--c-ink)", fontWeight: 700 }}>${totalPipelineValue.toLocaleString()}</span>
        </span>
      </div>

      <div style={{
        display: "flex",
        height: 48,
        borderRadius: "var(--r-md)",
        overflow: "hidden",
        gap: 3, 
        background: "var(--c-muted)",
        padding: 3,
      }}>
        {STAGES.map((stage) => {
          const value = stageValues[stage];
          if (value === 0 && stage !== "won") return null; 
          
          const percentage = totalPipelineValue > 0 ? (value / totalPipelineValue) * 100 : 0;

          return (
            <div 
              key={stage} 
              className="momentum-segment"
              style={{
                width: `${Math.max(percentage, value > 0 ? 5 : 0)}%`,
                minWidth: value > 0 ? 40 : 0, 
                background: colorMap[stage],
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                position: "relative",
                transition: "all 0.4s cubic-bezier(0.4, 0, 0.2, 1)",
                borderRadius: 4,
                cursor: "pointer",
                overflow: "hidden",
                opacity: 0.9,
              }}
              title={`${STAGE_LABEL[stage]}: $${value.toLocaleString()}`}
            >
              {/* Dynamic diagonal flow overlay */}
              <div style={{
                position: "absolute", inset: 0,
                background: "linear-gradient(45deg, rgba(255,255,255,0) 25%, rgba(255,255,255,0.15) 50%, rgba(255,255,255,0) 75%)",
                backgroundSize: "200% 200%",
                animation: "shimmer 3s infinite linear",
              }} />

              {value > 0 && percentage > 8 && (
                <span style={{ 
                  fontSize: "0.75rem", 
                  fontWeight: 800, 
                  color: "#fff", 
                  textShadow: "0 1px 3px rgba(0,0,0,0.4)",
                  zIndex: 1,
                  fontVariantNumeric: "tabular-nums"
                }}>
                  ${value >= 1000 ? `${(value / 1000).toFixed(0)}k` : value}
                </span>
              )}
            </div>
          );
        })}
      </div>
      
      {/* Legend */}
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, padding: "0 4px" }}>
        {STAGES.filter(s => stageValues[s] > 0 || s === "won").map(stage => (
          <div key={stage} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: colorMap[stage] }} />
            <span style={{ fontSize: "0.7rem", fontWeight: 600, color: "var(--c-ink-3)", textTransform: "capitalize" }}>
              {STAGE_LABEL[stage]}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
