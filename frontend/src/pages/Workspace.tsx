import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { getWorkspace, getTimeline } from "../services/workspace";
import AIRelationshipCenter from "../components/AIRelationshipCenter";
import UnifiedTimeline from "../components/UnifiedTimeline";
import { invalidateDrawerCache } from "../components/ContextDrawer";
import { fmtShortDate } from "../lib/dates";

// ─── Logic helpers ────────────────────────────────────────────────────────────

// ─── Primitive UI components ──────────────────────────────────────────────────

const S = {
  // Shared micro-label style — used everywhere for section labels
  label: {
    fontSize: "0.68rem",
    fontWeight: 700,
    textTransform: "uppercase" as const,
    letterSpacing: "0.07em",
    color: "var(--c-ink-3)",
  } as React.CSSProperties,
};

function Skel({ w = "100%", h = 12 }: { w?: string | number; h?: number }) {
  return <div className="skel" style={{ width: w, height: h }} />;
}

// Consistent section label — replaces the old inline SectionHeading
function Label({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{ ...S.label, marginBottom: 10, ...style }}>
      {children}
    </div>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement("textarea");
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <button
      onClick={handleCopy}
      className={`btn btn-secondary btn-xs${copied ? " btn-copied" : ""}`}
      style={copied ? { background: "var(--c-green-bg)", color: "var(--c-green)", borderColor: "#86EFAC" } : {}}
    >
      {copied ? "✓ Copied" : label}
    </button>
  );
}

// ─── AI Email Draft Card ──────────────────────────────────────────────────────

type EmailDraft = { contact: string; subject: string; email: string; next_action: string };

const INTENT_SUGGESTIONS = [
  "Follow up after meeting",
  "Handle objection",
  "Schedule demo",
  "Close deal",
  "Re-engage cold lead"
];

const TONES = ["professional", "warm", "direct", "persuasive", "short"];

