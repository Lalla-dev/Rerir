import { useState } from "react";
import Integrations from "./Integrations";

type Tab = "integrations" | "activity" | "preferences";

export default function Settings() {
  const [tab, setTab] = useState<Tab>("integrations");

  const TABS: { key: Tab; label: string }[] = [
    { key: "integrations", label: "Integrations" },
    { key: "activity", label: "Activity Log" },
    { key: "preferences", label: "Preferences" },
  ];

  return (
    <div style={{ maxWidth: 760, margin: "0 auto" }}>
      <h1 style={{ fontSize: "1.3rem", fontWeight: 700, letterSpacing: "-0.025em", marginBottom: 20 }}>
        Settings
      </h1>

      {/* Tab bar */}
      <div className="v3-filter-group" style={{ marginBottom: 24 }}>
        {TABS.map(t => (
          <button
            key={t.key}
            className={`v3-filter-btn${tab === t.key ? " v3-filter-btn--active" : ""}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Content */}
      {tab === "integrations" && <Integrations />}

      {tab === "activity" && (
        <div className="v3-section__card" style={{ padding: 40, textAlign: "center" }}>
          <p style={{ color: "var(--c-ink-2)", marginBottom: 8, fontSize: "0.88rem" }}>
            Activity Log
          </p>
          <p style={{ color: "var(--c-ink-3)", fontSize: "0.82rem" }}>
            AI actions, dismissed cards, and undo history will appear here.
            This feature is coming soon.
          </p>
        </div>
      )}

      {tab === "preferences" && (
        <div className="v3-section__card" style={{ padding: 40, textAlign: "center" }}>
          <p style={{ color: "var(--c-ink-2)", marginBottom: 8, fontSize: "0.88rem" }}>
            Preferences
          </p>
          <p style={{ color: "var(--c-ink-3)", fontSize: "0.82rem" }}>
            Display name, notification settings, and AI behavior preferences will appear here.
          </p>
        </div>
      )}
    </div>
  );
}
