import { useEffect, useState, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Deal, Followup } from "../lib/dashboard-utils";
import { SectionHeader, Skel } from "./DashboardPrimitives";
import { parseScore, scoreColor } from "../lib/dashboard-utils";
import { getRelationshipScore } from "../services/dashboard";

// ──────────────────────────────────────────────────────────────────────────────
// 1. Relationship Health Gauge
// ──────────────────────────────────────────────────────────────────────────────

export function RelationshipHealthGauge({ score, loading, label = "Health Score" }: { score: number | null; loading: boolean; label?: string }) {
  // SVG Half Circle
  const radius = 50;
  const strokeWidth = 12;
  const normalizedRadius = radius - strokeWidth * 2;
  const circumference = normalizedRadius * Math.PI;

  const scorePercentage = score !== null ? score : 0;
  const strokeDashoffset = circumference - (scorePercentage / 100) * circumference;

  const color = score === null ? "var(--c-border)" : scoreColor(score);

  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "20px 16px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
        <div style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--c-ink-3)" }}>
          {label}
        </div>
        <div style={{ fontSize: "0.6rem", background: "var(--c-purple-bg, #F3E8FF)", color: "var(--c-purple, #7E22CE)", padding: "2px 6px", borderRadius: 4, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }} title="This metric is synthesized by Artificial Intelligence.">
          Generated Insight
        </div>
      </div>
      
      {loading ? (
        <Skel w={100} h={50} />
      ) : (
        <div style={{ position: "relative", width: 120, height: 70, overflow: "hidden" }}>
          <svg height={120} width={120} style={{ position: "absolute", bottom: 0 }}>
            {/* Background Arch */}
            <path
              d="M 10 110 A 50 50 0 0 1 110 110"
              fill="transparent"
              stroke="var(--c-muted)"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
            />
            {/* Value Arch */}
            {score !== null && (
              <path
                d="M 10 110 A 50 50 0 0 1 110 110"
                fill="transparent"
                stroke={color}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeDasharray={`${circumference} ${circumference}`}
                style={{ strokeDashoffset, transition: "stroke-dashoffset 1s ease-in-out, stroke 0.5s ease" }}
              />
            )}
          </svg>
          <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, textAlign: "center" }}>
            <span style={{ fontSize: "1.8rem", fontWeight: 800, color: "var(--c-ink)", lineHeight: 1 }}>
              {score !== null ? score : "-"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export function AverageRelationshipHealthGauge({ deals, loading }: { deals: Deal[]; loading: boolean }) {
  const [score, setScore] = useState<number | null>(null);
  const [fetching, setFetching] = useState(false);
  const fetched = useRef(false);

  const activeDeals = deals.filter(d => !["won", "lost"].includes(d.stage))
                           .sort((a, b) => Number(b.value) - Number(a.value))
                           .slice(0, 5); // Top 5 active deals

  useEffect(() => {
    if (activeDeals.length === 0 || fetched.current) return;
    fetched.current = true;
    setFetching(true);

    const contacts = Array.from(new Set(activeDeals.map(d => d.contact)));
    const fetchScores = async () => {
      let total = 0;
      let count = 0;
      for (let i = 0; i < contacts.length; i++) {
        try {
          const r = await getRelationshipScore(contacts[i]);
          const val = parseScore(r.analysis ?? "");
          if (val !== null) {
            total += val;
            count++;
          }
        } catch {
          // ignore
        }
      }
      if (count > 0) setScore(Math.round(total / count));
      setFetching(false);
    };
    fetchScores();
  }, [activeDeals]);

  return <RelationshipHealthGauge score={score} loading={loading || fetching} label="Portfolio Health Score" />;
}

// ──────────────────────────────────────────────────────────────────────────────
// 2. Pipeline Overview
// ──────────────────────────────────────────────────────────────────────────────

export function PipelineOverview({ deals, loading }: { deals: Deal[]; loading: boolean }) {
  if (loading) return <div className="card"><Skel h={100} /></div>;

  const stages = [
    { id: "discovery", label: "Discovery", color: "var(--c-blue)" },
    { id: "proposal", label: "Proposal", color: "var(--c-indigo)" },
    { id: "negotiation", label: "Negotiation", color: "var(--c-amber)" },
    { id: "won", label: "Won", color: "var(--c-green)" },
    { id: "lost", label: "Lost", color: "var(--c-red)" },
  ];

  const counts = stages.map(s => ({
    ...s,
    count: deals.filter(d => d.stage === s.id).length
  }));

  const total = deals.length;

  return (
    <div className="card">
      <SectionHeader label="Pipeline Overview" to="/pipeline" />
      <div style={{ display: "flex", width: "100%", height: 12, borderRadius: 999, overflow: "hidden", marginBottom: 16 }}>
        {counts.map(s => s.count > 0 && (
          <div key={s.id} style={{ width: `${(s.count / total) * 100}%`, background: s.color }} title={`${s.label}: ${s.count}`} />
        ))}
        {total === 0 && <div style={{ width: "100%", background: "var(--c-muted)" }} />}
      </div>
      
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        {counts.map(s => (
          <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: s.color }} />
            <span style={{ fontSize: "0.75rem", color: "var(--c-ink-2)", fontWeight: 500 }}>{s.label}</span>
            <span style={{ fontSize: "0.75rem", color: "var(--c-ink)", fontWeight: 700 }}>{s.count}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// 3. CRM Statistics
// ──────────────────────────────────────────────────────────────────────────────

export function CRMStatistics({ contacts, deals, followups, loading }: { contacts: string[]; deals: Deal[]; followups: Followup[]; loading: boolean }) {
  const stats = [
    { label: "Contacts", value: contacts.length },
    { label: "Deals", value: deals.length },
    { label: "Follow-ups", value: followups.length },
  ];

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
      {stats.map(s => (
        <div key={s.label} className="card" style={{ padding: "16px 12px", textAlign: "center" }}>
          <div style={{ fontSize: "0.7rem", fontWeight: 700, textTransform: "uppercase", color: "var(--c-ink-3)", marginBottom: 4 }}>
            {s.label}
          </div>
          <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "var(--c-ink)" }}>
            {loading ? "-" : s.value}
          </div>
        </div>
      ))}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// 4. Revenue Overview
// ──────────────────────────────────────────────────────────────────────────────

export function RevenueOverview({ deals, loading }: { deals: Deal[]; loading: boolean }) {
  const pipelineValue = deals.filter(d => !["won", "lost"].includes(d.stage)).reduce((acc, d) => acc + Number(d.value || 0), 0);
  const wonRevenue = deals.filter(d => d.stage === "won").reduce((acc, d) => acc + Number(d.value || 0), 0);
  
  // Expected revenue: (proposal = 50%, negotiation = 80%, discovery = 10%)
  const expectedRevenue = deals.filter(d => !["won", "lost"].includes(d.stage)).reduce((acc, d) => {
    let prob = 0.1;
    if (d.stage === "proposal") prob = 0.5;
    if (d.stage === "negotiation") prob = 0.8;
    return acc + (Number(d.value || 0) * prob);
  }, 0);

  const fmt = (v: number) => `$${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

  return (
    <div className="card">
      <SectionHeader label="Revenue Overview" />
      <div style={{ display: "grid", gap: 16 }}>
        <div>
          <div style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", fontWeight: 600 }}>Pipeline Value</div>
          <div style={{ fontSize: "1.6rem", fontWeight: 800, color: "var(--c-ink)" }}>{loading ? "-" : fmt(pipelineValue)}</div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div>
            <div style={{ fontSize: "0.7rem", color: "var(--c-ink-3)", fontWeight: 600 }}>Expected</div>
            <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--c-ink-2)" }}>{loading ? "-" : fmt(expectedRevenue)}</div>
            <div style={{ fontSize: "0.6rem", color: "var(--c-ink-3)", fontStyle: "italic", marginTop: 2 }}>*Estimated using stage probabilities</div>
          </div>
          <div>
            <div style={{ fontSize: "0.7rem", color: "var(--c-ink-3)", fontWeight: 600 }}>Won</div>
            <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--c-green)" }}>{loading ? "-" : fmt(wonRevenue)}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// 5. Data Studio Status Card
// ──────────────────────────────────────────────────────────────────────────────

export function DataStudioStatusCard({ totalRecords, loading }: { totalRecords: number; loading: boolean }) {
  return (
    <div className="card" style={{ background: "linear-gradient(135deg, var(--c-ink) 0%, #2a2a2a 100%)", color: "white" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>
        <span style={{ fontSize: "0.75rem", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", color: "rgba(255,255,255,0.9)" }}>
          Data Studio
        </span>
      </div>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: "2rem", fontWeight: 800, lineHeight: 1 }}>{loading ? "-" : totalRecords}</div>
        <div style={{ fontSize: "0.75rem", color: "rgba(255,255,255,0.7)", fontWeight: 500, marginTop: 4 }}>Total CRM Records</div>
      </div>
      <Link
        to="/data-studio"
        style={{
          display: "inline-block", padding: "8px 16px", borderRadius: 6,
          background: "white", color: "var(--c-ink)", fontWeight: 600, fontSize: "0.85rem",
          textDecoration: "none", textAlign: "center", width: "100%"
        }}
      >
        Open Workspace →
      </Link>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// 6. Attention Required Card
// ──────────────────────────────────────────────────────────────────────────────

export function AttentionRequiredCard({ deals, followups, loading }: { deals: Deal[]; followups: Followup[]; loading: boolean }) {
  const navigate = useNavigate();
  
  if (loading) return <div className="card"><Skel h={100} /></div>;

  const overdue = followups.filter(f => f.status === "pending" && new Date(f.due_date) < new Date());
  const atRisk = deals.filter(d => !["won", "lost"].includes(d.stage) && Number(d.value) > 10000); // Simple heuristic for now until we join with relationship score

  return (
    <div className="card" style={{ borderLeft: "4px solid var(--c-red)" }}>
      <SectionHeader label="Attention Required" />
      <div style={{ display: "grid", gap: 12 }}>
        <button 
          onClick={() => navigate("/capture", { state: { tab: "followup" } })}
          style={{ display: "flex", justifyContent: "space-between", background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left" }}
        >
          <span style={{ fontSize: "0.85rem", color: "var(--c-ink-2)", fontWeight: 500 }}>Overdue Followups</span>
          <span style={{ fontSize: "0.85rem", color: overdue.length > 0 ? "var(--c-red)" : "var(--c-ink-3)", fontWeight: 700 }}>
            {overdue.length}
          </span>
        </button>
        <button 
          onClick={() => navigate("/pipeline")}
          style={{ display: "flex", justifyContent: "space-between", background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left" }}
        >
          <span style={{ fontSize: "0.85rem", color: "var(--c-ink-2)", fontWeight: 500 }}>High Value Deals</span>
          <span style={{ fontSize: "0.85rem", color: atRisk.length > 0 ? "var(--c-amber)" : "var(--c-ink-3)", fontWeight: 700 }}>
            {atRisk.length}
          </span>
        </button>
      </div>
    </div>
  );
}
