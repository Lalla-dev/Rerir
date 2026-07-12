import { useEffect, useState, useMemo } from "react";
import { useParams, Link } from "react-router-dom";
import {
  getWorkspace,
  getTimeline,
  getRelationshipContext,
} from "../services/workspace";
import { getContacts, type Contact } from "../services/contacts";
import { AIEmailComposerSuite } from "../components/workspace/AIEmailComposerSuite";
import type { TimelineEvent, WorkspaceData, RelationshipContextData, Followup } from "../types";
import { 
  Mail, Video, Phone, MessageSquare, 
  AlertCircle, Clock, Target, Shield, TrendingUp, CheckCircle2 
} from "lucide-react";
import { DashboardLayout } from "../components/layout/DashboardLayout";
import { RelationshipHeader } from "../components/shared/RelationshipHeader";

// ─── Utilities ──────────────────────────────────────────────────────────────────

function daysUntil(dateStr: string): number {
  const d = new Date(dateStr);
  const now = new Date();
  return Math.floor((d.getTime() - now.getTime()) / 86400000);
}

function formatRelativeDate(iso: string): string {
  const days = -daysUntil(iso);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 30) return `${Math.floor(days / 7)} weeks ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatBucketLabel(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const diffDays = Math.floor((now.getTime() - date.getTime()) / 86400000);

  if (diffDays < 0) return "Upcoming";
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return "This week";
  if (diffDays < 14) return "Last week";
  if (diffDays < 30) return "This month";
  return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

function eventTypeLabel(type: string): string {
  switch (type) {
    case "meeting": return "Meeting";
    case "note": return "Note";
    case "email": return "Email";
    case "call": return "Call";
    case "followup": return "Follow-up";
    default: return type.charAt(0).toUpperCase() + type.slice(1);
  }
}

function eventTypeIcon(type: string) {
  switch (type) {
    case "meeting": return <Video size={14} />;
    case "email": return <Mail size={14} />;
    case "call": return <Phone size={14} />;
    case "slack": case "chat": return <MessageSquare size={14} />;
    case "note": return <Clock size={14} />;
    case "followup": return <CheckCircle2 size={14} />;
    default: return <Clock size={14} />;
  }
}

// ─── Time-bucketed Timeline ─────────────────────────────────────────────────────

interface TimelineBucket {
  label: string;
  events: TimelineEvent[];
  collapsed: boolean; // older buckets start collapsed
}

function bucketTimeline(events: TimelineEvent[]): TimelineBucket[] {
  const dated = events
    .filter(e => e.created_at)
    .sort((a, b) => new Date(b.created_at!).getTime() - new Date(a.created_at!).getTime());

  const bucketMap = new Map<string, TimelineEvent[]>();
  for (const e of dated) {
    const label = formatBucketLabel(e.created_at!);
    const list = bucketMap.get(label) || [];
    list.push(e);
    bucketMap.set(label, list);
  }

  const buckets: TimelineBucket[] = [];
  let idx = 0;
  for (const [label, evts] of bucketMap) {
    buckets.push({
      label,
      events: evts,
      collapsed: idx >= 2, // collapse after first 2 buckets
    });
    idx++;
  }

  return buckets;
}


// ─── Skeleton ───────────────────────────────────────────────────────────────────

function WorkspaceSkeleton() {
  return (
    <div className="v3-ws">
      <div className="skel" style={{ width: 120, height: 14, borderRadius: 4, marginBottom: 16 }} />
      <div className="skel" style={{ width: 200, height: 24, borderRadius: 6, marginBottom: 6 }} />
      <div className="skel" style={{ width: 300, height: 12, borderRadius: 4, marginBottom: 24 }} />
      <div className="v3-section__card" style={{ marginBottom: 20 }}>
        <div className="skel" style={{ width: "90%", height: 12, borderRadius: 4, marginBottom: 8 }} />
        <div className="skel" style={{ width: "70%", height: 12, borderRadius: 4, marginBottom: 8 }} />
        <div className="skel" style={{ width: "80%", height: 12, borderRadius: 4 }} />
      </div>
    </div>
  );
}

// ─── Timeline Bucket Component ──────────────────────────────────────────────────

function TimelineBucketView({ bucket }: { bucket: TimelineBucket }) {
  const [expanded, setExpanded] = useState(!bucket.collapsed);

  return (
    <div className="v3-timeline-bucket">
      <div className="v3-timeline-bucket__label">{bucket.label}</div>
      {expanded ? (
        <>
          {bucket.events.map(e => (
            <div key={e.id} className="v3-timeline-entry">
              <span className="v3-timeline-entry__date">
                {e.created_at ? formatRelativeDate(e.created_at) : "—"}
              </span>
              <div className="v3-timeline-entry__content">
                <span className="v3-timeline-entry__type">
                  {eventTypeIcon(e.type)}
                  <span>{eventTypeLabel(e.type)}</span>
                </span>
                {e.summary && <> — {e.summary}</>}
                {!e.summary && e.content && (
                  <div style={{ marginTop: 2, opacity: 0.8, fontSize: "0.8rem" }}>
                    {e.content.length > 120 ? e.content.slice(0, 120) + "…" : e.content}
                  </div>
                )}
              </div>
            </div>
          ))}
          {bucket.events.length > 5 && bucket.collapsed && (
            <button className="v3-timeline-expand" onClick={() => setExpanded(false)}>
              Collapse
            </button>
          )}
        </>
      ) : (
        <>
          <p className="v3-timeline-summary">
            {bucket.events.length} event{bucket.events.length > 1 ? "s" : ""} in this period.
          </p>
          <button className="v3-timeline-expand" onClick={() => setExpanded(true)}>
            Expand {bucket.events.length} events
          </button>
        </>
      )}
    </div>
  );
}

// ─── Main Page ──────────────────────────────────────────────────────────────────

export default function RelationshipWorkspace() {
  const { contactName } = useParams();
  const decoded = decodeURIComponent(contactName || "");

  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [context, setContext] = useState<RelationshipContextData | null>(null);
  const [contactMeta, setContactMeta] = useState<Contact | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showComposer, setShowComposer] = useState(false);

  useEffect(() => {
    if (!decoded) return;
    let cancelled = false;
    // eslint-disable-next-line
    setLoading(true);
    setError(null);

    Promise.all([
      getWorkspace(decoded),
      getTimeline(decoded),
      getRelationshipContext(decoded),
      getContacts({ search: decoded })
    ]).then(([ws, tl, ctx, contacts]) => {
      if (cancelled) return;
      setWorkspace(ws);
      setTimeline(tl.timeline ?? []);
      setContext(ctx.context ?? null);
      if (Array.isArray(contacts) && contacts.length > 0) {
        setContactMeta(contacts[0]);
      }
      setError(null);
    }).catch((err) => {
      if (cancelled) return;
      setError(err.message || "Failed to load relationship workspace");
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });

    return () => { cancelled = true; };
  }, [decoded]);


  const timeBuckets = useMemo(() => bucketTimeline(timeline), [timeline]);

  const lastActivity = useMemo(() => {
    const dates = timeline
      .map(e => e.created_at)
      .filter(Boolean)
      .sort()
      .reverse();
    return dates[0] ?? null;
  }, [timeline]);

  // Split followups into "You owe" and "They owe" (simplified: all are "you owe" for now)
  const openFollowups = (workspace?.followups || []).filter((f: Followup) => f.status === "open");
  const overdueFollowups = openFollowups.filter((f: Followup) => daysUntil(f.due_date) < 0);
  const upcomingFollowups = openFollowups.filter((f: Followup) => daysUntil(f.due_date) >= 0);

  // Derived Context metrics
  const healthStatus = useMemo(() => {
    if (!context) return { label: "Stable", variant: "neutral" };
    if (context.health === "Champion") return { label: "Champion", variant: "positive" };
    if (context.health === "At Risk") return { label: "At Risk", variant: "negative" };
    if (overdueFollowups.length > 0) return { label: "Needs Attention", variant: "negative" };
    if (lastActivity && daysUntil(lastActivity) > 30) return { label: "Going Cold", variant: "warm" };
    return { label: "Warm", variant: "warm" };
  }, [context, overdueFollowups.length, lastActivity]);

  const momentumStatus = useMemo(() => {
    if (!workspace) return "Stable";
    const deals = workspace.deals || [];
    if (deals.length > 0) {
      const topDeal = deals.sort((a, b) => b.value - a.value)[0];
      if (["negotiation", "proposal", "won"].includes(topDeal.stage)) return "Building — Late Stage Deal";
      if (["demo", "qualified"].includes(topDeal.stage)) return "Active — Opportunity Open";
      if (topDeal.stage === "lost") return "Stalled — Deal Lost";
    }
    const recentEvents = timeline.filter(e => e.created_at && daysUntil(e.created_at) < 7);
    if (recentEvents.length >= 2) return "High — Active Communication";
    if (lastActivity && daysUntil(lastActivity) > 14) return "Low — Stagnant";
    return "Stable";
  }, [workspace, timeline, lastActivity]);

  const lastInteractionText = useMemo(() => {
    if (!lastActivity) return "None recorded";
    const lastEvent = timeline.find(e => e.created_at === lastActivity);
    if (lastEvent) {
      return `${eventTypeLabel(lastEvent.type)} · ${formatRelativeDate(lastActivity)}`;
    }
    return formatRelativeDate(lastActivity);
  }, [lastActivity, timeline]);

  const currentBlocker = useMemo(() => {
    if (context && context.known_risks && context.known_risks !== "None noted") {
      return context.known_risks.split(".")[0];
    }
    if (overdueFollowups.length > 0) {
      return `Waiting on you: ${overdueFollowups[0].task}`;
    }
    return "None identified";
  }, [context, overdueFollowups]);

  const nextMilestone = useMemo(() => {
    if (upcomingFollowups.length > 0) {
      const next = upcomingFollowups.sort((a, b) => daysUntil(a.due_date) - daysUntil(b.due_date))[0];
      return `${next.task} (in ${daysUntil(next.due_date)} days)`;
    }
    const deals = workspace?.deals || [];
    if (deals.length > 0) {
      const topDeal = deals.sort((a, b) => b.value - a.value)[0];
      return `Advance deal: ${topDeal.title}`;
    }
    return "No next steps defined";
  }, [upcomingFollowups, workspace?.deals]);

  if (loading) return <WorkspaceSkeleton />;

  if (error || !workspace) {
    return (
      <DashboardLayout>
        <DashboardLayout.Header>
          <nav style={{ marginBottom: 16 }}>
            <Link to="/" style={{ fontSize: "0.78rem", color: "var(--c-ink-3)" }}>← Home</Link>
          </nav>
        </DashboardLayout.Header>
        <DashboardLayout.Content>
          <div className="v3-section__card" style={{ textAlign: "center", padding: 40 }}>
            <p style={{ color: "var(--c-ink-2)", marginBottom: 12 }}>{error ?? "Workspace not found"}</p>
            <button className="btn btn-sm" onClick={() => window.location.reload()}>Retry</button>
          </div>
        </DashboardLayout.Content>
      </DashboardLayout>
    );
  }

  const firstName = decoded.split(" ")[0];

  return (
    <div className="fade-in">
      <DashboardLayout>
        <DashboardLayout.Header>
          {/* Breadcrumb */}
          <nav style={{ marginBottom: 16, display: "flex", alignItems: "center", gap: 6 }}>
            <Link to="/" style={{ fontSize: "0.78rem", color: "var(--c-ink-3)", textDecoration: "none" }}>← Home</Link>
            <span style={{ fontSize: "0.78rem", color: "var(--c-border-md)" }}>/</span>
            <span style={{ fontSize: "0.78rem", color: "var(--c-ink-2)", fontWeight: 500 }}>{decoded}</span>
          </nav>

          <RelationshipHeader 
            contactName={decoded}
            contactMeta={contactMeta}
            workspace={workspace}
            healthStatus={healthStatus}
            onDraftEmail={() => setShowComposer(true)}
          />
        </DashboardLayout.Header>
        
        <DashboardLayout.Content>

      {/* Relationship Context */}
      <div className="v3-context-grid">
        <div className="v3-context-item">
          <div className="v3-context-item__label"><Shield size={14} /> Trust & Health</div>
          <div className="v3-context-item__value">{healthStatus.label}</div>
          <div className="v3-context-item__subtext">Based on interactions and deal progression</div>
        </div>
        <div className="v3-context-item">
          <div className="v3-context-item__label"><TrendingUp size={14} /> Momentum</div>
          <div className="v3-context-item__value">{momentumStatus}</div>
        </div>
        <div className="v3-context-item">
          <div className="v3-context-item__label"><Clock size={14} /> Last Interaction</div>
          <div className="v3-context-item__value">{lastInteractionText}</div>
        </div>
        <div className="v3-context-item">
          <div className="v3-context-item__label"><AlertCircle size={14} /> Current Blocker</div>
          <div className="v3-context-item__value">{currentBlocker}</div>
        </div>
        <div className="v3-context-item" style={{ gridColumn: "1 / -1" }}>
          <div className="v3-context-item__label"><Target size={14} /> Next Milestone</div>
          <div className="v3-context-item__value">{nextMilestone}</div>
        </div>
      </div>

      {/* Commitments */}
      {openFollowups.length > 0 && (
        <div className="v3-section">
          <div className="v3-section__label">Commitments</div>
          <div className="v3-section__card">
            <div className="v3-commitments">
              <div>
                <div className="v3-commitment-col__title">You owe</div>
                {[...overdueFollowups, ...upcomingFollowups].map(f => (
                  <div key={f.id} className="v3-commitment-item">
                    <span className="v3-commitment-item__arrow">→</span>
                    <div>
                      <div>{f.task}</div>
                      {f.due_date && (
                        <div className={`v3-commitment-item__due${daysUntil(f.due_date) < 0 ? " v3-commitment-item__due--overdue" : ""}`}>
                          {daysUntil(f.due_date) < 0
                            ? `${Math.abs(daysUntil(f.due_date))}d overdue`
                            : daysUntil(f.due_date) === 0
                              ? "Due today"
                              : `Due in ${daysUntil(f.due_date)}d`}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div>
                <div className="v3-commitment-col__title">{firstName} owes</div>
                <div style={{ fontSize: "0.78rem", color: "var(--c-ink-3)", fontStyle: "italic" }}>
                  No tracked commitments yet.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Timeline */}
      {timeBuckets.length > 0 && (
        <div className="v3-section">
          <div className="v3-section__label">Timeline</div>
          <div className="v3-section__card">
            {timeBuckets.map((bucket, i) => (
              <TimelineBucketView key={i} bucket={bucket} />
            ))}
          </div>
        </div>
      )}

      {/* Deeper Context */}
      <div className="v3-section">
        <details className="v3-deeper">
          <summary>Deeper Context</summary>
          <div className="v3-deeper__content">
            {/* Relationship Memory */}
            {context && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontWeight: 600, marginBottom: 6, color: "var(--c-ink)" }}>Relationship Memory</div>
                <div style={{ display: "grid", gap: 4 }}>
                  <div><span style={{ color: "var(--c-ink-3)" }}>Health:</span> {context.health || "Stable"}</div>
                  {context.champion && <div><span style={{ color: "var(--c-ink-3)" }}>Champion:</span> {context.champion}</div>}
                  {context.decision_maker && <div><span style={{ color: "var(--c-ink-3)" }}>Decision Maker:</span> {context.decision_maker}</div>}
                  {context.known_risks && context.known_risks !== "None noted" && (
                    <div><span style={{ color: "var(--c-ink-3)" }}>Risks:</span> {context.known_risks}</div>
                  )}
                  {context.known_opportunities && context.known_opportunities !== "None noted" && (
                    <div><span style={{ color: "var(--c-ink-3)" }}>Opportunities:</span> {context.known_opportunities}</div>
                  )}
                  {context.strategic_notes && context.strategic_notes !== "None" && (
                    <div><span style={{ color: "var(--c-ink-3)" }}>Strategic Notes:</span> {context.strategic_notes}</div>
                  )}
                  {context.next_steps && context.next_steps !== "None" && (
                    <div><span style={{ color: "var(--c-ink-3)" }}>Next Steps:</span> {context.next_steps}</div>
                  )}
                </div>
              </div>
            )}

            {/* Deal Details */}
            {(workspace.deals || []).length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontWeight: 600, marginBottom: 6, color: "var(--c-ink)" }}>Deal Details</div>
                {workspace.deals.map(d => (
                  <div key={d.id} style={{ marginBottom: 4 }}>
                    {d.title} — ${Number(d.value).toLocaleString()} · {d.stage}
                  </div>
                ))}
              </div>
            )}
          </div>
        </details>
      </div>

      {/* Email Composer Modal */}
      </DashboardLayout.Content>
      {showComposer && (
        <AIEmailComposerSuite
          contactName={decoded}
          contactEmail={contactMeta?.email || ""}
          onClose={() => setShowComposer(false)}
          workspace={workspace}
          timeline={timeline}
        />
      )}
      </DashboardLayout>
    </div>
  );
}
