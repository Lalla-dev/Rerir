/* eslint-disable react-refresh/only-export-components */
import { useEffect, useRef, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { useDrawer } from "../context/DrawerContext";
import { motion, AnimatePresence } from "motion/react";
import { drawerTransition, drawerOverlayTransition } from "../lib/motion";
import { getWorkspace, getRelationshipScore, getTimeline, invalidateContactCache } from "../services/workspace";
import { updateFollowupStatus } from "../services/followups";
import UnifiedTimeline from "./UnifiedTimeline";
import { fmtShortDate } from "../lib/dates";
import type { Deal, Followup } from "../types";

// ─── Types ────────────────────────────────────────────────────────────────────

type WorkspaceData = {
  contact: string;
  counts: { memories: number; meetings: number; followups: number; deals: number };
  workspace_summary: string;
  timeline: { type: string; content: string; created_at: string | null }[];
  followups: { id: string; task: string; due_date: string; priority: string; status: string }[];
  deals: { id: string; title: string; value: number; stage: string }[];
};

type RelData = {
  analysis: string;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function extractField(text: string, label: string): string {
  const m = new RegExp(`${label}\\s*[:\\-]\\s*([^\\n]+)`, "i").exec(text);
  if (m) return m[1].replace(/\*\*/g, "").trim();
  const lines = text.split("\n").map(l => l.trim());
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].replace(/\*\*/g, "").toLowerCase().startsWith(label.toLowerCase())) {
      const next = lines[i + 1];
      if (next) return next.replace(/\*\*/g, "").trim();
    }
  }
  return "";
}

function parseScore(raw: string): number | null {
  const m = /(\d{1,3})/.exec(raw);
  return m ? Math.min(100, Math.max(0, parseInt(m[1], 10))) : null;
}

function scoreColor(score: number) {
  return score >= 70 ? "var(--c-green)" : score >= 40 ? "var(--c-amber)" : "var(--c-red)";
}

function daysUntil(d: string) {
  const t = new Date(); t.setHours(0, 0, 0, 0);
  return Math.ceil((new Date(d).getTime() - t.getTime()) / 86400000);
}

function extractSection(text: string, start: string, end?: string) {
  const si = text.indexOf(start);
  if (si === -1) return "";
  const from = si + start.length;
  const to   = end ? text.indexOf(end, from) : text.length;
  return text.substring(from, to === -1 ? text.length : to).trim();
}

function extractNextAction(summary: string): string {
  const na = extractSection(summary, "Recommended Next Action**");
  if (na) return na.replace(/\*\*/g, "").split("\n").map(l => l.trim()).filter(Boolean)[0] ?? "";
  // Fallback: grab first imperative sentence
  const match = /(?:^|\n)\s*([A-Z][^.!?]+(?:meeting|call|proposal|follow|send|schedule|reach|re-engage)[^.!?]+[.!?])/i.exec(summary);
  return match ? match[1].trim() : "";
}

function extractExecutiveBrief(summary: string): string {
  const exec = extractSection(summary, "Executive Summary**", "**2.");
  return (exec || summary.slice(0, 400)).replace(/\*\*/g, "").trim();
}

const STAGE_BADGE: Record<string, string> = {
  lead: "badge-neutral", qualified: "badge-blue", demo: "badge-blue",
  proposal: "badge-amber", negotiation: "badge-amber", won: "badge-green", lost: "badge-red",
};

// ─── Skeleton primitives ──────────────────────────────────────────────────────

function Sk({ w = "100%", h = 12 }: { w?: string | number; h?: number }) {
  return <div className="skel" style={{ width: w, height: h, borderRadius: 4, display: "block" }} />;
}

