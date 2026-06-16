import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  getContacts, getDeals, getFollowups,
} from "../services/dashboard";
import type { Deal, Followup } from "../lib/dashboard-utils";
import { SectionHeader } from "../components/DashboardPrimitives";
import { BriefingHeader, TodaysPriorities } from "../components/DashboardPriorities";
import { RelationshipIntelligence, WhaleRiskMatrix } from "../components/RelationshipScoreboard";
import { AIPipelineSignal, PipelinePulse, PipelineFunnel, PipelineMomentumStrip } from "../components/PipelineNarrative";
import { 
  AverageRelationshipHealthGauge, PipelineOverview, 
  CRMStatistics, RevenueOverview, DataStudioStatusCard, AttentionRequiredCard 
} from "../components/DashboardV2Primitives";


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

  // Removed unused dE and fE state variables

  async function loadC() { try { setContacts(await getContacts()); } catch { /* silent */ } finally { setCL(false); } }
  async function loadD() { try { setDeals(await getDeals()); } catch { /* silent */ } finally { setDL(false); } }
  async function loadF() { try { setFollowups(await getFollowups()); } catch { /* silent */ } finally { setFL(false); } }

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

      <h2 style={{ fontSize: "1.35rem", fontWeight: 800, letterSpacing: "-0.02em", color: "var(--c-ink)", marginTop: 28, marginBottom: 20 }}>
        Overview
      </h2>
      <div className="briefing-grid" style={{ marginBottom: 16 }}>
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <CRMStatistics contacts={contacts} deals={deals} followups={followups} loading={coreLoading} />
          <PipelineOverview deals={deals} loading={dL} />
          <DataStudioStatusCard totalRecords={contacts.length + deals.length + followups.length} loading={coreLoading} />
        </div>
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <RevenueOverview deals={deals} loading={dL} />
          <AttentionRequiredCard deals={deals} followups={followups} loading={dL || fL} />
          <QuickActions />
        </div>
      </div>

      <h2 style={{ fontSize: "1.35rem", fontWeight: 800, letterSpacing: "-0.02em", color: "var(--c-ink)", marginTop: 48, marginBottom: 20 }}>
        Strategic Priorities
      </h2>
      <div className="briefing-grid">
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <TodaysPriorities
            followups={followups}
            deals={deals}
            loading={fL || dL}
          />
          <AIPipelineSignal />
        </div>

        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <AverageRelationshipHealthGauge deals={deals} loading={dL} />
          <RelationshipIntelligence
            contacts={contacts}
            contactsLoading={cL}
          />
        </div>
      </div>

      <h2 style={{ fontSize: "1.35rem", fontWeight: 800, letterSpacing: "-0.02em", color: "var(--c-ink)", marginTop: 48, marginBottom: 20 }}>
        Relationship Insights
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
