import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { updateFollowup, updateFollowupStatus, deleteFollowup } from "../../services/workspace";
import { Label } from "./WorkspacePrimitives";
import type { Followup } from "../../types";

export function FollowupsPanel({ followups, onRefresh }: { followups: Followup[]; onRefresh?: () => void }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTask, setEditTask] = useState("");
  const [editDue, setEditDue] = useState("");
  const [saving, setSaving] = useState(false);

  const [now] = useState(() => Date.now());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const showError = (msg: string) => {
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg(null), 3000);
  };

  if (!followups || followups.length === 0) {
    return (
      <div className="card">
        <Label>Follow-ups</Label>
        <div className="empty" style={{ padding: "20px 0" }}>
          <p className="empty-desc">No follow-ups for this contact.</p>
        </div>
      </div>
    );
  }

  const open = followups.filter(f => f.status === "open");
  const done = followups.filter(f => f.status === "done");

  async function handleSave(id: string, original: Followup) {
    setSaving(true);
    try {
      await updateFollowup(id, { task: editTask, due_date: editDue, priority: original.priority, status: original.status });
      if (onRefresh) onRefresh();
      setEditingId(null);
    } catch (err) {
      console.error(err);
      showError("Offline. Change reverted.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleStatus(id: string, newStatus: string) {
    try {
      await updateFollowupStatus(id, newStatus);
      if (onRefresh) onRefresh();
    } catch (err) {
      console.error(err);
      showError("Offline. Change reverted.");
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this follow-up?")) return;
    try {
      await deleteFollowup(id);
      if (onRefresh) onRefresh();
    } catch (err) {
      console.error(err);
      showError("Offline. Action failed.");
    }
  }

  return (
    <div className="card">
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
        <Label style={{ marginBottom: 0, flex: 1 }}>Follow-ups</Label>
        {open.length > 0 && <span className="badge badge-amber">{open.length} open</span>}
      </div>
      {errorMsg && (
        <div style={{ padding: "8px 12px", background: "var(--c-red-bg)", color: "var(--c-red)", borderRadius: 6, fontSize: "0.8rem", marginBottom: 12, border: "1px solid #FECACA" }}>
          ⚠ {errorMsg}
        </div>
      )}
      <div style={{ display: "grid", gap: 5 }}>
        {open.map((f, i) => {
          if (editingId === f.id) {
            return (
              <div key={f.id ?? i} style={{
                padding: "9px 11px", border: "1px solid var(--c-primary)",
                borderRadius: "var(--r-md)", background: "var(--c-bg)",
              }}>
                <input
                  type="text"
                  className="form-input"
                  value={editTask}
                  onChange={e => setEditTask(e.target.value)}
                  style={{ width: "100%", fontSize: "0.83rem", marginBottom: 6 }}
                />
                <input
                  type="date"
                  className="form-input"
                  value={editDue}
                  onChange={e => setEditDue(e.target.value)}
                  style={{ width: "100%", fontSize: "0.83rem", marginBottom: 8 }}
                />
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                  <button className="btn btn-sm btn-ghost" onClick={() => setEditingId(null)} disabled={saving}>Cancel</button>
                  <button className="btn btn-sm btn-primary" onClick={() => handleSave(f.id!, f)} disabled={saving}>{saving ? "Saving..." : "Save"}</button>
                </div>
              </div>
            );
          }

          const days    = Math.ceil((new Date(f.due_date).getTime() - now) / 86400000);
          const overdue = days < 0;
          return (
            <div key={f.id ?? i} className="timeline-event-row" style={{
              display: "flex", alignItems: "flex-start", gap: 9,
              padding: "9px 11px",
              border: `1px solid ${overdue ? "#FECACA" : "var(--c-border)"}`,
              borderRadius: "var(--r-md)",
              background: overdue ? "var(--c-red-bg)" : "var(--c-surface)",
              position: "relative"
            }}>
              <div style={{
                width: 14, height: 14, borderRadius: "50%",
                border: "1px solid var(--c-border)",
                cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                flexShrink: 0, marginTop: 2, background: "var(--c-surface)"
              }} onClick={() => handleToggleStatus(f.id!, "done")}>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: "0.82rem", fontWeight: 500, color: "var(--c-ink)", lineHeight: 1.4, marginBottom: 2 }}>
                  {f.task}
                </div>
                <div style={{
                  fontSize: "0.7rem",
                  color: overdue ? "var(--c-red)" : "var(--c-ink-3)",
                  fontWeight: overdue ? 600 : 400,
                }}>
                  {overdue ? `${Math.abs(days)}d overdue` : days === 0 ? "Due today" : `Due in ${days}d`}
                </div>
              </div>
              <div className="row-actions" style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", display: "none", gap: 4, background: "var(--c-surface)", padding: "2px 4px", borderRadius: 4 }}>
                <button className="btn btn-xs btn-ghost" onClick={() => {
                  setEditingId(f.id!); setEditTask(f.task); setEditDue(f.due_date);
                }}>Edit</button>
                <button className="btn btn-xs btn-ghost" style={{ color: "var(--c-red)" }} onClick={() => handleDelete(f.id!)}>Del</button>
              </div>
            </div>
          );
        })}

        {done.length > 0 && (
          <>
            <div style={{ borderTop: "1px solid var(--c-border)", margin: "4px 0" }} />
            {done.map((f, i) => (
              <div key={f.id ?? i} className="timeline-event-row" style={{
                display: "flex", alignItems: "center", gap: 9,
                padding: "6px 11px", borderRadius: "var(--r-md)", opacity: 0.5,
                position: "relative"
              }}>
                <span 
                  style={{ fontSize: 11, color: "var(--c-green)", flexShrink: 0, cursor: "pointer" }}
                  onClick={() => handleToggleStatus(f.id!, "open")}
                  title="Reopen"
                ><CheckCircle2 size={16} /></span>
                <span style={{ fontSize: "0.8rem", color: "var(--c-ink-2)", textDecoration: "line-through", flex: 1 }}>{f.task}</span>
                <div className="row-actions" style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", display: "none", gap: 4, background: "var(--c-surface)", padding: "2px 4px", borderRadius: 4 }}>
                  <button className="btn btn-xs btn-ghost" style={{ color: "var(--c-red)" }} onClick={() => handleDelete(f.id!)}>Del</button>
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