function SkeletonDrawer() {
  return (
    <div style={{ padding: "20px 20px 32px" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 24 }}>
        <div className="skel" style={{ width: 40, height: 40, borderRadius: "50%" }} />
        <div style={{ flex: 1 }}>
          <Sk w="55%" h={16} /><div style={{ height: 6 }} /><Sk w="35%" h={11} />
        </div>
      </div>
      {/* Score */}
      <div className="skel" style={{ height: 48, borderRadius: 8, marginBottom: 20 }} />
      {/* Next action */}
      <div className="skel" style={{ height: 56, borderRadius: 8, marginBottom: 20 }} />
      {/* Sections */}
      {[1, 2, 3].map(i => (
        <div key={i} style={{ marginBottom: 20 }}>
          <Sk w="30%" h={10} />
          <div style={{ height: 8 }} />
          {[90, 70, 80].map((w, j) => (
            <div key={j} style={{ marginBottom: 7 }}><Sk w={`${w}%`} h={11} /></div>
          ))}
        </div>
      ))}
    </div>
  );
}

// ─── Section wrapper ──────────────────────────────────────────────────────────

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{
        fontSize: "0.65rem", fontWeight: 700,
        textTransform: "uppercase", letterSpacing: "0.08em",
        color: "var(--c-ink-3)", marginBottom: 10,
      }}>
        {label}
      </div>
      {children}
    </div>
  );
}

// ─── Cache invalidation ───────────────────────────────────────────────────────
// Caching + dedup is handled by the shared cachedFetch layer in services/.
// This export is kept so existing callers (Capture.tsx, Workspace.tsx) don't break.

export function invalidateDrawerCache(contactName?: string) {
  if (contactName) {
    invalidateContactCache(contactName);
  }
  // If no contactName, callers don't need a full invalidation — the shared
  // cache has its own TTL. This matches previous behavior.
}

// ─── Main drawer ──────────────────────────────────────────────────────────────

