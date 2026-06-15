import React from "react";

interface LeadIntelligenceData {
  company_summary?: string;
  industry?: string;
  key_pain_points?: string[];
  buying_signals?: string[];
  relationship_status?: string;
  recommended_outreach_angle?: string;
  suggested_first_call_opener?: string;
}

interface LeadIntelligenceProps {
  data: LeadIntelligenceData | null;
  loading: boolean;
}

const S = {
  label: {
    fontSize: "0.68rem",
    fontWeight: 700,
    textTransform: "uppercase" as const,
    letterSpacing: "0.07em",
    color: "var(--c-ink-3)",
    marginBottom: 8,
  },
  valueText: {
    fontSize: "0.85rem",
    color: "var(--c-ink-2)",
    lineHeight: 1.5,
  },
  card: {
    background: "var(--c-bg)",
    padding: 16,
    borderRadius: "var(--r-md)",
    border: "1px solid var(--c-border)",
    display: "flex",
    flexDirection: "column" as const,
    gap: 8,
  }
};

function Label({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return <div style={{ ...S.label, ...style }}>{children}</div>;
}

export default function LeadIntelligence({ data, loading }: LeadIntelligenceProps) {
  if (loading) {
    return (
      <div className="card animate-pulse bg-zinc-800/40" style={{ borderColor: "var(--c-border)", padding: "24px", marginBottom: 24 }}>
        <Label style={{ color: "var(--c-ink-2)" }}>AI Lead Intelligence</Label>
        <p style={{ fontSize: "0.85rem", color: "var(--c-ink-3)", marginTop: 8 }}>
          Generating live intelligence profile...
        </p>
      </div>
    );
  }

  if (!data) {
    return null; // Don't render anything if no intelligence is available yet.
  }

  return (
    <div className="card fade-in" style={{ padding: "24px", marginBottom: 24, background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: "var(--r-lg)", boxShadow: "var(--s-md)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 20 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 800, color: "var(--c-ink)", letterSpacing: "-0.03em" }}>
            Lead Intelligence Profile
          </h2>
          <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--c-ink-3)", marginTop: 2 }}>
            Living intelligence derived from your customer interactions
          </p>
        </div>
        {data.relationship_status && (
          <div style={{ background: "var(--c-primary-soft, #EEF2FF)", padding: "4px 10px", borderRadius: "var(--r-sm)", border: "1px solid var(--c-primary)", color: "var(--c-primary-dark, #3730A3)", fontSize: "0.75rem", fontWeight: 600 }}>
            Status: {data.relationship_status}
          </div>
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
        
        {/* Company Overview */}
        <div style={S.card}>
          <Label>Company Overview</Label>
          <div style={{ marginBottom: 8 }}>
            <span style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", marginRight: 6 }}>Industry:</span>
            <strong style={{ fontSize: "0.8rem", color: "var(--c-ink)", background: "var(--c-border)", padding: "2px 6px", borderRadius: 4 }}>
              {data.industry || "Unknown"}
            </strong>
          </div>
          <p style={{ margin: 0, ...S.valueText }}>
            {data.company_summary || <span style={{ color: "var(--c-ink-3)", fontStyle: "italic" }}>No summary available.</span>}
          </p>
        </div>

        {/* Signals & Pain Points */}
        <div style={S.card}>
          <Label style={{ color: "var(--c-amber)" }}>Signals & Pain Points</Label>
          
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", marginBottom: 4, fontWeight: 600 }}>Key Pain Points</div>
            {data.key_pain_points && data.key_pain_points.length > 0 ? (
              <ul style={{ margin: 0, paddingLeft: 16, ...S.valueText }}>
                {data.key_pain_points.map((p, i) => <li key={i} style={{ marginBottom: 4 }}>{p}</li>)}
              </ul>
            ) : (
              <span style={{ color: "var(--c-ink-3)", fontSize: "0.8rem", fontStyle: "italic" }}>None identified</span>
            )}
          </div>

          <div>
            <div style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", marginBottom: 4, fontWeight: 600 }}>Buying Signals</div>
            {data.buying_signals && data.buying_signals.length > 0 ? (
              <ul style={{ margin: 0, paddingLeft: 16, ...S.valueText }}>
                {data.buying_signals.map((s, i) => <li key={i} style={{ marginBottom: 4, color: "var(--c-green)" }}>{s}</li>)}
              </ul>
            ) : (
              <span style={{ color: "var(--c-ink-3)", fontSize: "0.8rem", fontStyle: "italic" }}>None identified</span>
            )}
          </div>
        </div>

        {/* Strategy & Outreach */}
        <div style={S.card}>
          <Label style={{ color: "var(--c-blue)" }}>Strategy & Outreach</Label>
          
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", marginBottom: 4, fontWeight: 600 }}>Recommended Angle</div>
            <p style={{ margin: 0, ...S.valueText }}>
              {data.recommended_outreach_angle || <span style={{ color: "var(--c-ink-3)", fontStyle: "italic" }}>Not available</span>}
            </p>
          </div>

          <div>
            <div style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", marginBottom: 4, fontWeight: 600 }}>First Call Opener</div>
            <div style={{ 
              background: "var(--c-surface)", 
              border: "1px solid var(--c-border)", 
              borderLeft: "3px solid var(--c-blue)",
              padding: "8px 12px", 
              borderRadius: "0 var(--r-sm) var(--r-sm) 0",
              fontSize: "0.82rem",
              color: "var(--c-ink)",
              fontStyle: "italic"
            }}>
              "{data.suggested_first_call_opener || "Hi, I'm reaching out because..."}"
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
