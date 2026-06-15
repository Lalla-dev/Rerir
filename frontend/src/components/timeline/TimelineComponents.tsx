import React, { useState } from "react";
import { daysUntil, daysSince, relativeDate } from "../../lib/dates";
import { updateMemory, deleteMemory, updateMeeting, deleteMeeting, invalidateContactCache } from "../../services/workspace";
import api from "../../services/api";
import { STAGE_BADGE, STAGE_LABEL } from "../../lib/timeline-builder";
import type { RawEvent, Followup, Deal, TimelineItem } from "../../lib/timeline-builder";

type KindConfig = {
  label:      string;
  dotBg:      string;
  dotBorder:  string;
  labelColor: string;
  dotContent: string;
  dotSize:    number;
};

const KIND_CONFIG: Record<TimelineItem["kind"], KindConfig> = {
  meeting: {
    label:      "Meeting",
    dotBg:      "var(--c-blue)",
    dotBorder:  "var(--c-blue)",
    labelColor: "var(--c-blue)",
    dotContent: "●",
    dotSize:    26,
  },
  memory: {
    label:      "Note",
    dotBg:      "var(--c-surface)",
    dotBorder:  "var(--c-border-md)",
    labelColor: "var(--c-ink-3)",
    dotContent: "◎",
    dotSize:    20,
  },
  followup: {
    label:      "Task",
    dotBg:      "var(--c-surface)",
    dotBorder:  "var(--c-border)",
    labelColor: "var(--c-ink-3)",
    dotContent: "✓",
    dotSize:    20,
  },
  deal: {
    label:      "Deal",
    dotBg:      "var(--c-green-bg)",
    dotBorder:  "#86EFAC",
    labelColor: "var(--c-green)",
    dotContent: "$",
    dotSize:    20,
  },
};

export function LastContactBanner({ events, compact }: { events: RawEvent[]; compact: boolean }) {
  const lastMeeting = events
    .filter(e => e.type === "meeting" && e.created_at)
    .map(e => e.created_at!)
    .sort()
    .reverse()[0] ?? null;

  const lastAny = events
    .filter(e => e.created_at)
    .map(e => e.created_at!)
    .sort()
    .reverse()[0] ?? null;

  if (!lastAny) return null;

  const sinceMeeting = lastMeeting ? daysSince(lastMeeting) : null;
  const sinceAny     = daysSince(lastAny);

  const threshold = compact ? 14 : 3;
  if (sinceAny < threshold) return null;

  const isAtRisk = sinceMeeting !== null && sinceMeeting > 30;
  const color    = isAtRisk ? "var(--c-red)" : sinceAny > 14 ? "var(--c-amber)" : "var(--c-ink-3)";

  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 10,
      padding: compact ? "8px 10px" : "9px 12px",
      background: isAtRisk ? "var(--c-red-bg)" : "var(--c-subtle)",
      border: `1px solid ${isAtRisk ? "#FECACA" : "var(--c-border)"}`,
      borderRadius: "var(--r-md)",
      marginBottom: compact ? 12 : 16,
    }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        {sinceMeeting !== null ? (
          <span style={{ fontSize: compact ? "0.72rem" : "0.78rem", color, fontWeight: isAtRisk ? 600 : 400 }}>
            Last meeting{" "}
            <strong style={{ color }}>
              {sinceMeeting === 0 ? "today" : sinceMeeting === 1 ? "yesterday" : `${sinceMeeting} days ago`}
            </strong>
            {sinceAny !== sinceMeeting && (
              <span style={{ color: "var(--c-ink-3)", fontWeight: 400 }}>
                {" "}· last activity {sinceAny === 0 ? "today" : `${sinceAny}d ago`}
              </span>
            )}
          </span>
        ) : (
          <span style={{ fontSize: compact ? "0.72rem" : "0.78rem", color, fontWeight: 400 }}>
            Last activity{" "}
            <strong style={{ color }}>
              {sinceAny === 0 ? "today" : sinceAny === 1 ? "yesterday" : `${sinceAny} days ago`}
            </strong>
            {" "}· no meetings on record
          </span>
        )}
      </div>
    </div>
  );
}

