import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { composeEmailV2, saveEmailToTimeline } from "../../services/workspace";
import { Label, CopyButton } from "./WorkspacePrimitives";
import { BackendOfflineCard } from "../DashboardPrimitives";
import type { WorkspaceData, TimelineEvent } from "../../types";

const MODES = [
  "Draft Email",
  "Follow-up Email",
  "Re-engagement Email",
  "Deal Advancement Email",
  "Meeting Follow-up Email"
];

const TONES = [
  "Professional",
  "Friendly",
  "Executive",
  "Concise",
  "Persuasive"
];

const LENGTHS = ["Short", "Medium", "Long"];

export function AIEmailComposerSuite({ 
  contactName, 
  onClose,
  workspace,
  timeline
}: { 
  contactName: string; 
  onClose: () => void;
  workspace: WorkspaceData | null;
  timeline: TimelineEvent[];
}) {
  const [mode, setMode] = useState(MODES[0]);
  const [tone, setTone] = useState(TONES[0]);
  const [length, setLength] = useState(LENGTHS[1]);
  const [customInstructions, setCustomInstructions] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Draft state
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [keyObjective, setKeyObjective] = useState("");
  const [recommendedCta, setRecommendedCta] = useState("");

  async function handleGenerate() {
    setLoading(true);
    setError(null);
    setSaveSuccess(false);
    try {
      const resp = await composeEmailV2(contactName, {
        mode,
        tone,
        length,
        custom_instructions: customInstructions.trim() || undefined
      });
      setSubject(resp.subject);
      setBody(resp.body);
      setKeyObjective(resp.key_objective);
      setRecommendedCta(resp.recommended_cta);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } }, message?: string };
      setError(e.response?.data?.detail ?? e.message ?? "Generation failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    if (!subject.trim() || !body.trim()) return;
    setSaving(true);
    try {
      await saveEmailToTimeline(contactName, {
        subject: subject.trim(),
        body: body.trim(),
        mode
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
      setTimeout(() => onClose(), 1000); // close after a moment
    } catch (err) {
      console.error(err);
      setError("Failed to save to timeline.");
    } finally {
      setSaving(false);
    }
  }

  // Derive deep context details for the Left Pane
  const recentMeetings = timeline.filter(e => e.type === "meeting").slice(0, 2);
  const openFollowups = (workspace?.followups ?? []).filter((f) => f.status === "open").slice(0, 3);
  const activeDeals = (workspace?.deals ?? []).slice(0, 2);

  return (
    <div style={{
      position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
      background: "var(--c-bg)", zIndex: 9999, display: "flex", flexDirection: "column"
    }}>
      {/* Header */}
      <div style={{ 
        display: "flex", alignItems: "center", justifyContent: "space-between", 
        padding: "16px 24px", borderBottom: "1px solid var(--c-border)", background: "var(--c-surface)"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>← Back</button>
          <h1 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 700 }}>AI Email Composer</h1>
          <span className="badge badge-neutral">{contactName}</span>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          {saveSuccess && <span className="badge badge-green" style={{ fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4 }}><CheckCircle2 size={14} /> Saved to Timeline</span>}
          <button className="btn btn-primary" onClick={handleSave} disabled={saving || !subject.trim() || !body.trim()}>
            {saving ? "Saving..." : "Save to Timeline"}
          </button>
        </div>
      </div>

      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        {/* Left Pane: Context Engine */}
        <div style={{ width: 350, borderRight: "1px solid var(--c-border)", background: "var(--c-subtle)", overflowY: "auto", padding: 24 }}>
          <h2 style={{ fontSize: "0.85rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--c-ink-3)", marginBottom: 16 }}>Context Engine</h2>
          <p style={{ fontSize: "0.8rem", color: "var(--c-ink-2)", marginBottom: 24 }}>
            The intelligence engine uses this context to help write a personalized draft.
          </p>

          <div style={{ display: "grid", gap: 20 }}>
            {/* Deals */}
            {activeDeals.length > 0 && (
              <div className="card" style={{ padding: 16 }}>
                <Label>Active Deals</Label>
                {activeDeals.map((d, i) => (
                  <div key={i} style={{ fontSize: "0.85rem", marginBottom: 6 }}>
                    • {d.title} <span className="badge badge-neutral" style={{ fontSize: "0.6rem" }}>{d.stage}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Followups */}
            {openFollowups.length > 0 && (
              <div className="card" style={{ padding: 16 }}>
                <Label>Open Follow-ups</Label>
                {openFollowups.map((f, i) => (
                  <div key={i} style={{ fontSize: "0.85rem", marginBottom: 6 }}>
                    • {f.task}
                  </div>
                ))}
              </div>
            )}

            {/* Meetings */}
            {recentMeetings.length > 0 && (
              <div className="card" style={{ padding: 16 }}>
                <Label>Recent Meetings</Label>
                {recentMeetings.map((m, i) => (
                  <div key={i} style={{ fontSize: "0.85rem", marginBottom: 10, paddingBottom: 10, borderBottom: i < recentMeetings.length - 1 ? "1px solid var(--c-border)" : "none" }}>
                    <div style={{ fontWeight: 600, color: "var(--c-ink)", marginBottom: 4 }}>Meeting Note</div>
                    <div style={{ color: "var(--c-ink-2)", overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical" }}>
                      {m.summary || m.content}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Pane: Drafting Canvas */}
        <div style={{ flex: 1, overflowY: "auto", padding: "24px 40px", background: "var(--c-bg)" }}>
          <div style={{ maxWidth: 800, margin: "0 auto", display: "grid", gap: 24 }}>
            
            {/* Controls */}
            <div className="card" style={{ padding: 20 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginBottom: 16 }}>
                <div>
                  <Label>Email Mode</Label>
                  <select className="form-input" value={mode} onChange={e => setMode(e.target.value)}>
                    {MODES.map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
                <div>
                  <Label>Tone</Label>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {TONES.map(t => (
                      <button key={t} className="btn btn-xs" 
                        style={{ 
                          background: tone === t ? "var(--c-ink)" : "var(--c-surface)", 
                          color: tone === t ? "var(--c-bg)" : "var(--c-ink)",
                          borderColor: tone === t ? "var(--c-ink)" : "var(--c-border)"
                        }}
                        onClick={() => setTone(t)}
                      >{t}</button>
                    ))}
                  </div>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginBottom: 16 }}>
                <div>
                  <Label>Length</Label>
                  <div style={{ display: "flex", gap: 6 }}>
                    {LENGTHS.map(l => (
                      <button key={l} className="btn btn-xs" 
                        style={{ 
                          background: length === l ? "var(--c-ink)" : "var(--c-surface)", 
                          color: length === l ? "var(--c-bg)" : "var(--c-ink)",
                          borderColor: length === l ? "var(--c-ink)" : "var(--c-border)"
                        }}
                        onClick={() => setLength(l)}
                      >{l}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <Label>Custom Instructions (Optional)</Label>
                  <input type="text" className="form-input" placeholder="e.g. Mention the Q3 discount" value={customInstructions} onChange={e => setCustomInstructions(e.target.value)} />
                </div>
              </div>

              <button className="btn btn-primary" onClick={handleGenerate} disabled={loading} style={{ width: "100%", padding: 12, fontSize: "1rem" }}>
                {loading ? "Synthesizing CRM Context & Drafting..." : (body ? "Regenerate Draft" : "Generate Email")}
              </button>
            </div>

            {error === "Backend Offline" && (
              <BackendOfflineCard onRetry={handleGenerate} />
            )}
            {error && error !== "Backend Offline" && (
              <div className="error-box">
                Intelligence Engine Error: Please try again.
              </div>
            )}

            {/* Generated Output */}
            {body && (
              <div className="card fade-in" style={{ padding: 24, background: "var(--c-surface)" }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 20 }}>
                  <div style={{ background: "var(--c-subtle)", padding: 12, borderRadius: "var(--r-md)", border: "1px solid var(--c-border)" }}>
                    <Label style={{ fontSize: "0.65rem" }}>Key Objective</Label>
                    <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--c-ink)", fontWeight: 500 }}>{keyObjective}</p>
                  </div>
                  <div style={{ background: "var(--c-green-bg)", padding: 12, borderRadius: "var(--r-md)", border: "1px solid #86EFAC" }}>
                    <Label style={{ fontSize: "0.65rem", color: "var(--c-green)" }}>Recommended CTA</Label>
                    <p style={{ margin: 0, fontSize: "0.85rem", color: "#166534", fontWeight: 600 }}>{recommendedCta}</p>
                  </div>
                </div>

                <div style={{ marginBottom: 16 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                    <Label style={{ marginBottom: 0 }}>Subject Line</Label>
                    <CopyButton text={subject} label="Copy" />
                  </div>
                  <input type="text" className="form-input" style={{ fontSize: "1.1rem", fontWeight: 600 }} value={subject} onChange={e => setSubject(e.target.value)} />
                </div>

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                    <Label style={{ marginBottom: 0 }}>Email Body</Label>
                    <CopyButton text={body} label="Copy" />
                  </div>
                  <textarea className="form-input" style={{ minHeight: 350, fontSize: "0.95rem", lineHeight: 1.6, fontFamily: "inherit" }} value={body} onChange={e => setBody(e.target.value)} />
                </div>
              </div>
            )}
            
            {loading && !body && (
              <div className="card animate-pulse" style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16, opacity: 0.6 }}>
                <div style={{ height: 24, width: "100%", background: "var(--c-border)", borderRadius: "var(--r-sm)" }} />
                <div style={{ height: 350, width: "100%", background: "var(--c-border)", borderRadius: "var(--r-sm)" }} />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
