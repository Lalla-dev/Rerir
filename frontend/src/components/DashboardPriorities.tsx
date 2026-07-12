import { useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { CheckCircle2, ShieldAlert, Sparkles } from "lucide-react";
import api from "../services/api";
import { ContactTrigger } from "../context/DrawerContext";
import { Skel, SectionHeader, OfflinePlaceholder, IntegrityBadge } from "./DashboardPrimitives";
import {
  AT_RISK_STAGES, STAGE_LABEL, PRIORITY_RANK,
  daysUntil, derivePriorities, deriveDailyBriefing, greeting, todayLabel
} from "../lib/dashboard-utils";
import type { Deal, Followup } from "../lib/dashboard-utils";
import { useAuth } from "../contexts/AuthContext";

export function BriefingHeader({
  deals, followups, insightsLoading,
}: {
  deals: Deal[]; followups: Followup[]; insightsLoading: boolean;
}) {
  const { user } = useAuth();
  const [profileName, setProfileName] = useState("");
  
  useEffect(() => {
    api.get("/profile").then(res => {
      if (res.data.display_name) {
        setProfileName(res.data.display_name);
      }
    }).catch(() => {});
  }, []);

  const name = profileName || user?.user_metadata?.full_name || user?.user_metadata?.name || undefined;
  
  const overdue    = followups.filter(f => f.status === "open" && daysUntil(f.due_date) < 0);
  const atRisk     = deals.filter(d => AT_RISK_STAGES.includes(d.stage));
  const priorities = derivePriorities(followups, deals);
  const critical   = priorities.filter(p => p.urgency === "critical").length;

  const parts: string[] = [];
  if (critical > 0)       parts.push(`${critical} critical action${critical > 1 ? "s" : ""}`);
  if (overdue.length > 0) parts.push(`${overdue.length} overdue follow-up${overdue.length > 1 ? "s" : ""}`);
  if (atRisk.length > 0)  parts.push(`${atRisk.length} at-risk deal${atRisk.length > 1 ? "s" : ""}`);

  const summary = parts.length === 0 && deals.length === 0 && followups.length === 0
    ? "Welcome to your AI Workspace. Connect your calendar or add your first deal to get started."
    : parts.length === 0
    ? "Everything looks on track."
    : parts.join(", ") + ".";

  return (
    <div style={{ marginBottom: 32 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginBottom: 4 }}>
        <h1 className="animate-greeting" style={{
          fontSize: "1.55rem", fontWeight: 800, letterSpacing: "-0.035em",
          color: "var(--c-ink)", margin: 0, lineHeight: 1.2,
        }}>
          {greeting(name)}
        </h1>
        <span className="animate-greeting-delay" style={{ fontSize: "0.8rem", color: "var(--c-ink-3)", fontWeight: 400 }}>
          {todayLabel()}
        </span>
        <div className="animate-greeting-delay">
          <IntegrityBadge type="real" />
        </div>
      </div>
      <p className="animate-greeting-delay" style={{ margin: "0 0 24px", color: "var(--c-ink-2)", fontSize: "0.95rem" }}>
        Here's what's happening across your relationships today.
      </p>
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

export function DailyBriefing({
  followups, deals, loading,
}: {
  followups: Followup[]; deals: Deal[]; loading: boolean;
}) {
  const navigate = useNavigate();
  const priorities = deriveDailyBriefing(followups, deals);

  return (
    <div className="card">
      <SectionHeader label="Daily Briefing" count={priorities.length} to="/followups" integrity="generated" />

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
        <div className="empty" style={{ textAlign: 'center', padding: '40px 20px' }}>
          <div className="empty-icon" style={{ display: 'flex', justifyContent: 'center', color: "var(--c-green)", marginBottom: '16px' }}><CheckCircle2 size={32} /></div>
          <div className="empty-title">You're all caught up.</div>
          <p className="empty-desc">No critical actions required today.</p>
        </div>
      )}

      {!loading && priorities.length > 0 && (
        <div style={{ display: "grid", gap: 2 }}>
          {priorities.map((p, i) => (
            <div key={i} style={{
              display: "flex", gap: 12, alignItems: "flex-start",
              padding: "12px 0",
              borderBottom: i < priorities.length - 1 ? "1px solid var(--c-border)" : "none",
            }}>
              <div style={{ fontSize: "1.1rem", lineHeight: 1.2 }}>{p.icon}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <ContactTrigger name={p.contact} style={{
                    fontSize: "0.85rem", fontWeight: 700, color: "var(--c-ink)",
                  }}>
                    {p.contact}
                  </ContactTrigger>
                  <span style={{
                    fontSize: "0.7rem", color: "var(--c-ink-3)", fontWeight: 500,
                  }}>
                    {p.reason}
                  </span>
                </div>
                <div style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12
                }}>
                  <p style={{
                    margin: 0, fontSize: "0.85rem", color: "var(--c-ink-2)",
                    lineHeight: 1.4, overflow: "hidden", textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}>
                    {p.action}
                  </p>
                  <button
                    className="btn btn-secondary btn-xs"
                    style={{ flexShrink: 0, padding: "2px 8px", fontSize: "0.7rem" }}
                    onClick={() => navigate(`/people/${encodeURIComponent(p.contact)}`)}
                  >
                    Resolve →
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AtRiskDeals({ deals, followups, loading, error, onRetry }: {
  deals: Deal[]; followups: Followup[]; loading: boolean;
  error: string | null; onRetry: () => void;
}) {
  const navigate = useNavigate();

  const atRisk = deals
    .filter(d => AT_RISK_STAGES.includes(d.stage))
    .sort((a, b) => Number(b.value) - Number(a.value))
    .slice(0, 5);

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

      {!loading && error === "Backend Offline" && <OfflinePlaceholder onRetry={onRetry} />}
      {!loading && error && error !== "Backend Offline" && (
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
              onClick={() => navigate(`/people/${encodeURIComponent(d.contact)}`)}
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
                  <span style={{ background: "var(--c-muted)", color: "var(--c-ink-3)", padding: "1px 4px", borderRadius: 3, fontSize: "0.55rem", marginRight: 4, textTransform: "uppercase", fontWeight: 700 }} title="This suggestion is generated via a static heuristic rule.">Rule-based</span>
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

export function OverdueFollowups({ followups, loading, error, onRetry }: {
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

      {!loading && error === "Backend Offline" && <OfflinePlaceholder onRetry={onRetry} />}
      {!loading && error && error !== "Backend Offline" && (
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