export function LiveStrip({ followups, deals, compact }: {
  followups: Followup[];
  deals:     Deal[];
  compact:   boolean;
}) {
  const openFollowups = followups.filter(f => f.status === "open");
  const activeDeals   = deals.filter(d => !["won", "lost"].includes(d.stage));

  if (openFollowups.length === 0 && activeDeals.length === 0) return null;

  const maxTasks = compact ? 3 : 8;
  const maxDeals = compact ? 2 : 4;

  return (
    <div style={{
      background: "var(--c-subtle)",
      border: "1px solid var(--c-border)",
      borderRadius: "var(--r-md)",
      padding: compact ? "10px 12px" : "12px 14px",
      marginBottom: compact ? 14 : 18,
    }}>
      <div style={{
        fontSize: "0.6rem", fontWeight: 700, textTransform: "uppercase",
        letterSpacing: "0.09em", color: "var(--c-ink-3)", marginBottom: 9,
      }}>
        Current Status
      </div>
      <div style={{ display: "grid", gap: 6 }}>
        {openFollowups.slice(0, maxTasks).map((f, i) => {
          const days    = daysUntil(f.due_date);
          const overdue = days < 0;
          const dotColor = f.priority === "high" ? "var(--c-red)"
                         : f.priority === "medium" ? "var(--c-amber)"
                         : "var(--c-ink-3)";
          return (
            <div key={f.id ?? i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ width: 5, height: 5, borderRadius: "50%", background: dotColor, flexShrink: 0 }} />
              <span style={{
                flex: 1, minWidth: 0, fontSize: compact ? "0.74rem" : "0.79rem",
                color: overdue ? "var(--c-red)" : "var(--c-ink)",
                fontWeight: overdue ? 600 : 400,
                overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
              }}>
                {f.task}
              </span>
              <span style={{
                fontSize: "0.63rem", fontWeight: overdue ? 700 : 400,
                color: overdue ? "var(--c-red)" : "var(--c-ink-3)", flexShrink: 0,
              }}>
                {overdue ? `${Math.abs(days)}d overdue` : days === 0 ? "Due today" : `Due ${days}d`}
              </span>
            </div>
          );
        })}

        {activeDeals.slice(0, maxDeals).map((d, i) => (
          <div key={d.id ?? i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 5, height: 5, borderRadius: "50%", background: "var(--c-blue)", flexShrink: 0 }} />
            <span style={{
              flex: 1, minWidth: 0, fontSize: compact ? "0.74rem" : "0.79rem",
              color: "var(--c-ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>
              {d.title}
            </span>
            <span className={`badge ${STAGE_BADGE[d.stage] ?? "badge-neutral"}`}
              style={{ fontSize: "0.6rem", flexShrink: 0, textTransform: "capitalize" }}>
              {STAGE_LABEL[d.stage] ?? d.stage}
            </span>
          </div>
        ))}

        {(openFollowups.length > maxTasks || activeDeals.length > maxDeals) && (
          <div style={{ fontSize: "0.67rem", color: "var(--c-ink-3)" }}>
            +{Math.max(0, openFollowups.length - maxTasks) + Math.max(0, activeDeals.length - maxDeals)} more
          </div>
        )}
      </div>
    </div>
  );
}

export function GapIndicator({ days }: { days: number }) {
  const isLong = days >= 60;
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 8,
      margin: "10px 0",
    }}>
      <div style={{
        width: 1, height: 18,
        background: isLong ? "#FECACA" : "var(--c-border)",
        marginLeft: 9,
        flexShrink: 0,
      }} />
      <span style={{
        fontSize: "0.63rem",
        color: isLong ? "var(--c-red)" : "var(--c-ink-3)",
        fontWeight: isLong ? 600 : 400,
        letterSpacing: "0.02em",
      }}>
        {days >= 60
          ? `${days} days with no activity`
          : `${days}-day gap`}
      </span>
    </div>
  );
}

