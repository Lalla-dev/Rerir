import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import {
  getWorkspace,
  getTimeline,
} from "../services/workspace";
import { getRelationshipScore } from "../services/dashboard";
import { BackendOfflineCard } from "../components/DashboardPrimitives";
import { RelationshipHealthGauge } from "../components/DashboardV2Primitives";
import { parseScore } from "../lib/dashboard-utils";
import { AIEmailComposerSuite } from "../components/workspace/AIEmailComposerSuite";
import { DealsPanel } from "../components/workspace/DealsPanel";
import { FollowupsPanel } from "../components/workspace/FollowupsPanel";
import { Label, Skel } from "../components/workspace/WorkspacePrimitives";
import AIRelationshipCenter from "../components/AIRelationshipCenter";
import UnifiedTimeline from "../components/UnifiedTimeline";
import { invalidateDrawerCache } from "../components/ContextDrawer";
import { fmtShortDate } from "../lib/dates";
import type { TimelineEvent, WorkspaceData } from "../types";



// ─── Page loading skeleton ────────────────────────────────────────────────────

function WorkspaceSkeleton() {
  return (
    <div>
      {/* Header skeleton */}
      <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 24 }}>
        <div className="skel" style={{ width: 48, height: 48, borderRadius: "50%", flexShrink: 0 }} />
        <div style={{ display: "grid", gap: 7 }}>
          <Skel w={150} h={22} />
          <Skel w={200} h={11} />
        </div>
      </div>
      {/* Two-col skeleton */}
      <div className="workspace-two-col">
        <div style={{ display: "grid", gap: 16 }}>
          {[140, 200, 100].map((_h, i) => (
            <div key={i} className="card">
              <Skel w="28%" h={10} />
              <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
                {[95, 75, 85, 60].map((w, j) => <Skel key={j} w={`${w}%`} h={11} />)}
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: "grid", gap: 16 }}>
          {/* Score card skeleton */}
          <div className="card">
            <Skel w="40%" h={10} />
            <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
              <Skel w="35%" h={28} />
              <Skel w="100%" h={5} />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 4 }}>
                <Skel h={50} /><Skel h={50} />
              </div>
            </div>
          </div>
          {/* Followups skeleton */}
          <div className="card">
            <Skel w="35%" h={10} />
            <div style={{ marginTop: 12, display: "grid", gap: 6 }}>
              <Skel h={40} /><Skel h={40} /><Skel h={40} />
            </div>
          </div>
          {/* Deals skeleton */}
          <div className="card">
            <Skel w="25%" h={10} />
            <div style={{ marginTop: 12, display: "grid", gap: 6 }}>
              <Skel h={36} /><Skel h={36} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function Workspace() {
  const { contactName } = useParams();
  const [workspace, setWorkspace]           = useState<WorkspaceData | null>(null);
  const [datedTimeline, setDatedTimeline]   = useState<TimelineEvent[]>([]);
  const [loading, setLoading]               = useState(true);
  const [error, setError]                   = useState<string | null>(null);
  const [retryKey, setRetryKey]             = useState(0);
  const [showComposer, setShowComposer]     = useState(false);
  const [relScore, setRelScore]             = useState<number | null>(null);
  const [relScoreLoading, setRelScoreLoading] = useState(false);

  // Stable timestamp captured on mount — avoids Date.now() purity violation during render
  const [now] = useState(() => Date.now());

  async function reloadWorkspace() {
    if (!contactName) return;
    try {
      const [ws, tl] = await Promise.all([
        getWorkspace(decodeURIComponent(contactName)),
        getTimeline(decodeURIComponent(contactName)).catch(() => ({ timeline: [] })),
      ]);
      setWorkspace(ws);
      setDatedTimeline(tl.timeline ?? []);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout>;

    async function doLoad() {
      if (!contactName) return;
      setLoading(true); setError(null);
      try {
        // Fetch workspace + dated timeline in parallel.
        // The shared cachedFetch layer deduplicates concurrent requests,
        // so if ContextDrawer also requests this data, only one HTTP call fires.
        const [ws, tl] = await Promise.all([
          getWorkspace(decodeURIComponent(contactName)),
          getTimeline(decodeURIComponent(contactName)).catch(() => ({ timeline: [] })),
        ]);
        if (cancelled) return;

        // Fire relationship score fetch async, don't await it
        setRelScoreLoading(true);
        getRelationshipScore(decodeURIComponent(contactName)).then(r => {
          if (!cancelled) {
            setRelScore(parseScore(r.analysis ?? ""));
            setRelScoreLoading(false);
          }
        }).catch(() => {
          if (!cancelled) setRelScoreLoading(false);
        });

        if (cancelled) return;
        setWorkspace(ws);
        setDatedTimeline(tl.timeline ?? []);

        if (ws.workspace_summary === null) {
          timeoutId = setTimeout(doPollSummary, 3000);
        }
      }
      catch (err: unknown) {
        if (!cancelled) {
          const e = err as Error | undefined;
          setError(e?.message ?? "Failed to load workspace");
        }
      }
      finally { if (!cancelled) setLoading(false); }
    }

    async function doPollSummary() {
      try {
        const ws = await getWorkspace(decodeURIComponent(contactName!));
        if (cancelled) return;
        setWorkspace((prev) => prev ? { ...prev, workspace_summary: ws.workspace_summary } : ws);
        if (ws.workspace_summary === null) {
          timeoutId = setTimeout(doPollSummary, 3000);
        }
      } catch {
        // silently fail and stop polling
      }
    }

    doLoad();
    return () => { cancelled = true; clearTimeout(timeoutId); };
  }, [contactName, retryKey]);

  if (loading) return <WorkspaceSkeleton />;

  if (error || !workspace) {
    if (error === "Backend Offline") {
      return (
        <div>
          <div className="page-head"><h1 className="page-title">Workspace</h1></div>
          <BackendOfflineCard onRetry={() => setRetryKey(k => k + 1)} />
        </div>
      );
    }
    return (
      <div>
        <div className="page-head"><h1 className="page-title">Workspace</h1></div>
        <div style={{ padding: "16px", background: "var(--c-subtle)", borderRadius: "var(--r-md)", border: "1px solid var(--c-border)", textAlign: "center" }}>
          <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--c-ink-2)", marginBottom: 12 }}>{error ?? "Workspace not found"}</p>
          <button className="btn btn-sm" onClick={() => setRetryKey(k => k + 1)}>Retry</button>
        </div>
      </div>
    );
  }

  const counts = workspace.counts ?? { memories: 0, meetings: 0, followups: 0, deals: 0 };

  // Derive last activity from the most recent dated timeline event.
  // Use the dated timeline (from /timeline endpoint) which has proper created_at.
  const lastActivityDate: string | null = (() => {
    const dated = datedTimeline
      .map((e) => e.created_at)
      .filter(Boolean)
      .sort()
      .reverse();
    return dated[0] ?? null;
  })();

  function formatLastActivity(iso: string): string {
    const d = new Date(iso);
    const diffDays = Math.floor((now - d.getTime()) / 86400000);
    if (diffDays === 0) return "today";
    if (diffDays === 1) return "yesterday";
    if (diffDays < 7)  return `${diffDays} days ago`;
    if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`;
    return fmtShortDate(iso);
  }

  return (
    <div className="fade-in">
      {/* ── Breadcrumb ── */}
      <nav aria-label="Breadcrumb" style={{ marginBottom: 16, display: "flex", alignItems: "center", gap: 6 }}>
        <Link
          to="/contacts"
          style={{
            fontSize: "0.78rem",
            color: "var(--c-ink-3)",
            textDecoration: "none",
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            transition: "color 0.1s",
          }}
          onMouseEnter={e => (e.currentTarget.style.color = "var(--c-ink)")}
          onMouseLeave={e => (e.currentTarget.style.color = "var(--c-ink-3)")}
        >
          ← Contacts
        </Link>
        <span style={{ fontSize: "0.78rem", color: "var(--c-border-md)" }}>/</span>
        <span style={{ fontSize: "0.78rem", color: "var(--c-ink-2)", fontWeight: 500 }}>
          {workspace.contact}
        </span>
      </nav>

      {/* ── Page header ── */}
      <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 24 }}>
        <div style={{
          width: 44, height: 44, borderRadius: "50%",
          background: "var(--c-muted)", border: "1px solid var(--c-border)",
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: "1rem", fontWeight: 800, color: "var(--c-ink-2)",
          flexShrink: 0, letterSpacing: "-0.02em",
        }}>
          {workspace.contact?.charAt(0).toUpperCase()}
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
            <h1 style={{ lineHeight: 1.2, margin: 0, flex: 1, minWidth: 0 }}>{workspace.contact}</h1>
            {/* Quick Capture — add note or follow-up without leaving the workspace */}
            <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
              <button
                className="btn btn-primary btn-sm"
                style={{ fontSize: "0.73rem", background: "var(--c-brand)" }}
                onClick={() => setShowComposer(true)}
              >
                Draft Email
              </button>
              <Link
                to="/capture"
                state={{ tab: "memory", contact: workspace.contact }}
                onClick={() => invalidateDrawerCache(workspace.contact)}
                className="btn btn-secondary btn-sm"
                style={{ fontSize: "0.73rem" }}
                title="Add a note for this contact"
              >
                + Note
              </Link>
              <Link
                to="/capture"
                state={{ tab: "followup", contact: workspace.contact }}
                onClick={() => invalidateDrawerCache(workspace.contact)}
                className="btn btn-secondary btn-sm"
                style={{ fontSize: "0.73rem" }}
                title="Add a follow-up for this contact"
              >
                + Follow-up
              </Link>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", color: "var(--c-ink-3)", fontSize: "0.8rem", fontWeight: 500 }}>
            {lastActivityDate && <span>Last activity: <span style={{ color: "var(--c-ink-2)" }}>{formatLastActivity(lastActivityDate)}</span></span>}
            <span>•</span>
            <div style={{ display: "flex", gap: 6 }}>
              {counts.memories > 0 && <Label style={{ color: "var(--c-brand)", background: "transparent", padding: 0 }}>{counts.memories} Notes</Label>}
              {counts.deals > 0 && <Label style={{ color: "var(--c-amber)", background: "transparent", padding: 0 }}>{counts.deals} Deals</Label>}
              {counts.followups > 0 && <Label style={{ color: "var(--c-red)", background: "transparent", padding: 0 }}>{counts.followups} Tasks</Label>}
            </div>
          </div>
        </div>
        
        {/* Relationship Health Gauge */}
        <div style={{ transform: "scale(0.8)", transformOrigin: "right center" }}>
          <RelationshipHealthGauge score={relScore} loading={relScoreLoading} label="Health Score" />
        </div>
      </div>



      {/* ── AI Relationship Center (Full Width Hero) ── */}
      <div style={{ marginBottom: 32 }}>
        <AIRelationshipCenter contactName={workspace.contact} />
      </div>

      {/* ── Two-column layout ── */}
      <div className="workspace-two-col">

        {/* ── LEFT: main content column — action-first order ── */}
        <div style={{ display: "grid", gap: 16 }}>

          {/* 1. Activity Timeline — full chronological history */}
          <div className="card">
            <Label>Activity Timeline</Label>
            <UnifiedTimeline
              events={datedTimeline}
              followups={workspace.followups ?? []}
              deals={workspace.deals ?? []}
              compact={false}
              showLiveStrip={false}
              contactName={decodeURIComponent(contactName!)}
              onRefresh={reloadWorkspace}
            />
          </div>
        </div>

        {/* ── RIGHT: sidebar column ── */}
        <div style={{ display: "grid", gap: 16 }}>
          {/* Open Follow-ups */}
          <FollowupsPanel followups={workspace.followups ?? []} onRefresh={reloadWorkspace} />

          {/* Deals */}
          <DealsPanel deals={workspace.deals ?? []} onRefresh={reloadWorkspace} />
        </div>
      </div>
      {showComposer && (
        <AIEmailComposerSuite 
          contactName={workspace.contact} 
          onClose={() => setShowComposer(false)}
          workspace={workspace}
          timeline={datedTimeline}
        />
      )}
    </div>
  );
}
