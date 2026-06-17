import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getPipelineInsights } from "../services/insights";

const SECTIONS = [
  { key: "highest",     label: "Highest Value Opportunity", desc: "Your biggest current opportunity" },
  { key: "attention",   label: "Deals Needing Attention",   desc: "At-risk or stalled deals" },
  { key: "health",      label: "Pipeline Health",           desc: "Overall pipeline assessment" },
  { key: "recommended", label: "Recommended Actions",       desc: "What to do next" },
];

function extractSection(text: string, idx: number): string {
  const section = SECTIONS[idx];
  const nextSection = idx + 1 < SECTIONS.length ? SECTIONS[idx + 1] : null;
  const n = idx + 1;
  const nextN = n + 1;

  // Approach 1: Numbered headers like "**1. Label**" or "1. Label"
  const sr = new RegExp(`(?:^|\\n)\\s*\\**${n}[.)][^\\n]*`, "i");
  const er = nextSection ? new RegExp(`(?:^|\\n)\\s*\\**${nextN}[.)][^\\n]*`, "i") : null;
  let sm = sr.exec(text);

  // Approach 2: Label-based matching (fallback if numbers are dropped)
  if (!sm) {
    const labelRe = new RegExp(`(?:^|\\n)\\s*(?:\\d+\\.\\s*)?\\**${section.label.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}\\**\\s*:?\\s*\\n`, "i");
    sm = labelRe.exec(text);
  }

  if (!sm) return "";

  const from = sm.index + sm[0].length;
  const rem = text.slice(from);

  if (er) {
    let em = er.exec(text.slice(sm.index + 1));
    if (!em && nextSection) {
      const endLabelRe = new RegExp(`(?:^|\\n)\\s*(?:\\d+\\.\\s*)?\\**${nextSection.label.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}\\**\\s*:?\\s*\\n`, "i");
      em = endLabelRe.exec(text.slice(sm.index + 1));
    }
    if (em) return rem.slice(0, em.index).replace(/\\*\\*/g, "").trim();
  }

  return rem.replace(/\\*\\*/g, "").trim();
}

function SkeletonCard() {
  return (
    <div className="insight-card">
      <div className="skel" style={{ width:"30%",height:10 }} />
      <div className="skel" style={{ width:"55%",height:18,marginTop:6 }} />
      <div style={{ display:"grid",gap:8,marginTop:12 }}>
        {[100,82,90,68].map((w,i) => (
          <div key={i} className="skel" style={{ width:`${w}%`,height:11 }} />
        ))}
      </div>
    </div>
  );
}

