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
      {!loading && error && (
        error === "No deals found" ? (
          <div className="empty" style={{ padding: "40px" }}>
            <div className="empty-icon" style={{ fontSize: "2rem" }}>✨</div>
            <div className="empty-title">Unlock AI Insights</div>
            <p className="empty-desc">Add active deals to your pipeline to unlock AI-generated insights and recommendations.</p>
            <Link to="/pipeline" className="btn btn-primary" style={{ marginTop: 12 }}>Go to Pipeline</Link>
          </div>
        ) : (
          <div className="error-box">
            <span>{error}</span>
            <button className="btn btn-xs btn-danger" onClick={load}>Retry</button>
          </div>
        )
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
