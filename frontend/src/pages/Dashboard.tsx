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

function CommunicationHub() {
  const apps = [
    { name: "Gmail", color: "#EA4335", icon: "M" },
    { name: "WhatsApp", color: "#25D366", icon: "W" },
    { name: "Outlook", color: "#0078D4", icon: "O" },
    { name: "Teams", color: "#6264A7", icon: "T" },
    { name: "Meet", color: "#00832D", icon: "V" },
    { name: "Slack", color: "#4A154B", icon: "S" },
    { name: "LinkedIn", color: "#0A66C2", icon: "in" },
  ];

  return (
    <div className="card">
      <SectionHeader label="Communication Hub" />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
        {apps.map(app => (
          <button
            key={app.name}
            style={{
              display: "flex", flexDirection: "column", alignItems: "center", gap: 8,
              padding: "16px 8px", background: "var(--c-subtle)",
              border: "1px solid var(--c-border)", borderRadius: "var(--r-md)",
              cursor: "pointer", transition: "all 0.1s"
            }}
            onMouseEnter={e => {
              e.currentTarget.style.borderColor = app.color;
              e.currentTarget.style.color = app.color;
            }}
            onMouseLeave={e => {
              e.currentTarget.style.borderColor = "var(--c-border)";
              e.currentTarget.style.color = "inherit";
            }}
          >
            <div style={{
              width: 32, height: 32, borderRadius: 8,
              background: app.color, color: "white",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: "1.2rem", fontWeight: "bold"
            }}>
              {app.icon}
            </div>
            <span style={{ fontSize: "0.75rem", fontWeight: 500, color: "var(--c-ink-2)" }}>{app.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ProfileOnboardingModal({ onComplete }: { onComplete: () => void }) {
  const [displayName, setDisplayName] = useState("");
  const [age, setAge] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!displayName.trim()) return;
    setSaving(true);
    try {
      const { default: api } = await import("../services/api");
      await api.post("/profile", { display_name: displayName, age: age ? parseInt(age) : null });
      onComplete();
    } catch (e) {
      console.error("Failed to save profile", e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{
      position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: "rgba(0,0,0,0.5)", zIndex: 1000,
      display: "flex", alignItems: "center", justifyContent: "center"
    }}>
      <div className="card" style={{ width: 400, padding: 32, display: "flex", flexDirection: "column", gap: 16 }}>
        <h2 style={{ margin: 0, fontSize: "1.5rem", color: "var(--c-ink)" }}>Welcome to Data Studio</h2>
        <p style={{ margin: 0, color: "var(--c-ink-2)", fontSize: "0.9rem" }}>Please complete your profile to continue.</p>
        
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <label style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--c-ink)" }}>Display Name *</label>
          <input 
            type="text" 
            value={displayName} 
            onChange={e => setDisplayName(e.target.value)}
            placeholder="How should we greet you?"
            style={{ padding: "8px 12px", borderRadius: 6, border: "1px solid var(--c-border)" }}
          />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <label style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--c-ink)" }}>Age (Optional)</label>
          <input 
            type="number" 
            value={age} 
            onChange={e => setAge(e.target.value)}
            placeholder="Your age"
            style={{ padding: "8px 12px", borderRadius: 6, border: "1px solid var(--c-border)" }}
          />
        </div>

        <button 
          onClick={handleSave}
          disabled={!displayName.trim() || saving}
          className="btn btn-primary"
          style={{ marginTop: 8 }}
        >
          {saving ? "Saving..." : "Save Profile"}
        </button>
      </div>
    </div>
  );
}

function GettingStarted({ contacts, deals, followups, loading }: { contacts: string[], deals: Deal[], followups: Followup[], loading: boolean }) {
  if (loading) return null;

  const hasContacts = contacts.length > 0;
  const hasDeals = deals.length > 0;
  const hasFollowups = followups.length > 0;
  // We can't strictly know if they used AI, but we can assume they haven't if nothing else exists,
  // or we can just say "Process notes with AI" is done if they have a deal + followup. Let's just say hasFollowups.
  const hasAI = false; // We don't have a direct metric for this yet

  const steps = [
    { label: "Import contacts", done: hasContacts },
    { label: "Log a meeting", done: false }, // Assume false until we have a real metric, or we can check if there are contacts
    { label: "Add a deal", done: hasDeals },
    { label: "Process notes with AI", done: false }
  ];

  const completed = steps.filter(s => s.done).length;
  
  if (completed === 4) {
    return (
      <div className="card" style={{ marginBottom: 24, padding: "16px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", background: "var(--c-green-bg)", border: "1px solid #86EFAC" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 24, height: 24, borderRadius: "50%", background: "var(--c-green)", color: "white", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "bold" }}>✓</div>
          <span style={{ fontSize: "1rem", fontWeight: 700, color: "#166534" }}>Workspace Ready</span>
        </div>
        <div style={{ fontSize: "0.75rem", color: "#166534", fontWeight: 500 }}>
          Contacts Imported • Meetings Logged • Deals Created • AI Activated
        </div>
      </div>
    );
  }

  return (
    <div className="card" style={{ marginBottom: 24, borderLeft: "4px solid var(--c-blue)" }}>
      <SectionHeader label="Getting Started" />
      <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 16, alignItems: "center" }}>
        <div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {steps.map((step, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, color: step.done ? "var(--c-ink-3)" : "var(--c-ink)" }}>
                <div style={{ 
                  width: 18, height: 18, borderRadius: "50%", 
                  background: step.done ? "var(--c-green)" : "var(--c-subtle)", 
                  border: step.done ? "none" : "1px solid var(--c-border)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  color: "white", fontSize: "0.65rem", fontWeight: "bold"
                }}>
                  {step.done && "✓"}
                </div>
                <span style={{ fontSize: "0.85rem", textDecoration: step.done ? "line-through" : "none" }}>{step.label}</span>
              </div>
            ))}
          </div>
        </div>
        <div style={{ textAlign: "center", padding: "16px 24px", background: "var(--c-subtle)", borderRadius: "var(--r-md)" }}>
          <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "var(--c-ink)", lineHeight: 1 }}>{completed}/4</div>
          <div style={{ fontSize: "0.65rem", fontWeight: 700, textTransform: "uppercase", color: "var(--c-ink-3)", marginTop: 4 }}>Progress</div>
        </div>
      </div>
    </div>
  );
}

