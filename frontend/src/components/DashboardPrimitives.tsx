import { Link } from "react-router-dom";

export function Skel({ w = "100%", h = 12 }: { w?: string | number; h?: number }) {
  return <div className="skel" style={{ width: w, height: h }} aria-hidden />;
}

export function SectionHeader({ label, count, to, integrity }: { label: string; count?: number; to?: string; integrity?: IntegrityType }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
      <span style={{
        fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase",
        letterSpacing: "0.07em", color: "var(--c-ink-3)",
      }}>
        {label}
      </span>
      {integrity && <IntegrityBadge type={integrity} />}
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

export function UrgencyDot({ urgency }: { urgency: "critical" | "high" | "normal" }) {
  const color = urgency === "critical" ? "var(--c-red)" : urgency === "high" ? "var(--c-amber)" : "var(--c-ink-3)";
  return (
    <div style={{
      width: 7, height: 7, borderRadius: "50%",
      background: color, flexShrink: 0, marginTop: 6,
    }} />
  );
}

export function BackendOfflineCard({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="card" style={{ marginBottom: 16, textAlign: "center", padding: "32px 16px" }}>
      <div style={{ fontSize: "2rem", marginBottom: 8 }}>🔌</div>
      <h3 style={{ margin: "0 0 8px", color: "var(--c-ink)" }}>Intelligence Engine Offline</h3>
      <p style={{ margin: 0, color: "var(--c-ink-2)", fontSize: "0.85rem", lineHeight: 1.5 }}>
        Your CRM is still available.<br/>We'll reconnect automatically.
      </p>
      {onRetry && (
        <button className="btn btn-primary btn-sm" style={{ marginTop: 16 }} onClick={onRetry}>
          Retry Connection
        </button>
      )}
    </div>
  );
}

export function OfflinePlaceholder({ onRetry }: { onRetry?: () => void }) {
  return (
    <div style={{ padding: "16px", background: "var(--c-subtle)", borderRadius: "var(--r-md)", border: "1px solid var(--c-border)", textAlign: "center" }}>
      <div style={{ fontSize: "1.2rem", marginBottom: 4 }}>🔌</div>
      <div style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--c-ink)", marginBottom: 4 }}>Intelligence Engine Offline</div>
      <p style={{ margin: 0, fontSize: "0.75rem", color: "var(--c-ink-2)", marginBottom: 8, lineHeight: 1.4 }}>
        Your CRM is still available.<br/>We'll reconnect automatically.
      </p>
      {onRetry && (
        <button className="btn btn-xs" onClick={onRetry}>Retry</button>
      )}
    </div>
  );
}

export type IntegrityType = "real" | "generated" | "estimated" | "demo";

export function IntegrityBadge({ type }: { type: IntegrityType }) {
  if (type === "real") return null;

  const configs = {
    real: { label: "Real Data", color: "var(--c-green)", bg: "var(--c-green-bg, #DCFCE7)" },
    generated: { label: "Generated Insight", color: "var(--c-purple, #7E22CE)", bg: "var(--c-purple-bg, #F3E8FF)" },
    estimated: { label: "Estimated Projection", color: "var(--c-amber, #D97706)", bg: "var(--c-amber-bg, #FEF3C7)" },
    demo: { label: "Demo Content", color: "var(--c-ink-3)", bg: "var(--c-muted)" }
  };
  const config = configs[type];

  return (
    <span style={{ 
      background: config.bg, color: config.color, padding: "2px 6px", 
      borderRadius: 4, fontSize: "0.6rem", textTransform: "uppercase", 
      fontWeight: 700 
    }} title={`This data is classified as ${config.label}.`}>
      {config.label}
    </span>
  );
}
