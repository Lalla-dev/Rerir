import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { getRelationshipContext, saveRelationshipContext } from "../services/workspace";
import type { RelationshipContextData } from "../types";

export default function AIRelationshipCenter({ contactName }: { contactName: string }) {
  const [context, setContext] = useState<RelationshipContextData | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [draft, setDraft] = useState<RelationshipContextData | null>(null);

  useEffect(() => {
    let active = true;
    getRelationshipContext(contactName).then((res) => {
      if (active) {
        setContext(res.context);
        setDraft(res.context);
        setLoading(false);
      }
    }).catch(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [contactName]);

  async function handleSave() {
    if (!draft) return;
    setSaving(true);
    try {
      await saveRelationshipContext(contactName, draft);
      setContext(draft);
      setEditing(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="card animate-pulse bg-zinc-800/40" style={{ padding: "24px", marginBottom: 24 }}>
        Loading Relationship Context...
      </div>
    );
  }

  if (!context || !draft) {
    return <div>No context available.</div>;
  }

  if (editing) {
    return (
      <div className="card" style={{ padding: 24, marginBottom: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 16 }}>
          <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 700 }}>Edit Relationship Context</h2>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-sm btn-ghost" onClick={() => { setDraft(context); setEditing(false); }} disabled={saving}>Cancel</button>
            <button className="btn btn-sm btn-primary" onClick={handleSave} disabled={saving}>{saving ? "Saving..." : "Save Context"}</button>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
          <div>
            <label className="form-label">Score (0-100)</label>
            <input type="number" className="form-input" value={draft.score} onChange={e => setDraft({ ...draft, score: parseInt(e.target.value) || 0 })} />
          </div>
          <div>
            <label className="form-label">Health</label>
            <select className="form-input" value={draft.health} onChange={e => setDraft({ ...draft, health: e.target.value as RelationshipContextData["health"] })}>
              <option value="Stable">Stable</option>
              <option value="At Risk">At Risk</option>
              <option value="Growing">Growing</option>
              <option value="Champion">Champion</option>
            </select>
          </div>
          <div>
            <label className="form-label">Champion</label>
            <input type="text" className="form-input" value={draft.champion} onChange={e => setDraft({ ...draft, champion: e.target.value })} />
          </div>
          <div>
            <label className="form-label">Decision Maker</label>
            <input type="text" className="form-input" value={draft.decision_maker} onChange={e => setDraft({ ...draft, decision_maker: e.target.value })} />
          </div>
          <div style={{ gridColumn: "1 / -1" }}>
            <label className="form-label">Known Risks</label>
            <textarea className="form-input" style={{ minHeight: 60 }} value={draft.known_risks} onChange={e => setDraft({ ...draft, known_risks: e.target.value })} />
          </div>
          <div style={{ gridColumn: "1 / -1" }}>
            <label className="form-label">Known Opportunities</label>
            <textarea className="form-input" style={{ minHeight: 60 }} value={draft.known_opportunities} onChange={e => setDraft({ ...draft, known_opportunities: e.target.value })} />
          </div>
          <div style={{ gridColumn: "1 / -1" }}>
            <label className="form-label">Political Notes</label>
            <textarea className="form-input" style={{ minHeight: 60 }} value={draft.political_notes} onChange={e => setDraft({ ...draft, political_notes: e.target.value })} />
          </div>
          <div style={{ gridColumn: "1 / -1" }}>
            <label className="form-label">Strategic Notes</label>
            <textarea className="form-input" style={{ minHeight: 60 }} value={draft.strategic_notes} onChange={e => setDraft({ ...draft, strategic_notes: e.target.value })} />
          </div>
          <div style={{ gridColumn: "1 / -1" }}>
            <label className="form-label">Next Steps</label>
            <textarea className="form-input" style={{ minHeight: 60 }} value={draft.next_steps} onChange={e => setDraft({ ...draft, next_steps: e.target.value })} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="card fade-in" style={{ padding: 16, background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: "var(--r-lg)", boxShadow: "var(--s-md)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 20 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800, color: "var(--c-ink)", letterSpacing: "-0.03em" }}>
            Relationship Context
          </h2>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {saveSuccess && <span className="badge badge-green fade-in" style={{ fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4 }}><CheckCircle2 size={14} /> Saved!</span>}
          <button className="btn btn-sm btn-ghost" style={{ padding: "4px 8px" }} onClick={() => setEditing(true)}>Edit</button>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        
        {/* Core Metrics */}
        <div style={{ background: "var(--c-bg)", padding: 16, borderRadius: "var(--r-md)", border: "1px solid var(--c-border)" }}>
          <div style={{ fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase", color: "var(--c-ink-3)", marginBottom: 10 }}>Score & Health</div>
          <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
            <div>
              <div style={{ fontSize: "2.2rem", fontWeight: 800, color: context.score >= 70 ? "var(--c-green)" : context.score >= 40 ? "var(--c-amber)" : "var(--c-red)", lineHeight: 1 }}>
                {context.score || 0}
              </div>
            </div>
            <div style={{ width: 1, height: 40, background: "var(--c-border)" }} />
            <div>
              <div style={{ fontSize: "1rem", fontWeight: 600, color: "var(--c-ink)" }}>{context.health || "Stable"}</div>
            </div>
          </div>
        </div>

        {/* Key People */}
        <div style={{ background: "var(--c-bg)", padding: 16, borderRadius: "var(--r-md)", border: "1px solid var(--c-border)" }}>
          <div style={{ fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase", color: "var(--c-ink-3)", marginBottom: 10 }}>Key People</div>
          <div style={{ display: "grid", gap: 8 }}>
            <div>
              <span style={{ fontSize: "0.75rem", color: "var(--c-ink-3)" }}>Champion: </span>
              <span style={{ fontSize: "0.85rem", fontWeight: 500, color: "var(--c-ink)" }}>{context.champion || "Unknown"}</span>
            </div>
            <div>
              <span style={{ fontSize: "0.75rem", color: "var(--c-ink-3)" }}>Decision Maker: </span>
              <span style={{ fontSize: "0.85rem", fontWeight: 500, color: "var(--c-ink)" }}>{context.decision_maker || "Unknown"}</span>
            </div>
          </div>
        </div>

        {/* Risks & Opportunities */}
        <div style={{ background: "var(--c-bg)", padding: 16, borderRadius: "var(--r-md)", border: "1px solid var(--c-border)" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div>
              <div style={{ fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase", color: "var(--c-red)", marginBottom: 8 }}>Known Risks</div>
              <p style={{ fontSize: "0.85rem", color: "var(--c-ink-2)", margin: 0, whiteSpace: "pre-wrap" }}>{context.known_risks || "None noted"}</p>
            </div>
            <div>
              <div style={{ fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase", color: "var(--c-green)", marginBottom: 8 }}>Known Opportunities</div>
              <p style={{ fontSize: "0.85rem", color: "var(--c-ink-2)", margin: 0, whiteSpace: "pre-wrap" }}>{context.known_opportunities || "None noted"}</p>
            </div>
          </div>
        </div>

        {/* Notes */}
        <div style={{ background: "var(--c-bg)", padding: 16, borderRadius: "var(--r-md)", border: "1px solid var(--c-border)" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div>
              <div style={{ fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase", color: "var(--c-ink-3)", marginBottom: 8 }}>Political Notes</div>
              <p style={{ fontSize: "0.85rem", color: "var(--c-ink-2)", margin: 0, whiteSpace: "pre-wrap" }}>{context.political_notes || "None"}</p>
            </div>
            <div>
              <div style={{ fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase", color: "var(--c-ink-3)", marginBottom: 8 }}>Strategic Notes</div>
              <p style={{ fontSize: "0.85rem", color: "var(--c-ink-2)", margin: 0, whiteSpace: "pre-wrap" }}>{context.strategic_notes || "None"}</p>
            </div>
          </div>
        </div>

        {/* Next Steps */}
        <div style={{ background: "var(--c-bg)", padding: 16, borderRadius: "var(--r-md)", border: "1px solid var(--c-border)" }}>
          <div style={{ fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase", color: "var(--c-ink-3)", marginBottom: 8 }}>Next Steps</div>
          <p style={{ fontSize: "0.85rem", color: "var(--c-ink-2)", margin: 0, whiteSpace: "pre-wrap" }}>{context.next_steps || "None"}</p>
        </div>

      </div>
    </div>
  );
}
