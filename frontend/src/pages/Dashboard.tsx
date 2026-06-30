import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  getContacts, getDeals, getFollowups, getGlobalStats
} from "../services/dashboard";
import type { Deal, Followup } from "../lib/dashboard-utils";
import { SectionHeader } from "../components/DashboardPrimitives";
import { BriefingHeader, DailyBriefing } from "../components/DashboardPriorities";
import { RelationshipIntelligence } from "../components/RelationshipScoreboard";
import { DealsAtRisk } from "../components/DealsAtRisk";
import { AIPipelineSignal, PipelinePulse, PipelineFunnel } from "../components/PipelineNarrative";
import { 
  AverageRelationshipHealthGauge, PipelineOverview, 
  CRMStatistics, RevenueOverview, AttentionRequiredCard 
} from "../components/DashboardV2Primitives";








export default function Dashboard() {
  const [contacts,  setContacts]  = useState<string[]>([]);
  const [deals,     setDeals]     = useState<Deal[]>([]);
  const [followups, setFollowups] = useState<Followup[]>([]);
  const [globalStats, setGlobalStats] = useState<unknown>(null);

  const [cL, setCL] = useState(true);
  const [dL, setDL] = useState(true);
  const [fL, setFL] = useState(true);
  const [sL, setSL] = useState(true);

  const navigate = useNavigate();

  async function loadC() { try { setContacts(await getContacts()); } catch (e: unknown) { console.error(e); } finally { setCL(false); } }
  async function loadD() { try { setDeals(await getDeals()); } catch (e: unknown) { console.error(e); } finally { setDL(false); } }
  async function loadF() { try { setFollowups(await getFollowups()); } catch (e: unknown) { console.error(e); } finally { setFL(false); } }
  async function loadS() { try { setGlobalStats(await getGlobalStats()); } catch (e: unknown) { console.error(e); } finally { setSL(false); } }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadC(); loadD(); loadF(); loadS();

    // Check if profile is complete (onboarded)
    import("../services/api").then(api => {
      api.default.get("/profile").then(res => {
        if (!res.data.has_completed_onboarding) {
          navigate("/onboarding");
        }
      }).catch(() => {});
    });
  }, []);

  const coreLoading = cL || dL || fL || sL;

  if (!coreLoading && deals.length === 0 && contacts.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '100px 0', textAlign: 'center' }}>
        <div style={{ width: 64, height: 64, background: 'var(--c-subtle)', borderRadius: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '2rem', marginBottom: 24, color: 'var(--c-ink-2)' }}>
          ▣
        </div>
        <h2 style={{ fontSize: '1.5rem', marginBottom: 12 }}>Welcome to your workspace</h2>
        <p style={{ color: 'var(--c-ink-2)', maxWidth: 400, marginBottom: 32 }}>
          Your CRM is currently empty. Get started by capturing your first meeting or manually adding a deal.
        </p>
        <div style={{ display: 'flex', gap: 16 }}>
          <Link to="/capture" className="btn btn-primary">Capture a Meeting</Link>
          <button className="btn btn-secondary" onClick={() => window.dispatchEvent(new CustomEvent('trigger-sync', { detail: 'calendar' }))}>Sync Calendar</button>
          <button className="btn btn-secondary" onClick={() => window.dispatchEvent(new CustomEvent('trigger-sync', { detail: 'gmail' }))}>Sync Gmail</button>
          <Link to="/pipeline" className="btn btn-ghost">Go to Pipeline</Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginBottom: 20 }}>
        <button className="btn btn-secondary btn-sm" onClick={() => window.dispatchEvent(new CustomEvent('trigger-sync', { detail: 'calendar' }))}>Sync Calendar</button>
        <button className="btn btn-secondary btn-sm" onClick={() => window.dispatchEvent(new CustomEvent('trigger-sync', { detail: 'gmail' }))}>Sync Gmail</button>
      </div>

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
          <CRMStatistics stats={globalStats as any} loading={sL} />
          <PipelineOverview deals={deals} loading={dL} />
        </div>
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <RevenueOverview deals={deals} loading={dL} />
          <AttentionRequiredCard deals={deals} followups={followups} loading={dL || fL} />
        </div>
      </div>

      <h2 style={{ fontSize: "1.35rem", fontWeight: 800, letterSpacing: "-0.02em", color: "var(--c-ink)", marginTop: 48, marginBottom: 20 }}>
        Strategic Priorities
      </h2>
      <div className="briefing-grid">
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <DailyBriefing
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
          <DealsAtRisk deals={deals} />
        </div>
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <PipelineFunnel deals={deals} />
        </div>
      </div>
    </div>
  );
}