function EmailDraftCard({ contactName }: { contactName: string }) {
  const [draft, setDraft]     = useState<EmailDraft | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState<string | null>(null);
  const [saving, setSaving]   = useState(false);

  const [mode, setMode] = useState<"auto" | "custom">("auto");
  const [intent, setIntent] = useState("");
  const [tone, setTone] = useState("professional");
  const [customPrompt, setCustomPrompt] = useState("");

  const [editingSubject, setEditingSubject] = useState("");
  const [editingEmail, setEditingEmail] = useState("");

  // Load existing draft on mount
  useEffect(() => {
    import("../services/workspace").then(({ getEmailDraft }) => {
      getEmailDraft(contactName).then(data => {
        if (data.email) {
          setDraft(data);
          setEditingSubject(data.subject);
          setEditingEmail(data.email);
        }
      }).catch(() => {});
    });
  }, [contactName]);

  async function generate() {
    setLoading(true); setError(null); 
    try {
      const { generateEmailDraft, generateCustomEmailFreeform } = await import("../services/workspace");
      let data;
      if (mode === "auto") {
        const promptIntent = intent.trim() || "General follow up based on recent interactions";
        data = await generateEmailDraft(contactName, promptIntent, tone);
      } else {
        const prompt = customPrompt.trim() || "Write a follow-up email.";
        data = await generateCustomEmailFreeform(contactName, prompt);
      }
      setDraft(data);
      setEditingSubject(data.subject);
      setEditingEmail(data.email);
    } catch (e: any) {
      setError(e?.response?.data?.detail ?? e?.message ?? "Failed to generate");
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveDraft() {
    setSaving(true);
    try {
      const { saveEmailDraft } = await import("../services/workspace");
      // Save a combined payload or just the email body based on what backend expects.
      // Backend expects string. We can encode subject+body or just body.
      // The current backend endpoint returns structured parse. Let's just pass raw text back in the format it generates.
      const rawPayload = `SUBJECT:\n${editingSubject}\n\nEMAIL:\n${editingEmail}\n\nNEXT_ACTION:\n${draft?.next_action || ""}`;
      await saveEmailDraft(contactName, rawPayload);
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <Label style={{ marginBottom: 0 }}>AI Email Composer</Label>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-secondary btn-sm" onClick={() => setMode("auto")} style={{ opacity: mode === "auto" ? 1 : 0.6 }}>Auto</button>
          <button className="btn btn-secondary btn-sm" onClick={() => setMode("custom")} style={{ opacity: mode === "custom" ? 1 : 0.6 }}>Custom</button>
        </div>
      </div>

      {/* Composer Inputs */}
      <div style={{ marginBottom: 16 }}>
        {mode === "auto" ? (
          <>
            <Label style={{ marginBottom: 4, textTransform: "none", letterSpacing: "normal", color: "var(--c-ink-2)", fontSize: "0.8rem" }}>
              What kind of email do you want to write?
            </Label>
            <input 
              type="text" 
              className="form-input" 
              placeholder="e.g. Follow up on the pricing proposal..." 
              value={intent}
              onChange={(e) => setIntent(e.target.value)}
              style={{ width: "100%", marginBottom: 8, fontSize: "0.85rem" }}
            />
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
              {INTENT_SUGGESTIONS.map(s => (
                <button 
                  key={s} 
                  className="btn btn-xs" 
                  style={{ background: intent === s ? "var(--c-subtle)" : "transparent", borderColor: intent === s ? "var(--c-ink)" : "var(--c-border)" }}
                  onClick={() => setIntent(s)}
                >
                  {s}
                </button>
              ))}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <span style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", fontWeight: 600 }}>Tone:</span>
              {TONES.map(t => (
                <button 
                  key={t} 
                  className="btn btn-xs" 
                  style={{ 
                    textTransform: "capitalize",
                    background: tone === t ? "var(--c-ink)" : "transparent", 
                    color: tone === t ? "var(--c-surface)" : "var(--c-ink-2)",
                    borderColor: tone === t ? "var(--c-ink)" : "var(--c-border)" 
                  }}
                  onClick={() => setTone(t)}
                >
                  {t}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <Label style={{ marginBottom: 4, textTransform: "none", letterSpacing: "normal", color: "var(--c-ink-2)", fontSize: "0.8rem" }}>
              Custom Prompt
            </Label>
            <textarea 
              className="form-input" 
              placeholder="e.g. Write a friendly follow-up mentioning the SOC2 report..." 
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              style={{ width: "100%", marginBottom: 12, fontSize: "0.85rem", minHeight: 60 }}
            />
          </>
        )}
        
        <button className="btn btn-primary btn-sm" onClick={generate} disabled={loading} style={{ width: "100%" }}>
          {loading ? "Generating…" : draft ? "Regenerate Email" : "Generate Email"}
        </button>
      </div>

      {loading && (
        <div className="animate-pulse bg-zinc-800/40 rounded-md p-4 border border-zinc-700/50">
          <p style={{ fontSize: "0.8rem", color: "var(--c-ink-3)", margin: "0 0 12px 0" }}>
            Drafting your personalized email...
          </p>
          <div style={{ display: "grid", gap: 8 }}>
            {[40, 100, 88, 72, 60, 80].map((w, i) => <Skel key={i} w={`${w}%`} h={i === 0 ? 13 : 11} />)}
          </div>
        </div>
      )}

      {!loading && error && (
        <div style={{ padding: "12px", background: "var(--c-subtle)", borderRadius: "var(--r-md)", border: "1px solid var(--c-border)" }}>
          <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--c-ink-2)" }}>Generation temporarily unavailable.</p>
          <button className="btn btn-xs mt-2" onClick={generate}>Retry</button>
        </div>
      )}

      {!loading && !error && draft?.email && (
        <div style={{ display: "grid", gap: 10, marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--c-border)" }} className="fade-in">
          {/* Editable Subject */}
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <Label style={{ marginBottom: 0 }}>Subject</Label>
              <CopyButton text={editingSubject} label="Copy" />
            </div>
            <input 
              type="text" 
              className="form-input" 
              value={editingSubject}
              onChange={(e) => setEditingSubject(e.target.value)}
              style={{ width: "100%", fontSize: "0.85rem", fontWeight: 500 }}
            />
          </div>

          {/* Editable Email body */}
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <Label style={{ marginBottom: 0 }}>Email Body</Label>
              <div style={{ display: "flex", gap: 6 }}>
                <button className="btn btn-secondary btn-xs" onClick={handleSaveDraft} disabled={saving}>{saving ? "Saving..." : "Save Draft"}</button>
                <CopyButton text={editingEmail} label="Copy" />
              </div>
            </div>
            <textarea 
              className="form-input" 
              value={editingEmail}
              onChange={(e) => setEditingEmail(e.target.value)}
              style={{ width: "100%", minHeight: "180px", fontSize: "0.82rem", lineHeight: 1.6, resize: "vertical" }}
            />
          </div>

          {/* Recommended next action */}
          {draft.next_action && (
            <div style={{
              background: "var(--c-amber-bg)", border: "1px solid #FDE68A",
              borderRadius: "var(--r-md)", padding: "10px 12px",
              display: "flex", gap: 10, alignItems: "flex-start",
            }}>
              <span style={{ fontSize: 13, flexShrink: 0, marginTop: 2, color: "var(--c-amber)" }}>→</span>
              <div>
                <Label style={{ marginBottom: 4, color: "#92400E" }}>Recommended Next Action</Label>
                <p style={{ margin: 0, fontSize: "0.82rem", color: "#78350F", lineHeight: 1.65 }}>{draft.next_action}</p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── AI Summary sections ──────────────────────────────────────────────────────

// ─── Timeline — replaced by UnifiedTimeline imported above ───────────────────

// ─── Deals section ────────────────────────────────────────────────────────────

const STAGE_COLORS: Record<string, string> = {
  lead: "badge-neutral", qualified: "badge-blue", demo: "badge-blue",
  proposal: "badge-amber", negotiation: "badge-amber", won: "badge-green", lost: "badge-red",
};

function DealsPanel({ deals, onRefresh }: { deals: any[]; onRefresh?: () => void }) {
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
      const { updateDeal } = await import("../services/workspace");
      await updateDeal(id, { title: editTitle, value: Number(editValue), stage: editStage });
      if (onRefresh) onRefresh();
      setEditingId(null);
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this deal?")) return;
    setSaving(true);
    try {
      const { deleteDeal } = await import("../services/workspace");
      await deleteDeal(id);
      if (onRefresh) onRefresh();
    } catch (e) {
      console.error(e);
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
        {deals.map((d: any, i: number) => {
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
                  <button className="btn btn-sm btn-primary" onClick={() => handleSave(d.id)} disabled={saving}>{saving ? "Saving..." : "Save"}</button>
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
                  setEditingId(d.id); setEditTitle(d.title); setEditValue(d.value); setEditStage(d.stage);
                }}>Edit</button>
                <button className="btn btn-xs btn-ghost" style={{ color: "var(--c-red)" }} onClick={() => handleDelete(d.id)}>Del</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Followups section ────────────────────────────────────────────────────────

function FollowupsPanel({ followups, onRefresh }: { followups: any[]; onRefresh?: () => void }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTask, setEditTask] = useState("");
  const [editDue, setEditDue] = useState("");
  const [saving, setSaving] = useState(false);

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

  async function handleSave(id: string, original: any) {
    setSaving(true);
    try {
      const { updateFollowup } = await import("../services/workspace");
      await updateFollowup(id, { task: editTask, due_date: editDue, priority: original.priority, status: original.status });
      if (onRefresh) onRefresh();
      setEditingId(null);
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleStatus(id: string, newStatus: string) {
    try {
      const { updateFollowupStatus } = await import("../services/workspace");
      await updateFollowupStatus(id, newStatus);
      if (onRefresh) onRefresh();
    } catch (e) {
      console.error(e);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this follow-up?")) return;
    try {
      const { deleteFollowup } = await import("../services/workspace");
      await deleteFollowup(id);
      if (onRefresh) onRefresh();
    } catch (e) {
      console.error(e);
    }
  }

  return (
    <div className="card">
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
        <Label style={{ marginBottom: 0, flex: 1 }}>Follow-ups</Label>
        {open.length > 0 && <span className="badge badge-amber">{open.length} open</span>}
      </div>
      <div style={{ display: "grid", gap: 5 }}>
        {open.map((f: any, i: number) => {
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
                  <button className="btn btn-sm btn-primary" onClick={() => handleSave(f.id, f)} disabled={saving}>{saving ? "Saving..." : "Save"}</button>
                </div>
              </div>
            );
          }

          const days    = Math.ceil((new Date(f.due_date).getTime() - Date.now()) / 86400000);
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
              }} onClick={() => handleToggleStatus(f.id, "done")}>
                {/* empty circle to click */}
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
                  setEditingId(f.id); setEditTask(f.task); setEditDue(f.due_date);
                }}>Edit</button>
                <button className="btn btn-xs btn-ghost" style={{ color: "var(--c-red)" }} onClick={() => handleDelete(f.id)}>Del</button>
              </div>
            </div>
          );
        })}

        {done.length > 0 && (
          <>
            <div style={{ borderTop: "1px solid var(--c-border)", margin: "4px 0" }} />
            {done.map((f: any, i: number) => (
              <div key={f.id ?? i} className="timeline-event-row" style={{
                display: "flex", alignItems: "center", gap: 9,
                padding: "6px 11px", borderRadius: "var(--r-md)", opacity: 0.5,
                position: "relative"
              }}>
                <span 
                  style={{ fontSize: 11, color: "var(--c-green)", flexShrink: 0, cursor: "pointer" }}
                  onClick={() => handleToggleStatus(f.id, "open")}
                  title="Reopen"
                >✓</span>
                <span style={{ fontSize: "0.8rem", color: "var(--c-ink-2)", textDecoration: "line-through", flex: 1 }}>{f.task}</span>
                <div className="row-actions" style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", display: "none", gap: 4, background: "var(--c-surface)", padding: "2px 4px", borderRadius: 4 }}>
                  <button className="btn btn-xs btn-ghost" style={{ color: "var(--c-red)" }} onClick={() => handleDelete(f.id)}>Del</button>
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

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
  const [workspace, setWorkspace]           = useState<any>(null);
  const [datedTimeline, setDatedTimeline]   = useState<any[]>([]);
  const [loading, setLoading]               = useState(true);
  const [error, setError]                   = useState<string | null>(null);
  const [retryKey, setRetryKey]             = useState(0);

  async function reloadWorkspace() {
    if (!contactName) return;
    try {
      const [ws, tl] = await Promise.all([
        getWorkspace(decodeURIComponent(contactName)),
        getTimeline(decodeURIComponent(contactName)).catch(() => ({ timeline: [] })),
      ]);
      setWorkspace(ws);
      setDatedTimeline(tl.timeline ?? []);
    } catch (e: any) {
      // ignore
    }
  }

  useEffect(() => {
    let cancelled = false;
    let timeoutId: any;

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
        setWorkspace(ws);
        setDatedTimeline(tl.timeline ?? []);

        if (ws.workspace_summary === null) {
          timeoutId = setTimeout(doPollSummary, 3000);
        }
      }
      catch (e: any) { if (!cancelled) setError(e?.message ?? "Failed to load workspace"); }
      finally { if (!cancelled) setLoading(false); }
    }

    async function doPollSummary() {
      try {
        const ws = await getWorkspace(decodeURIComponent(contactName!));
        if (cancelled) return;
        setWorkspace((prev: any) => prev ? { ...prev, workspace_summary: ws.workspace_summary } : ws);
        if (ws.workspace_summary === null) {
          timeoutId = setTimeout(doPollSummary, 3000);
        }
      } catch (e) {
        // silently fail and stop polling
      }
    }

    doLoad();
    return () => { cancelled = true; clearTimeout(timeoutId); };
  }, [contactName, retryKey]);

  if (loading) return <WorkspaceSkeleton />;

  if (error || !workspace) {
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

  const counts = workspace.counts ?? {};

  // Derive last activity from the most recent dated timeline event.
  // Use the dated timeline (from /timeline endpoint) which has proper created_at.
  const lastActivityDate: string | null = (() => {
    const dated = datedTimeline
      .map((e: any) => e.created_at)
      .filter(Boolean)
      .sort()
      .reverse();
    return dated[0] ?? null;
  })();

  function formatLastActivity(iso: string): string {
    const d = new Date(iso);
    const diffDays = Math.floor((Date.now() - d.getTime()) / 86400000);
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
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
            <h1 style={{ lineHeight: 1.2, margin: 0, flex: 1, minWidth: 0 }}>{workspace.contact}</h1>
            {/* Quick Capture — add note or follow-up without leaving the workspace */}
            <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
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
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap" as const, alignItems: "center" }}>
            {[
              { label: "Memories",   n: counts.memories  },
              { label: "Meetings",   n: counts.meetings  },
              { label: "Follow-ups", n: counts.followups },
              { label: "Deals",      n: counts.deals     },
            ].map(({ label, n }) => (
              <span key={label} style={{ fontSize: "0.78rem", color: "var(--c-ink-3)" }}>
                <strong style={{ color: "var(--c-ink)", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{n}</strong>
                {" "}{label.toLowerCase()}
              </span>
            ))}
            {lastActivityDate && (
              <>
                <span style={{ color: "var(--c-border-md)", fontSize: "0.78rem" }}>·</span>
                <span style={{ fontSize: "0.78rem", color: "var(--c-ink-3)" }}>
                  Last activity{" "}
                  <strong style={{ color: "var(--c-ink-2)", fontWeight: 500 }}>
                    {formatLastActivity(lastActivityDate)}
                  </strong>
                </span>
              </>
            )}
            
            {/* Lead Response Timer */}
            {workspace.created_at && (
              <>
                <span style={{ color: "var(--c-border-md)", fontSize: "0.78rem" }}>·</span>
                <span style={{ fontSize: "0.78rem", color: "var(--c-ink-3)", display: "flex", alignItems: "center", gap: 6 }}>
                  Response Time: <strong style={{ color: "var(--c-ink)", fontWeight: 700 }}>
                    {workspace.first_interaction ? (
                      (() => {
                        const ms = new Date(workspace.first_interaction).getTime() - new Date(workspace.created_at).getTime();
                        if (ms <= 0) return "Instant";
                        const hours = ms / (1000 * 60 * 60);
                        if (hours < 1) return `${Math.max(1, Math.floor(hours * 60))} mins`;
                        if (hours < 24) return `${Math.floor(hours)} hours`;
                        return `${Math.floor(hours / 24)} days`;
                      })()
                    ) : "Pending"}
                  </strong>
                </span>
              </>
            )}
          </div>
        </div>
      </div>


      {/* ── AI Relationship Center (Full Width Hero) ── */}
      <AIRelationshipCenter
        contactName={decodeURIComponent(contactName!)}
        workspaceSummary={workspace.workspace_summary}
        lastActivityDate={lastActivityDate}
        deals={workspace.deals ?? []}
        followups={workspace.followups ?? []}
        leadIntelligence={workspace.lead_intelligence}
      />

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

          {/* 2. AI Email Draft — action tool at the bottom */}
          <EmailDraftCard contactName={decodeURIComponent(contactName!)} />
        </div>

        {/* ── RIGHT: sidebar column ── */}
        <div style={{ display: "grid", gap: 16 }}>
          {/* Open Follow-ups */}
          <FollowupsPanel followups={workspace.followups ?? []} onRefresh={reloadWorkspace} />

          {/* Deals */}
          <DealsPanel deals={workspace.deals ?? []} onRefresh={reloadWorkspace} />
        </div>
      </div>
    </div>
  );
}