export function InlineAddNote({ contactName, onRefresh, onCancel }: { contactName: string, onRefresh: () => void, onCancel: () => void }) {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSave() {
    if (!text.trim()) return;
    setLoading(true);
    try {
      await api.post("/memory", { contact: contactName, text });
      invalidateContactCache(contactName);
      onRefresh();
      onCancel();
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ padding: 12, border: "1px solid var(--c-border)", borderRadius: "var(--r-md)", background: "var(--c-surface)", marginTop: 8 }}>
      <textarea 
        className="form-input" 
        style={{ minHeight: 60, marginBottom: 8, fontSize: "0.85rem" }} 
        autoFocus
        value={text} 
        onChange={e => setText(e.target.value)} 
        placeholder="Type a new note..." 
      />
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
        <button className="btn btn-xs btn-ghost" onClick={onCancel} disabled={loading}>Cancel</button>
        <button className="btn btn-xs btn-primary" onClick={handleSave} disabled={loading || !text.trim()}>Save Note</button>
      </div>
    </div>
  );
}

export function EventRow({ item, isLast, compact, contactName, onRefresh, onShowAddNote }: {
  item:    TimelineItem;
  isLast:  boolean;
  compact: boolean;
  contactName?: string;
  onRefresh?: () => void;
  onShowAddNote?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  
  const [content, setContent] = useState(item.content);
  const [date, setDate] = useState(item.date ? item.date.split("T")[0] : "");

  const cfg      = KIND_CONFIG[item.kind];
  const dotSize  = compact ? Math.max(16, cfg.dotSize - 6) : cfg.dotSize;
  const lineLeft = Math.floor(dotSize / 2);
  const gap      = compact ? 10 : 14;
  const bodyFont = compact ? "0.75rem" : "0.83rem";
  const isMeeting = item.kind === "meeting";
  const isDone    = !!item.done;

  const canEdit = item.id && (item.kind === "memory" || item.kind === "meeting") && contactName && onRefresh;

  async function handleSave() {
    if (!canEdit) return;
    setSaving(true);
    try {
      if (item.kind === "memory") {
        await updateMemory(item.id!, {
          contact: contactName,
          text: content,
          category: item.category || "other",
          tags: item.tags || [],
          created_at: date ? new Date(date).toISOString() : item.date,
        });
      } else if (item.kind === "meeting") {
        await updateMeeting(item.id!, {
          contact: contactName,
          notes: content,
          created_at: date ? new Date(date).toISOString() : item.date,
        });
      }
      invalidateContactCache(contactName);
      onRefresh();
      
      setTimeout(() => {
        invalidateContactCache(contactName);
        onRefresh();
      }, 3000);

      setEditing(false);
    } catch {
      // ignore
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!canEdit) return;
    if (!confirm("Are you sure you want to delete this event?")) return;
    setSaving(true);
    try {
      if (item.kind === "memory") await deleteMemory(item.id!);
      else if (item.kind === "meeting") await deleteMeeting(item.id!);
      invalidateContactCache(contactName);
      onRefresh();
      
      setTimeout(() => {
        invalidateContactCache(contactName);
        onRefresh();
      }, 3000);
    } catch {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <div style={{
        padding: "12px", border: "1px solid var(--c-primary)", borderRadius: "var(--r-md)",
        background: "var(--c-bg)", marginBottom: isLast ? 0 : 16,
      }}>
        <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--c-ink-2)", marginBottom: 8 }}>
          Edit {item.kind === "meeting" ? "Meeting" : "Note"}
        </div>
        <textarea
          className="form-input"
          style={{ minHeight: 80, fontSize: "0.85rem", marginBottom: 8 }}
          value={content}
          onChange={e => setContent(e.target.value)}
          autoFocus
        />
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <div style={{ flex: 1 }}>
            <label className="form-label">Date</label>
            <input type="date" className="form-input" value={date} onChange={e => setDate(e.target.value)} />
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12 }}>
          <button className="btn btn-sm btn-ghost" onClick={() => setEditing(false)} disabled={saving}>Cancel</button>
          <button className="btn btn-sm btn-primary" onClick={handleSave} disabled={saving}>{saving ? "Saving..." : "Save"}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="timeline-event-row" style={{
      display: "flex", gap,
      paddingBottom: isLast ? 0 : (compact ? 12 : 16),
      position: "relative",
    }}>
      {!isLast && (
        <div style={{
          position: "absolute",
          left: lineLeft, top: dotSize, bottom: 0,
          width: 1, background: "var(--c-border)",
        }} />
      )}

      <div style={{
        width: dotSize, height: dotSize, borderRadius: "50%",
        flexShrink: 0, zIndex: 1,
        background: isDone ? "var(--c-surface)" : (isMeeting ? cfg.dotBg : cfg.dotBg),
        border: `${isMeeting && !isDone ? 2 : 1}px solid ${isDone ? "var(--c-border)" : cfg.dotBorder}`,
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: compact ? 7 : (isMeeting ? 8 : 8),
        color: isDone ? "var(--c-ink-3)" : (isMeeting ? "white" : cfg.labelColor),
        opacity: isDone ? 0.55 : 1,
      }}>
        {cfg.dotContent}
      </div>

      <div style={{ flex: 1, minWidth: 0, paddingTop: 1, opacity: isDone ? 0.65 : 1 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div style={{
            display: "flex", alignItems: "center", gap: 6,
            marginBottom: compact ? 2 : 3, flexWrap: "wrap",
          }}>
            <span style={{
              fontSize: compact ? "0.59rem" : "0.63rem",
              fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em",
              color: isDone ? "var(--c-ink-3)" : cfg.labelColor,
            }}>
              {cfg.label}
            </span>

            {item.date && (
              <span
                style={{ fontSize: compact ? "0.59rem" : "0.63rem", color: "var(--c-ink-3)", fontWeight: 400 }}
                title={item.absoluteDate}
              >
                {relativeDate(item.date)}
                {!compact && item.absoluteDate && (
                  <span style={{ opacity: 0.55 }}> · {item.absoluteDate}</span>
                )}
              </span>
            )}

            {item.meta && (
              <span className={`badge ${item.metaClass ?? "badge-neutral"}`} style={{ fontSize: "0.57rem" }}>
                {item.meta}
              </span>
            )}

            {item.category && !compact && (
              <span style={{
                fontSize: "0.57rem", padding: "1px 5px",
                borderRadius: 3,
                background: "var(--c-muted)", color: "var(--c-ink-3)",
                fontWeight: 500, textTransform: "capitalize",
              }}>
                {item.category}
              </span>
            )}
          </div>

          {canEdit && (
            <div className="row-actions" style={{ display: "flex", gap: 4 }}>
              <button className="btn btn-xs btn-ghost" onClick={() => setEditing(true)}>Edit</button>
              {onShowAddNote && <button className="btn btn-xs btn-ghost" onClick={onShowAddNote}>+ Note</button>}
              <button className="btn btn-xs btn-ghost" onClick={handleDelete} style={{ color: "var(--c-red)" }}>Del</button>
            </div>
          )}
        </div>

        <p style={{
          margin: 0, fontSize: bodyFont, lineHeight: 1.6,
          color: isDone ? "var(--c-ink-3)" : (isMeeting ? "var(--c-ink)" : "var(--c-ink-2)"),
          fontWeight: isMeeting && !isDone ? 500 : 400,
          textDecoration: isDone ? "line-through" : "none",
          ...(compact ? {
            overflow: "hidden", display: "-webkit-box",
            WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
          } as React.CSSProperties : {}),
        }}>
          {item.content}
        </p>

        {item.tags && item.tags.length > 0 && !compact && (
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 6 }}>
            {item.tags.slice(0, 5).map((tag, i) => (
              <span key={i} style={{
                fontSize: "0.6rem", padding: "1px 6px",
                borderRadius: 999,
                border: "1px solid var(--c-border)",
                color: "var(--c-ink-3)",
                background: "transparent",
              }}>
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function GroupHeader({ heading }: { heading: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, marginTop: 8 }}>
      <span style={{
        fontSize: "0.62rem", fontWeight: 700,
        textTransform: "uppercase", letterSpacing: "0.09em",
        color: "var(--c-ink-3)", whiteSpace: "nowrap",
      }}>
        {heading}
      </span>
      <div style={{ flex: 1, height: 1, background: "var(--c-border)" }} />
    </div>
  );
}
