import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  getContacts, getDeals, getFollowups,
} from "../services/dashboard";
import type { Deal, Followup } from "../lib/dashboard-utils";
import { SectionHeader } from "../components/DashboardPrimitives";
import { BriefingHeader, TodaysPriorities, AtRiskDeals, OverdueFollowups } from "../components/DashboardPriorities";
import { RelationshipIntelligence, WhaleRiskMatrix } from "../components/RelationshipScoreboard";
import { AIPipelineSignal, PipelinePulse, PipelineFunnel, PipelineMomentumStrip } from "../components/PipelineNarrative";

function DataStudioCard() {
  return (
    <div className="card" style={{ background: "linear-gradient(135deg, var(--c-ink) 0%, #2a2a2a 100%)", color: "white" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>
        <span style={{ fontSize: "0.75rem", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", color: "rgba(255,255,255,0.9)" }}>
          Data Studio V1
        </span>
      </div>
      <h3 style={{ margin: "0 0 8px 0", fontSize: "1.1rem", fontWeight: 700 }}>Spreadsheet Workspace</h3>
      <p style={{ margin: "0 0 16px 0", fontSize: "0.85rem", color: "rgba(255,255,255,0.7)", lineHeight: 1.5 }}>
        Manage CRM data in a high-density grid. Bulk edit, filter, and run AI commands across your pipeline.
      </p>
      <Link
        to="/data-studio"
        style={{
          display: "inline-block", padding: "8px 16px", borderRadius: 6,
          background: "white", color: "var(--c-ink)", fontWeight: 600, fontSize: "0.85rem",
          textDecoration: "none"
        }}
      >
        Open Workspace →
      </Link>
    </div>
  );
}

function QuickActions() {
  const actions = [
    { label: "Capture Note",     to: "/capture",             icon: "+" },
    { label: "Log Meeting",      to: "/capture",             icon: "◆", state: { tab: "meeting" } },
    { label: "Add Follow-up",    to: "/capture",             icon: "✓", state: { tab: "followup" } },
    { label: "Open Pipeline",    to: "/pipeline",            icon: "⬡" },
    { label: "Process Meeting",  to: "/meeting-processor",   icon: "◎" },
  ];

  return (
    <div className="card">
      <SectionHeader label="Quick Actions" />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))", gap: 8 }}>
        {actions.map(a => (
          <Link
            key={a.label}
            to={a.to}
            state={a.state}
            style={{
              display: "flex", flexDirection: "column", alignItems: "center",
              gap: 7, padding: "14px 10px",
              background: "var(--c-subtle)", border: "1px solid var(--c-border)",
              borderRadius: "var(--r-md)", textDecoration: "none",
              transition: "background 0.1s, border-color 0.1s, box-shadow 0.1s",
              cursor: "pointer",
            }}
            onMouseEnter={e => {
              e.currentTarget.style.background = "var(--c-muted)";
              e.currentTarget.style.borderColor = "var(--c-border-md)";
              e.currentTarget.style.boxShadow = "var(--s-xs)";
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = "var(--c-subtle)";
              e.currentTarget.style.borderColor = "var(--c-border)";
              e.currentTarget.style.boxShadow = "none";
            }}
          >
            <span style={{ fontSize: "1.1rem", color: "var(--c-ink-2)", lineHeight: 1 }}>{a.icon}</span>
            <span style={{ fontSize: "0.73rem", fontWeight: 500, color: "var(--c-ink-2)", textAlign: "center", lineHeight: 1.3 }}>
              {a.label}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const [contacts,  setContacts]  = useState<string[]>([]);
  const [deals,     setDeals]     = useState<Deal[]>([]);
  const [followups, setFollowups] = useState<Followup[]>([]);

  const [cL, setCL] = useState(true);
  const [dL, setDL] = useState(true);
  const [fL, setFL] = useState(true);

  const [dE, setDE] = useState<string | null>(null);
  const [fE, setFE] = useState<string | null>(null);

  async function loadC() { try { setContacts(await getContacts()); } catch { /* silent */ } finally { setCL(false); } }
  async function loadD() { setDE(null); try { setDeals(await getDeals()); } catch (err: unknown) { const e = err as { message?: string }; setDE(e?.message ?? "Failed"); } finally { setDL(false); } }
  async function loadF() { setFE(null); try { setFollowups(await getFollowups()); } catch (err: unknown) { const e = err as { message?: string }; setFE(e?.message ?? "Failed"); } finally { setFL(false); } }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadC(); loadD(); loadF();
  }, []);

  const coreLoading = cL || dL || fL;

  return (
    <div>
      <BriefingHeader
        deals={deals}
        followups={followups}
        insightsLoading={coreLoading}
      />

      <PipelinePulse
        contacts={contacts}
        deals={deals}
        followups={followups}
        loading={coreLoading}
      />

      <div className="briefing-grid">
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <TodaysPriorities
            followups={followups}
            deals={deals}
            loading={fL || dL}
          />
          <AtRiskDeals
            deals={deals}
            followups={followups}
            loading={dL}
            error={dE}
            onRetry={loadD}
          />
          <AIPipelineSignal />
        </div>

        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <DataStudioCard />
          <OverdueFollowups
            followups={followups}
            loading={fL}
            error={fE}
            onRetry={loadF}
          />
          <RelationshipIntelligence
            contacts={contacts}
            contactsLoading={cL}
          />
          <QuickActions />
        </div>
      </div>

      <h2 style={{ fontSize: "1.1rem", fontWeight: 800, color: "var(--c-ink)", marginTop: 40, marginBottom: 16 }}>
        Business Intelligence
      </h2>
      <div className="briefing-grid">
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <WhaleRiskMatrix deals={deals} />
        </div>
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <PipelineFunnel deals={deals} />
        </div>
      </div>

      <div style={{ marginTop: 24, marginBottom: 40 }}>
        <PipelineMomentumStrip deals={deals} />
      </div>
    </div>
  );
}