function InsightCard({ section, content }: { section: typeof SECTIONS[0]; content: string }) {
  const lines = content.split("\n").map(l => l.replace(/\*\*/g,"").trim()).filter(Boolean);

  return (
    <div className="insight-card fade-in">
      <div className="insight-card-label">{section.desc}</div>
      <div className="insight-card-title">{section.label}</div>
      <hr className="divider" style={{ margin:"4px 0 12px" }} />
      {lines.length === 0 ? (
        <p style={{ fontSize:"0.83rem",color:"var(--c-ink-3)",fontStyle:"italic",margin:0 }}>No data available.</p>
      ) : (
        <div style={{ display:"grid",gap:7 }}>
          {lines.map((line, i) => {
            const isBullet  = /^[-*•]/.test(line);
            const isNum     = /^\d+\./.test(line);
            return (
              <div key={i} style={{
                fontSize:"0.83rem",
                lineHeight:1.7,
                color: isNum ? "var(--c-ink)" : "var(--c-ink-2)",
                fontWeight: isNum ? 600 : 400,
                paddingLeft: isBullet ? 14 : 0,
                borderLeft: isBullet ? "2px solid var(--c-border)" : "none",
                marginTop: isNum && i > 0 ? 6 : 0,
              }}>
                {line}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function Insights() {
  const [insights, setInsights] = useState<string|null>(null);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState<string|null>(null);

  async function load() {
    setLoading(true); setError(null);
    try {
      const d = await getPipelineInsights();
      if (d.error) { setError(d.error); return; }
      setInsights(d.pipeline_insights ?? null);
    } catch(error:unknown) {
      const err = error as { response?: { data?: { detail?: string, error?: string }, status?: number }, code?: string, message?: string };
      const detail = err?.response?.data?.detail ?? err?.response?.data?.error ?? null;
      const status = err?.response?.status;
      if (status === 429) setError("Rate limit reached. Wait a moment and retry.");
      else if (status === 503) setError(detail ?? "AI temporarily unavailable.");
      else if (err?.code === "ERR_NETWORK") setError("Cannot reach backend. Is main_v3.py running?");
      else setError(detail ?? err?.message ?? "Failed to load insights");
    } finally { setLoading(false); }
  }

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, []);

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">Pipeline Insights</h1>
        <p className="page-desc">AI-generated analysis of your sales pipeline</p>
      </div>

      {/* Loading */}
      {loading && (
        <div className="grid-auto">
          {SECTIONS.map(s => <SkeletonCard key={s.key} />)}
        </div>
      )}

      {/* Empty State / Error */}
      {!loading && error && error !== "No deals found" && (
        <div className="error-box">
          <span>{error === "Backend Offline" || error?.includes("fetch") || error?.includes("network") ? "Intelligence Engine Offline. Your CRM is still available." : "Intelligence Engine Error: Please try again."}</span>
          <button className="btn btn-xs btn-danger" onClick={load}>Retry</button>
        </div>
      )}

      {!loading && error === "No deals found" && (
        <>
          <div style={{ position: "relative", marginBottom: 16 }}>
            <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(255,255,255,0.3)", zIndex: 10, backdropFilter: "blur(1px)", pointerEvents: "none" }}>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
                <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--c-ink-3)", textTransform: "uppercase", letterSpacing: "0.05em", background: "white", padding: "4px 12px", borderRadius: 999, border: "1px solid var(--c-border)", boxShadow: "var(--s-sm)" }}>Demo Mode</span>
              </div>
            </div>
            <div className="grid-auto" style={{ opacity: 0.6 }}>
              <InsightCard section={SECTIONS[0]} content={"1. **Stark Industries Enterprise Contract**\nThis deal has the highest value potential but requires immediate attention due to a stalled negotiation phase."} />
              <InsightCard section={SECTIONS[1]} content={"- **Wayne Enterprises**: No contact in 14 days.\n- **Acme Corp**: Missing key decision maker contact info."} />
              <InsightCard section={SECTIONS[2]} content={"Your pipeline is healthy with a strong distribution of early-stage leads, but deal velocity is slowing down at the negotiation stage."} />
              <InsightCard section={SECTIONS[3]} content={"- Schedule a demo with Bruce Wayne.\n- Send pricing proposal to Tony Stark.\n- Log your recent meetings to keep the AI context updated."} />
            </div>
          </div>
          <div className="card" style={{ textAlign: "center", padding: "24px", background: "var(--c-subtle)", border: "1px solid var(--c-border)", borderRadius: "var(--r-md)" }}>
            <div style={{ fontSize: "1.5rem", marginBottom: 8 }}>✨</div>
            <div style={{ fontSize: "1rem", fontWeight: 700, color: "var(--c-ink)" }}>Unlock AI Insights</div>
            <p style={{ fontSize: "0.85rem", color: "var(--c-ink-2)", marginTop: 4, marginBottom: 16 }}>Add active deals to your pipeline to unlock real AI-generated insights, relationship timelines, and follow-up recommendations.</p>
            <Link to="/pipeline" className="btn btn-primary">Go to Pipeline</Link>
          </div>
        </>
      )}

      {/* Cards */}
      {!loading && !error && insights && (
        <div className="grid-auto">
          {SECTIONS.map((s,i) => (
            <InsightCard key={s.key} section={s} content={extractSection(insights, i)} />
          ))}
        </div>
      )}
    </div>
  );
}