export default function ContextDrawer() {
  const { contactName, close } = useDrawer();
  const drawerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);  // element that opened the drawer

  const [wsData,  setWsData]  = useState<WorkspaceData | null>(null);
  const [relData, setRelData] = useState<RelData | null>(null);
  const [datedTimeline, setDatedTimeline] = useState<{ type: string; content: string; created_at: string | null }[]>([]);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);
  const [completing, setCompleting] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  // Remember which element opened the drawer so we can restore focus on close
  useEffect(() => {
    if (contactName) {
      triggerRef.current = document.activeElement as HTMLElement;
    } else {
      // Drawer is closing — restore focus to the trigger
      triggerRef.current?.focus();
      triggerRef.current = null;
    }
  }, [contactName]);

  // ESC to close
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") close(); }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);

  // Focus trap — keep Tab inside the drawer while open
  useEffect(() => {
    if (!contactName) return;

    function onTab(e: KeyboardEvent) {
      if (e.key !== "Tab" || !drawerRef.current) return;
      const focusable = Array.from(
        drawerRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input, textarea, select, [tabindex]:not([tabindex="-1"])'
        )
      ).filter(el => !el.closest('[aria-hidden="true"]'));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last  = focusable[focusable.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first) { e.preventDefault(); last.focus(); }
      } else {
        if (document.activeElement === last)  { e.preventDefault(); first.focus(); }
      }
    }

    document.addEventListener("keydown", onTab);
    // Move focus into the drawer on open
    setTimeout(() => {
      const closeBtn = drawerRef.current?.querySelector<HTMLElement>('[aria-label="Close drawer"]');
      closeBtn?.focus();
    }, 50); // after CSS transition starts

    return () => document.removeEventListener("keydown", onTab);
  }, [contactName]);

  // Trap body scroll when drawer open
  useEffect(() => {
    if (contactName) document.body.style.overflow = "hidden";
    else             document.body.style.overflow = "";
    return () => { document.body.style.overflow = ""; };
  }, [contactName]);

  // Fetch data when contact changes — uses TTL cache
  const load = useCallback(async (name: string) => {
    setError(null);
    setLoading(true);
    setWsData(null);
    setRelData(null);
    setDatedTimeline([]);

    try {
      // Fetch workspace, dated timeline, and relationship score in parallel.
      // The shared cachedFetch layer in services/ deduplicates concurrent
      // requests and caches results with a 5-minute TTL, so even if
      // Workspace.tsx or Dashboard also request these, only one HTTP call fires.
      const [ws, tl, rel] = await Promise.all([
        getWorkspace(name),
        getTimeline(name).catch(() => ({ timeline: [] })),
        getRelationshipScore(name).catch(() => null),
      ]);
      setWsData(ws);
      setRelData(rel);
      setDatedTimeline(tl.timeline ?? []);
    } catch (err: unknown) {
      const e = err as { message?: string };
      setError(e?.message ?? "Failed to load customer data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (contactName) load(contactName);
    else { setWsData(null); setRelData(null); setDatedTimeline([]); setLoading(false); setError(null); }
  }, [contactName, load]);

  async function handleComplete(id: string) {
    if (!wsData) return;

    // Snapshot for rollback
    const snapshot = wsData;

    // Optimistic update — mark the followup as done in local state immediately
    setCompleting(id);
    setWsData(prev => prev ? {
      ...prev,
      followups: prev.followups.map(f => f.id === id ? { ...f, status: "done" } : f),
    } : prev);

    try {
      await updateFollowupStatus(id, "done");
      // Invalidate cache so next open gets fresh data
      invalidateDrawerCache(contactName!);
    } catch {
      // Rollback — restore the snapshot
      setWsData(snapshot);
    } finally {
      setCompleting(null);
    }
  }

  const isOpen = !!contactName;

  // ── Derived values ──────────────────────────────────────────────────────────

  const summary      = wsData?.workspace_summary ?? "";
  const execBrief    = summary ? extractExecutiveBrief(summary) : "";
  const nextAction   = summary ? extractNextAction(summary) : "";
  const openFollowups = (wsData?.followups ?? []).filter(f => f.status === "open");
  const activeDeals   = (wsData?.deals ?? []).filter(d => !["won","lost"].includes(d.stage));

  // Last activity — most recent event with a real timestamp (from /timeline endpoint)
  const lastActivity: string | null = (() => {
    const dates = datedTimeline
      .map(e => e.created_at)
      .filter(Boolean)
      .sort()
      .reverse();
    return dates[0] ?? null;
  })();

  function fmtLastActivity(iso: string): string {
    const d = new Date(iso);
    const days = Math.floor((now - d.getTime()) / 86400000);
    if (days === 0) return "today";
    if (days === 1) return "yesterday";
    if (days < 7)  return `${days}d ago`;
    if (days < 30) return `${Math.floor(days / 7)}w ago`;
    return fmtShortDate(iso);
  }

  const relAnalysis  = relData?.analysis ?? "";
  const rawScore     = relAnalysis ? extractField(relAnalysis, "Relationship Score") : "";
  const buyingIntent = relAnalysis ? extractField(relAnalysis, "Buying Intent") : "";
  const riskLevel    = relAnalysis ? extractField(relAnalysis, "Risk Level") : "";
  const reasoning    = relAnalysis ? extractField(relAnalysis, "Reasoning") : "";
  const score        = rawScore ? parseScore(rawScore) : null;

  // Risk badge
  const riskBadge = (r: string) => {
    const lo = r.toLowerCase();
    if (lo.includes("low"))  return "badge-green";
    if (lo.includes("high")) return "badge-red";
    return "badge-amber";
  };

  return (
    <>
      {/* ── Backdrop ── */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            className="drawer-backdrop open"
            style={{ transition: "none" }}
            onClick={close}
            aria-hidden="true"
            {...drawerOverlayTransition}
          />
        )}
      </AnimatePresence>

      {/* ── Drawer panel ── */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label={contactName ? `${contactName} — Customer Intelligence` : "Customer Intelligence"}
            className="context-drawer open"
            style={{ transition: "none" }}
            {...drawerTransition}
          >
        {/* Sticky header */}
        <div className="drawer-header">
          <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
            <div className="avatar avatar-md" style={{ flexShrink: 0, fontWeight: 800, fontSize: "0.9rem" }}>
              {contactName?.charAt(0).toUpperCase()}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: "1rem", fontWeight: 700, letterSpacing: "-0.02em", color: "var(--c-ink)", lineHeight: 1.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {contactName}
              </div>
              <div style={{ fontSize: "0.72rem", color: "var(--c-ink-3)", marginTop: 2, display: "flex", gap: 8, alignItems: "center" }}>
                {!loading && wsData ? (
                  <>
                    <span>{wsData.counts.meetings} meeting{wsData.counts.meetings !== 1 ? "s" : ""} · {wsData.counts.deals} deal{wsData.counts.deals !== 1 ? "s" : ""}</span>
                    {lastActivity && (
                      <>
                        <span style={{ color: "var(--c-border-md)" }}>·</span>
                        <span>Active {fmtLastActivity(lastActivity)}</span>
                      </>
                    )}
                  </>
                ) : (
                  <span>Loading…</span>
                )}
              </div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
            {contactName && (
              <Link
                to={`/people/${encodeURIComponent(contactName)}`}
                onClick={close}
                className="btn btn-ghost btn-sm"
                style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", whiteSpace: "nowrap" }}
                title="Open full workspace"
              >
                Full view →
              </Link>
            )}
            <button className="btn btn-ghost btn-sm" onClick={close} aria-label="Close drawer" style={{ flexShrink: 0, fontSize: 18, lineHeight: 1, padding: "4px 8px" }}>
              ×
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="drawer-body">
          {loading && <SkeletonDrawer />}

          {!loading && error && (
            <div style={{ padding: "20px 20px 0" }}>
              <div className="error-box">
                <span>{error}</span>
                <button className="btn btn-xs btn-danger" onClick={() => contactName && load(contactName)}>Retry</button>
              </div>
            </div>
          )}

          {!loading && !error && wsData && (
            <div style={{ padding: "16px 20px 40px" }}>

              {/* ── Relationship Score bar ── */}
              {score !== null && (
                <div style={{
                  background: "var(--c-subtle)", border: "1px solid var(--c-border)",
                  borderRadius: "var(--r-md)", padding: "12px 14px", marginBottom: 16,
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 7 }}>
                    <span style={{ fontSize: "0.72rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--c-ink-3)" }}>
                      Relationship Health
                    </span>
                    <span style={{ fontSize: "1.1rem", fontWeight: 800, color: scoreColor(score), letterSpacing: "-0.03em", fontVariantNumeric: "tabular-nums" }}>
                      {score}<span style={{ fontSize: "0.72rem", color: "var(--c-ink-3)", fontWeight: 400 }}>/100</span>
                    </span>
                  </div>
                  <div className="score-bar" style={{ height: 4 }}>
                    <div className="score-fill" style={{ width: `${score}%`, background: scoreColor(score) }} />
                  </div>
                  {(buyingIntent || riskLevel) && (
                    <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                      {buyingIntent && (
                        <span style={{ fontSize: "0.72rem", color: "var(--c-ink-3)" }}>
                          Intent: <strong style={{ color: "var(--c-ink)" }}>{buyingIntent}</strong>
                        </span>
                      )}
                      {riskLevel && (
                        <>
                          {buyingIntent && <span style={{ color: "var(--c-border-md)" }}>·</span>}
                          <span className={`badge ${riskBadge(riskLevel)}`}>{riskLevel} risk</span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* ── Section 2: Recommended Next Action (most prominent) ── */}
              {nextAction && (
                <div style={{
                  background: "var(--c-ink)", color: "white",
                  borderRadius: "var(--r-md)", padding: "14px 16px", marginBottom: 20,
                }}>
                  <div style={{ fontSize: "0.65rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", opacity: 0.55, marginBottom: 6 }}>
                    Recommended Action
                  </div>
                  <div style={{ fontSize: "0.85rem", fontWeight: 600, lineHeight: 1.45 }}>
                    {nextAction}
                  </div>
                </div>
              )}

              {/* ── Section 1: Executive Brief ── */}
              {execBrief && (
                <Section label="Executive Brief">
                  <p style={{ margin: 0, fontSize: "0.82rem", lineHeight: 1.7, color: "var(--c-ink-2)" }}>
                    {execBrief.length > 500 ? execBrief.slice(0, 500) + "…" : execBrief}
                  </p>
                </Section>
              )}

              {/* ── Section 3: Open Opportunities ── */}
              <Section label={`Open Opportunities${activeDeals.length ? ` · ${activeDeals.length}` : ""}`}>
                {activeDeals.length === 0 ? (
                  <p style={{ fontSize: "0.78rem", color: "var(--c-ink-3)", margin: 0, fontStyle: "italic" }}>No active deals.</p>
                ) : (
                  <div style={{ display: "grid", gap: 6 }}>
                    {activeDeals.map((d, i) => (
                      <div key={d.id ?? i} style={{
                        display: "flex", alignItems: "center", gap: 10,
                        padding: "8px 10px", border: "1px solid var(--c-border)",
                        borderRadius: "var(--r-md)", background: "var(--c-surface)",
                      }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: "0.82rem", fontWeight: 500, color: "var(--c-ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {d.title}
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 7, flexShrink: 0 }}>
                          <span className={`badge ${STAGE_BADGE[d.stage] ?? "badge-neutral"}`} style={{ textTransform: "capitalize" }}>{d.stage}</span>
                          <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--c-ink)", fontVariantNumeric: "tabular-nums" }}>
                            ${Number(d.value).toLocaleString()}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Section>

              {/* ── Section 4: Follow-ups ── */}
              <Section label={`Follow-ups${openFollowups.length ? ` · ${openFollowups.length} open` : ""}`}>
                {openFollowups.length === 0 ? (
                  <p style={{ fontSize: "0.78rem", color: "var(--c-ink-3)", margin: 0, fontStyle: "italic" }}>No open follow-ups.</p>
                ) : (
                  <div style={{ display: "grid", gap: 5 }}>
                    {openFollowups.slice(0, 5).map((f, i) => {
                      const days    = daysUntil(f.due_date);
                      const overdue = days < 0;
                      const pc = f.priority === "high" ? "var(--c-red)" : f.priority === "medium" ? "var(--c-amber)" : "var(--c-green)";
                      return (
                        <div key={f.id ?? i} style={{
                          display: "flex", alignItems: "flex-start", gap: 8,
                          padding: "8px 10px",
                          border: `1px solid ${overdue ? "#FECACA" : "var(--c-border)"}`,
                          borderRadius: "var(--r-md)",
                          background: overdue ? "var(--c-red-bg)" : "var(--c-surface)",
                        }}>
                          <div style={{ width: 6, height: 6, borderRadius: "50%", background: pc, flexShrink: 0, marginTop: 5 }} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: "0.8rem", fontWeight: 500, color: "var(--c-ink)", lineHeight: 1.4, marginBottom: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {f.task}
                            </div>
                            <div style={{ fontSize: "0.68rem", color: overdue ? "var(--c-red)" : "var(--c-ink-3)", fontWeight: overdue ? 600 : 400 }}>
                              {overdue ? `${Math.abs(days)}d overdue` : days === 0 ? "Due today" : `Due in ${days}d`}
                            </div>
                          </div>
                          <button
                            className="btn btn-secondary btn-xs"
                            disabled={completing === f.id}
                            onClick={() => handleComplete(f.id)}
                            style={{ flexShrink: 0, marginLeft: "auto" }}
                            aria-label={`Complete follow-up: ${f.task}`}
                          >
                            {completing === f.id ? "…" : "Done"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Section>

              {/* ── Section 5: Unified Activity Timeline — uses dated /timeline data ── */}
              <Section label="Activity Timeline">
                <UnifiedTimeline
                  events={datedTimeline}
                  followups={(wsData?.followups ?? []) as Followup[]}
                  deals={(wsData?.deals ?? []) as Deal[]}
                  compact
                  limit={8}
                  showLiveStrip={false}
                  contactName={contactName ?? undefined}
                  onRefresh={() => { if (contactName) load(contactName); }}
                />
              </Section>

              {/* ── Section 6: Reasoning only — Buying Intent + Risk already shown above ── */}
              {relData && reasoning && (
                <Section label="AI Reasoning">
                  <p style={{ margin: 0, fontSize: "0.78rem", lineHeight: 1.65, color: "var(--c-ink-2)" }}>{reasoning}</p>
                </Section>
              )}
            </div>
          )}
        </div>
      </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
