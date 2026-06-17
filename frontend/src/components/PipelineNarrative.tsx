import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { getPipelineInsights } from "../services/dashboard";
import { OfflinePlaceholder, Skel, SectionHeader, IntegrityBadge } from "./DashboardPrimitives";
import { STAGE_LABEL, insightSection } from "../lib/dashboard-utils";
import type { Deal } from "../lib/dashboard-utils";

export function AIPipelineSignal() {
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const d = await getPipelineInsights();
      if (d.error) { setError(d.error); return; }
      setText(d.pipeline_insights ?? null);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } }, message?: string };
      setError(e?.response?.data?.detail ?? e?.message ?? "Failed");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { 
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(); 
  }, []);

  const recommended = text ? insightSection(text, 4) : null;
  const health      = text ? insightSection(text, 3) : null;

  return (
    <div className="card">
      <SectionHeader label="Recommended Actions" integrity="generated" />

      {loading && (
        <div style={{ display: "grid", gap: 8 }}>
          {[90, 75, 82, 60].map((w, i) => <Skel key={i} w={`${w}%`} h={11} />)}
        </div>
      )}

      {!loading && error === "Backend Offline" && <OfflinePlaceholder onRetry={load} />}
      {!loading && error && error !== "Backend Offline" && (
        <div className="error-box">
          <span style={{ fontSize: "0.78rem" }}>{error === "No deals found" ? "Add deals to generate recommendations." : error}</span>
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

export function PipelinePulse({ contacts, deals, followups, loading }: {
  contacts: string[]; deals: Deal[]; followups: { status: string; due_date: string }[]; loading: boolean;
}) {
  const openDeals     = deals.filter(d => !["won", "lost"].includes(d.stage)).length;
  const openFollowups = followups.filter(f => f.status === "open").length;
  const pipelineVal   = deals.reduce((s, d) => s + Number(d.value || 0), 0);
  const overdue       = followups.filter(f => f.status === "open" && new Date(f.due_date).getTime() < new Date().getTime()).length;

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
                marginBottom: 6, display: "flex", justifyContent: "space-between", alignItems: "center"
              }}>
                <span>{m.label}</span>
                <IntegrityBadge type="real" />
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

export function PipelineFunnel({ deals }: { deals: Deal[] }) {
  const STAGES = ["lead", "qualified", "demo", "proposal", "negotiation", "won"] as const;
  
  const stats = STAGES.map((stage, idx) => {
    const count = deals.filter(d => STAGES.indexOf(d.stage as typeof STAGES[number]) >= idx).length;
    const value = deals.filter(d => STAGES.indexOf(d.stage as typeof STAGES[number]) >= idx).reduce((acc, d) => acc + Number(d.value), 0);
    return { stage, count, value };
  });

  const maxCount = Math.max(...stats.map(s => s.count), 1);
  const isEmpty = deals.length === 0;

  return (
    <div className="card">
      <SectionHeader label="Pipeline Conversion Funnel" integrity={isEmpty ? "demo" : "real"} />
      <p style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", marginBottom: 16 }}>
        Cumulative volume throughput per stage.
      </p>

      {isEmpty ? (
        <div style={{ position: "relative", padding: "10px 0" }}>
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(255,255,255,0.6)", zIndex: 10, backdropFilter: "blur(1px)" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--c-ink-3)", textTransform: "uppercase", letterSpacing: "0.05em", background: "white", padding: "4px 12px", borderRadius: 999, border: "1px solid var(--c-border)", boxShadow: "var(--s-sm)" }}>Demo Mode</span>
          </div>
          <div style={{ display: "grid", gap: 12, opacity: 0.5 }}>
            {[ { stage: "Lead", count: 12, value: 120000 }, { stage: "Qualified", count: 8, value: 80000 }, { stage: "Demo", count: 5, value: 50000 }, { stage: "Proposal", count: 3, value: 30000 }, { stage: "Negotiation", count: 2, value: 20000 }, { stage: "Won", count: 1, value: 10000 } ].map((stat, idx, arr) => {
              const widthPct = (stat.count / 12) * 100;
              return (
                <div key={stat.stage} style={{ position: "relative" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", marginBottom: 4 }}>
                    <span style={{ fontWeight: 600, color: "var(--c-ink)" }}>{stat.stage}</span>
                    <span style={{ color: "var(--c-ink-3)", fontVariantNumeric: "tabular-nums" }}>{stat.count} deals (${stat.value.toLocaleString()})</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div style={{ flex: 1, background: "var(--c-muted)", height: 24, borderRadius: 4, overflow: "hidden" }}>
                      <div style={{ width: `${widthPct}%`, height: "100%", background: idx === 5 ? "var(--c-green)" : "var(--c-blue)" }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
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
      )}
    </div>
  );
}

export function PipelineMomentumStrip({ deals }: { deals: Deal[] }) {
  const STAGES = ["lead", "qualified", "demo", "proposal", "negotiation", "won"] as const;
  
  const stageValues = STAGES.reduce((acc, stage) => {
    acc[stage] = deals.filter(d => d.stage === stage).reduce((sum, d) => sum + Number(d.value || 0), 0);
    return acc;
  }, {} as Record<string, number>);

  const totalPipelineValue = Object.values(stageValues).reduce((a, b) => a + b, 0);

  const isEmpty = totalPipelineValue === 0;

  const colorMap: Record<string, string> = {
    lead: "#9CA3AF",
    qualified: "#60A5FA",
    demo: "#3B82F6",
    proposal: "#FBBF24",
    negotiation: "#F59E0B",
    won: "#10B981"
  };

  return (
    <div className="card" style={{ padding: "16px 0", overflow: "hidden" }}>
      <div style={{ padding: "0 24px", marginBottom: 12 }}>
        <SectionHeader label="Pipeline Momentum" integrity="real" />
      </div>
      <div style={{ padding: "0 24px", display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 16 }}>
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
        {isEmpty ? (
          <>
            <div style={{ flex: 1, background: "var(--c-bg)", borderRadius: 4, opacity: 0.5 }} />
            <div style={{ flex: 2, background: "var(--c-bg)", borderRadius: 4, opacity: 0.5 }} />
            <div style={{ flex: 1.5, background: "var(--c-bg)", borderRadius: 4, opacity: 0.5 }} />
            <div style={{ flex: 3, background: "var(--c-bg)", borderRadius: 4, opacity: 0.5 }} />
          </>
        ) : (
          STAGES.map((stage) => {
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
          })
        )}
      </div>
      
      {!isEmpty && (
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
      )}
    </div>
  );
}
