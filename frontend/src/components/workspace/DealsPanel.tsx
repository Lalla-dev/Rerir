import { useState } from "react";
import { updateDeal, deleteDeal } from "../../services/workspace";
import { Label } from "./WorkspacePrimitives";
import type { Deal } from "../../types";

const STAGE_COLORS: Record<string, string> = {
  lead: "badge-neutral", qualified: "badge-blue", demo: "badge-blue",
  proposal: "badge-amber", negotiation: "badge-amber", won: "badge-green", lost: "badge-red",
};

export function DealsPanel({ deals, onRefresh }: { deals: Deal[]; onRefresh?: () => void }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editValue, setEditValue] = useState("");
  const [editStage, setEditStage] = useState("lead");
  const [saving, setSaving] = useState(false);

  if (!deals || deals.length === 0) {
    return (
      <div className="card">
        <Label>Deals</Label>
        <div className="empty" style={{ padding: "20px 0" }}>
          <p className="empty-desc">No deals for this contact.</p>
        </div>
      </div>
    );
  }

  const totalValue = deals.reduce((s, d) => s + Number(d.value || 0), 0);

  async function handleSave(id: string) {
    setSaving(true);
    try {
      await updateDeal(id, { title: editTitle, value: Number(editValue), stage: editStage });
      if (onRefresh) onRefresh();
      setEditingId(null);
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this deal?")) return;
    setSaving(true);
    try {
      await deleteDeal(id);
      if (onRefresh) onRefresh();
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card">
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
        <Label style={{ marginBottom: 0, flex: 1 }}>Deals</Label>
        <span style={{ fontSize: "0.72rem", color: "var(--c-ink-3)" }}>
          ${totalValue.toLocaleString()}
        </span>
        <span className="badge badge-neutral">{deals.length}</span>
      </div>
      <div style={{ display: "grid", gap: 6 }}>
        {deals.map((d, i) => {
          if (editingId === d.id) {
            return (
              <div key={d.id ?? i} style={{
                padding: "9px 11px", border: "1px solid var(--c-primary)",
                borderRadius: "var(--r-md)", background: "var(--c-bg)",
              }}>
                <input
                  type="text"
                  className="form-input"
                  value={editTitle}
                  onChange={e => setEditTitle(e.target.value)}
                  style={{ width: "100%", fontSize: "0.83rem", marginBottom: 6 }}
                />
                <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                  <input
                    type="number"
                    className="form-input"
                    value={editValue}
                    onChange={e => setEditValue(e.target.value)}
                    style={{ flex: 1, fontSize: "0.83rem" }}
                  />
                  <select
                    className="form-input"
                    value={editStage}
                    onChange={e => setEditStage(e.target.value)}
                    style={{ flex: 1, fontSize: "0.83rem" }}
                  >
                    {Object.keys(STAGE_COLORS).map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                  <button className="btn btn-sm btn-ghost" onClick={() => setEditingId(null)} disabled={saving}>Cancel</button>
                  <button className="btn btn-sm btn-primary" onClick={() => handleSave(d.id!)} disabled={saving}>{saving ? "Saving..." : "Save"}</button>
                </div>
              </div>
            );
          }

          return (
            <div key={d.id ?? i} className="timeline-event-row" style={{
              display: "flex", alignItems: "center", gap: 10,
              padding: "9px 11px",
              border: "1px solid var(--c-border)",
              borderRadius: "var(--r-md)",
              background: "var(--c-surface)",
              position: "relative"
            }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: "0.83rem", fontWeight: 500, color: "var(--c-ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {d.title}
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                <span className={`badge ${STAGE_COLORS[d.stage] ?? "badge-neutral"}`} style={{ textTransform: "capitalize" as const }}>
                  {d.stage}
                </span>
                <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--c-ink)", fontVariantNumeric: "tabular-nums" }}>
                  ${Number(d.value).toLocaleString()}
                </span>
              </div>
              <div className="row-actions" style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", display: "none", gap: 4, background: "var(--c-surface)", padding: "2px 4px", borderRadius: 4 }}>
                <button className="btn btn-xs btn-ghost" onClick={() => {
                  setEditingId(d.id!); setEditTitle(d.title); setEditValue(String(d.value)); setEditStage(d.stage);
                }}>Edit</button>
                <button className="btn btn-xs btn-ghost" style={{ color: "var(--c-red)" }} onClick={() => handleDelete(d.id!)}>Del</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
