import { useState, useEffect } from "react";
import { getEmailDraft, generateEmailDraft, generateCustomEmailFreeform, saveEmailDraft } from "../../services/workspace";
import { Label, CopyButton, Skel } from "./WorkspacePrimitives";

interface EmailDraftData {
  contact: string;
  subject: string;
  email: string;
  next_action: string;
}

const INTENT_SUGGESTIONS = [
  "Follow up after meeting",
  "Handle objection",
  "Schedule demo",
  "Close deal",
  "Re-engage cold lead"
];

const TONES = ["professional", "warm", "direct", "persuasive", "short"];

export function EmailDraftCard({ contactName }: { contactName: string }) {
  const [draft, setDraft]     = useState<EmailDraftData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState<string | null>(null);
  const [saving, setSaving]   = useState(false);

  const [mode, setMode] = useState<"auto" | "custom">("auto");
  const [intent, setIntent] = useState("");
  const [tone, setTone] = useState("professional");
  const [customPrompt, setCustomPrompt] = useState("");

  const [editingSubject, setEditingSubject] = useState("");
  const [editingEmail, setEditingEmail] = useState("");

  useEffect(() => {
    getEmailDraft(contactName).then(data => {
      if (data.email) {
        setDraft(data);
        setEditingSubject(data.subject);
        setEditingEmail(data.email);
      }
    }).catch(() => {});
  }, [contactName]);

  async function generate() {
    setLoading(true); setError(null); 
    try {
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
    } catch (err: unknown) {
      const e = err as Record<string, unknown> | undefined;
      const resp = e?.response as Record<string, unknown> | undefined;
      const respData = resp?.data as Record<string, unknown> | undefined;
      setError(
        (respData?.detail as string) ??
        (e?.message as string) ??
        "Failed to generate"
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveDraft() {
    setSaving(true);
    try {
      const rawPayload = `SUBJECT:\n${editingSubject}\n\nEMAIL:\n${editingEmail}\n\nNEXT_ACTION:\n${draft?.next_action || ""}`;
      await saveEmailDraft(contactName, rawPayload);
    } catch (err) {
      console.error(err);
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
