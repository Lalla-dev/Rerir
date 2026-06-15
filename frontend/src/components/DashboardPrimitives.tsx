import { Link } from "react-router-dom";

export function Skel({ w = "100%", h = 12 }: { w?: string | number; h?: number }) {
  return <div className="skel" style={{ width: w, height: h }} aria-hidden />;
}

export function SectionHeader({ label, count, to }: { label: string; count?: number; to?: string }) {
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

export function UrgencyDot({ urgency }: { urgency: "critical" | "high" | "normal" }) {
  const color = urgency === "critical" ? "var(--c-red)" : urgency === "high" ? "var(--c-amber)" : "var(--c-ink-3)";
  return (
    <div style={{
      width: 7, height: 7, borderRadius: "50%",
      background: color, flexShrink: 0, marginTop: 6,
    }} />
  );
}
