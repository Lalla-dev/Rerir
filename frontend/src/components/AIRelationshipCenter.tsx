import React, { useEffect, useState } from "react";
import { getRelationshipScore } from "../services/workspace";
import { fmtShortDate } from "../lib/dates";

// ─── Shared Utilities ─────────────────────────────────────────────────────────

function extractField(text: string, label: string): string {
  const inlineMatch = new RegExp(`${label}\\s*[:\\-]\\s*([^\\n]+)`, "i").exec(text);
  if (inlineMatch) return inlineMatch[1].replace(/\*\*/g, "").trim();
  const lines = text.split("\n").map(l => l.trim());
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].replace(/\*\*/g, "").toLowerCase().startsWith(label.toLowerCase())) {
      const next = lines[i + 1];
      if (next) return next.replace(/\*\*/g, "").trim();
    }
  }
  return "";
}

function parseScore(raw: string): number | null {
  const m = /(\d{1,3})/.exec(raw);
  return m ? Math.min(100, Math.max(0, parseInt(m[1], 10))) : null;
}

function scoreColor(score: number): string {
  if (score >= 70) return "var(--c-green)";
  if (score >= 40) return "var(--c-amber)";
  return "var(--c-red)";
}

function extractSectionResilient(summary: string, label: string, endLabel?: string): string {
  const boldStart = summary.indexOf(`${label}**`);
  if (boldStart !== -1) {
    const from = boldStart + label.length + 2;
    if (endLabel) {
      const boldEnd = summary.indexOf(endLabel, from);
      if (boldEnd !== -1) return summary.substring(from, boldEnd).trim();
    }
    return summary.substring(from).trim();
  }

  const labelRe = new RegExp(
    `(?:^|\\n)\\s*(?:\\d+\\.\\s*)?\\**${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\**\\s*:?\\s*\\n`,
    "i"
  );
  const match = labelRe.exec(summary);
  if (match) {
    const from = match.index + match[0].length;
    if (endLabel) {
      const endRe = new RegExp(`(?:^|\\n)\\s*(?:\\d+\\.\\s*)?\\**${endLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");
      const endMatch = endRe.exec(summary.slice(from));
      if (endMatch) return summary.slice(from, from + endMatch.index).trim();
    }
    return summary.slice(from).trim();
  }
  return ""; 
}

function FormattedText({ text }: { text: string }) {
  if (!text) return <p style={{ color: "var(--c-ink-3)", fontStyle: "italic", margin: 0, fontSize: "0.82rem" }}>No data available.</p>;
  const lines = text.replace(/\*\*/g, "").split("\n").map(l => l.trim()).filter(Boolean);
  return (
    <div style={{ display: "grid", gap: 6 }}>
      {lines.map((line, i) => {
        const isNum    = /^\d+\./.test(line);
        const isBullet = /^[-*•]/.test(line);
        return (
          <div key={i} style={{
            fontSize: "0.83rem", lineHeight: 1.6, color: isNum ? "var(--c-ink)" : "var(--c-ink-2)",
            fontWeight: isNum ? 600 : 400, paddingLeft: isBullet ? 12 : 0,
            borderLeft: isBullet ? "2px solid var(--c-border)" : "none",
            marginTop: isNum && i > 0 ? 4 : 0,
          }}>
            {line}
          </div>
        );
      })}
    </div>
  );
}

const S = {
  label: {
    fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase" as const,
    letterSpacing: "0.07em", color: "var(--c-ink-3)", marginBottom: 10
  }
};

function Label({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return <div style={{ ...S.label, ...style }}>{children}</div>;
}

// ─── Component ────────────────────────────────────────────────────────────────

interface AIRelationshipCenterProps {
  contactName: string;
  workspaceSummary: string | null;
  lastActivityDate: string | null;
  deals: { stage: string; value: number | string; id?: string; title?: string }[];
  followups: { status: string; id?: string; task?: string; due_date?: string; priority?: string }[];
  leadIntelligence?: { industry?: string; company_summary?: string; buying_signals?: string[]; recommended_outreach_angle?: string; suggested_first_call_opener?: string };
}

export default function AIRelationshipCenter({
  contactName,
  workspaceSummary,
  lastActivityDate,
  deals,
  followups,
  leadIntelligence
}: AIRelationshipCenterProps) {
  const [analysis, setAnalysis] = useState<string | null>(null);
  const [loadingScore, setLoadingScore] = useState(true);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout>;

    function fetchScore() {
      getRelationshipScore(contactName)
        .then((data) => {
          if (cancelled) return;
          if (data.ai_status === "reconciling") {
            setLoadingScore(true);
            timeoutId = setTimeout(fetchScore, 3000);
          } else {
            setAnalysis(data.analysis ?? null);
            setLoadingScore(false);
          }
        })
        .catch(() => {
          if (cancelled) return;
          setLoadingScore(false);
        });
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoadingScore(true);
    fetchScore();
    return () => { cancelled = true; clearTimeout(timeoutId); };
  }, [contactName]);

  function formatLastActivity(iso: string | null): string {
    if (!iso) return "No activity";
    const d = new Date(iso);
    const diffDays = Math.floor((now - d.getTime()) / 86400000);
    if (diffDays === 0) return "Today";
    if (diffDays === 1) return "Yesterday";
    if (diffDays < 7)  return `${diffDays} days ago`;
    if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`;
    return fmtShortDate(iso);
  }

  // Parse Relationship Score payload
  const rawScore     = analysis ? extractField(analysis, "Relationship Score") : "";
  const score        = parseScore(rawScore);
  const trend        = analysis ? extractField(analysis, "Trend") : "";
  
  // Qualification metrics
  const budget       = analysis ? extractField(analysis, "Budget") : "";
  const urgency      = analysis ? extractField(analysis, "Urgency") : "";
  const timeline     = analysis ? extractField(analysis, "Timeline") : "";
  const closeProb    = analysis ? extractField(analysis, "Close Probability") : "";
  const buyingIntent = analysis ? extractField(analysis, "Buying Intent") : "";

  // Parse Workspace Summary payload
  const risks        = workspaceSummary ? extractSectionResilient(workspaceSummary, "Risks", "**4.") : "";
  const opportunities = workspaceSummary ? extractSectionResilient(workspaceSummary, "Opportunities", "**5.") : "";
  const nextAction   = workspaceSummary ? extractSectionResilient(workspaceSummary, "Recommended Next Action", "**6.") : "";
  const inaction     = workspaceSummary ? extractSectionResilient(workspaceSummary, "What happens if I do nothing?", "**7.") : "";
  const painPoints   = workspaceSummary ? extractSectionResilient(workspaceSummary, "Pain Points", "**8.") : "";
  const budgetSignals= workspaceSummary ? extractSectionResilient(workspaceSummary, "Budget Signals") : "";

  // Derived counts
  const openFollowups = followups.filter(f => f.status === "open");
  const openDeals = deals.filter(d => !["won", "lost"].includes(d.stage));
  const totalDealValue = openDeals.reduce((s, d) => s + Number(d.value || 0), 0);

  const trendColor = trend.toLowerCase().includes("improv") ? "var(--c-green)" : 
                     trend.toLowerCase().includes("declin") ? "var(--c-red)" : "var(--c-amber)";

  if (loadingScore || workspaceSummary === null) {
    return (
      <div className="card animate-pulse bg-zinc-800/40" style={{ borderColor: "var(--c-border)", padding: "24px" }}>
        <Label style={{ color: "var(--c-ink-2)" }}>AI Relationship Center</Label>
        <p style={{ fontSize: "0.85rem", color: "var(--c-ink-3)", marginTop: 8 }}>
          Generating holistic relationship intelligence...
        </p>
      </div>
    );
  }

  return (
    <div className="card fade-in" style={{ padding: "24px", marginBottom: 24, background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: "var(--r-lg)", boxShadow: "var(--s-md)" }}>
      
      {/* ── Header ── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 24 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: "1.4rem", fontWeight: 800, color: "var(--c-ink)", letterSpacing: "-0.03em" }}>
            Relationship Center
          </h2>
          <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--c-ink-3)", marginTop: 4 }}>
            Unified intelligence and strategy for {contactName}
          </p>
        </div>
      </div>

      {/* ── 4 Quadrant Grid ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 20 }}>
        
        {/* Q1: Health */}
        <div style={{ background: "var(--c-bg)", padding: 16, borderRadius: "var(--r-md)", border: "1px solid var(--c-border)" }}>
          <Label style={{ color: "var(--c-ink)" }}>1. How healthy is this relationship?</Label>
          <div style={{ display: "flex", gap: 16, alignItems: "center", marginTop: 12 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", marginBottom: 4 }}>Score</div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
                <span style={{ fontSize: "2.2rem", fontWeight: 800, color: score !== null ? scoreColor(score) : "var(--c-ink-3)", lineHeight: 1 }}>
                  {score !== null ? score : "--"}
                </span>
                <span style={{ fontSize: "0.85rem", color: "var(--c-ink-3)" }}>/100</span>
              </div>
            </div>
            <div style={{ width: 1, height: 40, background: "var(--c-border)" }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", marginBottom: 4 }}>Trend</div>
              <div style={{ fontSize: "1rem", fontWeight: 600, color: trendColor }}>
                {trend || "Unknown"}
              </div>
            </div>
          </div>
          <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--c-border)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem" }}>
              <span style={{ color: "var(--c-ink-3)" }}>Last interaction</span>
              <span style={{ fontWeight: 600, color: "var(--c-ink)" }}>{formatLastActivity(lastActivityDate)}</span>
            </div>
          </div>
        </div>

        {/* Q2: Blockers */}
        <div style={{ background: "var(--c-bg)", padding: 16, borderRadius: "var(--r-md)", border: "1px solid var(--c-border)" }}>
          <Label style={{ color: "var(--c-red)" }}>2. What is blocking the deal?</Label>
          <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
            <div style={{ background: "var(--c-surface)", padding: "6px 10px", borderRadius: "var(--r-sm)", border: "1px solid var(--c-border)", flex: 1 }}>
              <div style={{ fontSize: "0.7rem", color: "var(--c-ink-3)" }}>Open Deals</div>
              <div style={{ fontSize: "0.9rem", fontWeight: 700, color: "var(--c-ink)" }}>
                {openDeals.length} <span style={{ fontSize: "0.75rem", fontWeight: 400, color: "var(--c-ink-3)" }}>(${totalDealValue.toLocaleString()})</span>
              </div>
            </div>
            <div style={{ background: "var(--c-surface)", padding: "6px 10px", borderRadius: "var(--r-sm)", border: "1px solid var(--c-border)", flex: 1 }}>
              <div style={{ fontSize: "0.7rem", color: "var(--c-ink-3)" }}>Open Follow-ups</div>
              <div style={{ fontSize: "0.9rem", fontWeight: 700, color: openFollowups.length > 0 ? "var(--c-amber)" : "var(--c-ink)" }}>
                {openFollowups.length}
              </div>
            </div>
          </div>
          <div style={{ fontSize: "0.8rem", color: "var(--c-ink-2)", lineHeight: 1.5, maxHeight: 100, overflowY: "auto" }}>
             {risks ? <FormattedText text={risks} /> : <p style={{ fontStyle: "italic", margin: 0 }}>No critical blockers identified.</p>}
          </div>
        </div>

        {/* Q3: Next Steps */}
        <div style={{ background: "var(--c-amber-bg)", padding: 16, borderRadius: "var(--r-md)", border: "1px solid #FDE68A" }}>
          <Label style={{ color: "#B45309" }}>3. What should I do next?</Label>
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "#92400E", marginBottom: 4 }}>Recommended Action</div>
            <div style={{ fontSize: "0.85rem", color: "#78350F", lineHeight: 1.5 }}>
              {nextAction ? <FormattedText text={nextAction} /> : "Gather more context."}
            </div>
          </div>
          {opportunities && (
            <div style={{ paddingTop: 12, borderTop: "1px solid #FDE68A" }}>
              <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "#92400E", marginBottom: 4 }}>Opportunities</div>
              <div style={{ fontSize: "0.8rem", color: "#78350F", lineHeight: 1.5 }}>
                <FormattedText text={opportunities} />
              </div>
            </div>
          )}
        </div>

        {/* Q4: Inaction */}
        <div style={{ background: "var(--c-subtle)", padding: 16, borderRadius: "var(--r-md)", border: "1px solid var(--c-border)" }}>
          <Label style={{ color: "var(--c-ink-2)" }}>4. What happens if I do nothing?</Label>
          <div style={{ fontSize: "0.85rem", color: "var(--c-ink-2)", lineHeight: 1.6 }}>
            {inaction ? <FormattedText text={inaction} /> : "No immediate consequence identified, but momentum may fade."}
          </div>
        </div>
      </div>

      {/* Q5: Qualification */}
      <div style={{ background: "var(--c-bg)", padding: 16, borderRadius: "var(--r-md)", border: "1px solid var(--c-border)", marginTop: 20 }}>
        <Label style={{ color: "var(--c-ink)" }}>5. Lead Qualification Summary</Label>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 16, marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", marginBottom: 4 }}>Budget</div>
            <div style={{ fontSize: "0.9rem", fontWeight: 600, color: "var(--c-ink)" }}>{budget || "--"}</div>
          </div>
          <div>
            <div style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", marginBottom: 4 }}>Urgency</div>
            <div style={{ fontSize: "0.9rem", fontWeight: 600, color: "var(--c-ink)" }}>{urgency || "--"}</div>
          </div>
          <div>
            <div style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", marginBottom: 4 }}>Timeline</div>
            <div style={{ fontSize: "0.9rem", fontWeight: 600, color: "var(--c-ink)" }}>{timeline || "--"}</div>
          </div>
          <div>
            <div style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", marginBottom: 4 }}>Close Probability</div>
            <div style={{ fontSize: "0.9rem", fontWeight: 600, color: "var(--c-ink)" }}>{closeProb || "--"}</div>
          </div>
          <div>
            <div style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", marginBottom: 4 }}>Buying Intent</div>
            <div style={{ fontSize: "0.9rem", fontWeight: 600, color: "var(--c-ink)" }}>{buyingIntent || "--"}</div>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16, paddingTop: 16, borderTop: "1px solid var(--c-border)" }}>
          <div>
            <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--c-ink)", marginBottom: 4 }}>Pain Points</div>
            <div style={{ fontSize: "0.85rem", color: "var(--c-ink-2)", lineHeight: 1.5 }}>
              {painPoints ? <FormattedText text={painPoints} /> : "--"}
            </div>
          </div>
          <div>
            <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--c-ink)", marginBottom: 4 }}>Budget Signals</div>
            <div style={{ fontSize: "0.85rem", color: "var(--c-ink-2)", lineHeight: 1.5 }}>
              {budgetSignals ? <FormattedText text={budgetSignals} /> : "--"}
            </div>
          </div>
        </div>
      </div>

      {/* Q6: Strategic Intelligence */}
      {leadIntelligence && (
        <div style={{ background: "var(--c-bg)", padding: 16, borderRadius: "var(--r-md)", border: "1px solid var(--c-border)", marginTop: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <Label style={{ color: "var(--c-ink)", marginBottom: 0 }}>6. Strategic Intelligence</Label>
            {leadIntelligence.industry && (
              <span className="badge badge-neutral" style={{ fontSize: "0.7rem", fontWeight: 600 }}>
                {leadIntelligence.industry}
              </span>
            )}
          </div>
          
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 20 }}>
            <div>
              <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--c-ink)", marginBottom: 4 }}>Company Overview</div>
              <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--c-ink-2)", lineHeight: 1.5 }}>
                {leadIntelligence.company_summary || <span style={{ color: "var(--c-ink-3)", fontStyle: "italic" }}>No summary available.</span>}
              </p>
            </div>
            
            <div>
              <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--c-ink)", marginBottom: 4 }}>Buying Signals (AI Extracted)</div>
              {(leadIntelligence.buying_signals?.length ?? 0) > 0 ? (
                <ul style={{ margin: 0, paddingLeft: 16, fontSize: "0.85rem", color: "var(--c-ink-2)" }}>
                  {leadIntelligence.buying_signals?.map((s: string, i: number) => <li key={i} style={{ color: "var(--c-green)", marginBottom: 4 }}>{s}</li>)}
                </ul>
              ) : (
                <div style={{ fontSize: "0.85rem", color: "var(--c-ink-3)", fontStyle: "italic" }}>None identified</div>
              )}
            </div>

            <div>
              <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--c-ink)", marginBottom: 4 }}>Recommended Angle</div>
              <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--c-ink-2)", lineHeight: 1.5 }}>
                {leadIntelligence.recommended_outreach_angle || <span style={{ color: "var(--c-ink-3)", fontStyle: "italic" }}>Not available</span>}
              </p>
            </div>

            <div>
              <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--c-ink)", marginBottom: 4 }}>First Call Opener</div>
              <div style={{ 
                background: "var(--c-surface)", border: "1px solid var(--c-border)", borderLeft: "3px solid var(--c-blue)",
                padding: "8px 12px", borderRadius: "0 var(--r-sm) var(--r-sm) 0",
                fontSize: "0.85rem", color: "var(--c-ink)", fontStyle: "italic"
              }}>
                "{leadIntelligence.suggested_first_call_opener || "Hi, I'm reaching out because..."}"
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