function SystemHealthWidget({ loading, error }: { loading: boolean, error?: string }) {
  const [backendHealth, setBackendHealth] = useState<"Checking..." | "✓" | "Offline">("Checking...");
  const [supabaseHealth, setSupabaseHealth] = useState<"Checking..." | "✓" | "Offline">("Checking...");

  useEffect(() => {
    let mounted = true;
    const checkHealth = async () => {
      // 1. Check Supabase
      try {
        const { supabase } = await import("../lib/supabase");
        const { data, error } = await supabase.auth.getSession();
        if (mounted) setSupabaseHealth(error ? "Offline" : "✓");
      } catch {
        if (mounted) setSupabaseHealth("Offline");
      }

      // 2. Check Backend
      try {
        const { default: api } = await import("../services/api");
        await api.get("/health");
        if (mounted) setBackendHealth("✓");
      } catch {
        if (mounted) setBackendHealth("Offline");
      }
    };
    checkHealth();
    return () => { mounted = false; };
  }, []);
  
  const systems = [
    { name: "Backend", status: backendHealth },
    { name: "Supabase", status: supabaseHealth },
    { name: "Qdrant", status: "Not Configured" },
    { name: "Memory AI", status: "Not Configured" },
    { name: "Meetings", status: "Not Configured" },
    { name: "Email AI", status: "Not Configured" }
  ];

  return (
    <div className="card">
      <SectionHeader label="System Status" />
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {systems.map((sys, i) => (
          <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 0", borderBottom: i < systems.length - 1 ? "1px dashed var(--c-border-md)" : "none" }}>
            <span style={{ fontSize: "0.8rem", color: "var(--c-ink-2)", fontWeight: 500 }}>{sys.name}</span>
            <span style={{ 
              fontSize: "0.8rem", 
              fontWeight: 700, 
              color: sys.status === "✓" ? "var(--c-green)" : sys.status === "Offline" ? "var(--c-red)" : "var(--c-ink-3)" 
            }}>
              {sys.status}
            </span>
          </div>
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

  const [error, setError] = useState<string | undefined>();
  const [showProfileModal, setShowProfileModal] = useState(false);

  async function loadC() { try { setContacts(await getContacts()); setError(undefined); } catch (e: any) { if (e.message === "Backend Offline") setError(e.message); } finally { setCL(false); } }
  async function loadD() { try { setDeals(await getDeals()); setError(undefined); } catch (e: any) { if (e.message === "Backend Offline") setError(e.message); } finally { setDL(false); } }
  async function loadF() { try { setFollowups(await getFollowups()); setError(undefined); } catch (e: any) { if (e.message === "Backend Offline") setError(e.message); } finally { setFL(false); } }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadC(); loadD(); loadF();

    // Check if profile is complete
    import("../services/api").then(api => {
      api.default.get("/profile").then(res => {
        if (!res.data.display_name) {
          setShowProfileModal(true);
        }
      }).catch(() => {});
    });
  }, []);

  const coreLoading = cL || dL || fL;

  return (
    <div>
      {showProfileModal && <ProfileOnboardingModal onComplete={() => setShowProfileModal(false)} />}
      <BriefingHeader
        deals={deals}
        followups={followups}
        insightsLoading={coreLoading}
      />

      <GettingStarted contacts={contacts} deals={deals} followups={followups} loading={coreLoading} />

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
        </div>
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <RevenueOverview deals={deals} loading={dL} />
          <AttentionRequiredCard deals={deals} followups={followups} loading={dL || fL} />
          <QuickActions />
          <SystemHealthWidget loading={coreLoading} error={error} />
        </div>
      </div>

      <h2 style={{ fontSize: "1.35rem", fontWeight: 800, letterSpacing: "-0.02em", color: "var(--c-ink)", marginTop: 48, marginBottom: 20 }}>
        Workspace Core
      </h2>
      <div className="briefing-grid" style={{ marginBottom: 16 }}>
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <CommunicationHub />
        </div>
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <DataStudioStatusCard totalRecords={contacts.length + deals.length + followups.length} loading={coreLoading} />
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
