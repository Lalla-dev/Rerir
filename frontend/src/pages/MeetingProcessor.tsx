import { useEffect, useState } from "react";
import { processMeeting, addMeeting, addMemory, addFollowup, type MeetingAnalysis } from "../services/meetingProcessor";
import { createDeal } from "../services/pipeline";
import { BackendOfflineCard } from "../components/DashboardPrimitives";
import ContactSelect from "../components/ContactSelect";
import { Link } from "react-router-dom";
import { invalidateDrawerCache } from "../components/ContextDrawer";

function Skel({ w = "100%", h = 12 }: { w?: string; h?: number }) {
  return <div className="skel" style={{ width:w,height:h,borderRadius:6 }} />;
}



export default function MeetingProcessor() {
  const [contact,    setContact]    = useState("");
  const [transcript, setTranscript] = useState("");
  const [processing, setProcessing] = useState(false);
  const [result,     setResult]     = useState<MeetingAnalysis|null>(null);
  const [error,      setError]      = useState<string|null>(null);
  const [saveStatus, setSaveStatus] = useState<"idle"|"editing"|"saving"|"saved"|"error">("idle");
  const [dealStatus, setDealStatus] = useState<"idle"|"creating"|"created">("idle");
  const [formErrors, setFormErrors] = useState<Record<string,string>>();
  const [loadingMsg, setLoadingMsg] = useState("Extracting CRM intelligence...");

  useEffect(() => {
    if (!processing) return;
    const messages = [
      "Analyzing transcript...",
      "Extracting relationships...",
      "Drafting summaries...",
      "Identifying action items...",
      "Detecting deal signals...",
      "Almost there..."
    ];
    let i = 0;
    const interval = setInterval(() => {
      i = Math.min(i + 1, messages.length - 1);
      setLoadingMsg(messages[i]);
    }, 4000);
    return () => clearInterval(interval);
  }, [processing]);

  useEffect(() => {}, []); // no manual contacts fetch — ContactSelect handles it

  function validate() {
    const e: Record<string,string> = {};
    if (!transcript.trim()) e.transcript = "Paste meeting notes or transcript";
    else if (transcript.trim().length < 20) e.transcript = "At least 20 characters required";
    return e;
  }

  async function handleProcess(ev?: React.FormEvent) {
    if (ev) ev.preventDefault();
    const e = validate(); if (Object.keys(e).length) { setFormErrors(e); return; }
    setFormErrors({}); setProcessing(true); setError(null); setResult(null); setSaveStatus("idle");
    setLoadingMsg("Analyzing transcript...");
    try {
      const res = await processMeeting({ contact:contact.trim(), transcript:transcript.trim() });
      setResult(res);
      setSaveStatus("editing");
    }
    catch(error:unknown) { 
      const err = error as { code?: string, response?: { status?: number, data?: { detail?: string } }, message?: string }; 
      if (err.code === "ECONNABORTED" || err.response?.status === 504 || err.response?.status === 502) {
        setError("The AI took too long to respond. The transcript might be too long. Try breaking it into smaller pieces.");
      } else {
        setError(err?.response?.data?.detail ?? err?.message ?? "Processing failed"); 
      }
    }
    finally { setProcessing(false); }
  }

  async function performSave(res: MeetingAnalysis) {
    setSaveStatus("saving");
    try {
      await addMeeting({ 
        contact:res.contact, 
        notes:transcript.trim(),
        summary: res.summary,
        risks: res.risks.join("\n"),
        requests: res.requests.join("\n"),
        objections: res.objections.join("\n"),
        next_actions: res.next_actions.join("\n"),
        source: "meeting_processor"
      });
      if (res.summary) await addMemory({ contact:res.contact, text:res.summary, category:"relationship", tags:["meeting-summary","ai-processed"], source: "meeting_processor" });
      if (res.category && res.category !== "Uncategorized") {
        await addMemory({ contact:res.contact, text:`Industry/Category: ${res.category}`, category:"company_info", tags:["industry"], source: "meeting_processor" });
      }
      const due = new Date(); due.setDate(due.getDate()+7);
      const dueDate = due.toISOString().split("T")[0];
      await Promise.allSettled(res.next_actions.map(a => addFollowup({ contact:res.contact, task:a, due_date:dueDate, priority:"medium", source: "meeting_processor" })));
      invalidateDrawerCache(res.contact); // fresh data next drawer open
      setSaveStatus("saved");
    } catch { setSaveStatus("error"); }
  }

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">Meeting AI</h1>
        <p className="page-desc">Paste any meeting transcript or notes — extract structured CRM intelligence.</p>
      </div>

      {/* Input form */}
      <div className="card card-lg" style={{ marginBottom:24 }}>
        <form onSubmit={handleProcess}>
          <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:16,marginBottom:16 }}>
            <div>
              <label className="form-label">Contact / Company</label>
              <ContactSelect
                value={contact}
                onChange={setContact}
                placeholder="Select or type contact name"
              />
              {formErrors?.contact && <div className="form-error">{formErrors.contact}</div>}
            </div>
            <div style={{ display:"flex",alignItems:"flex-end" }}>
              <div style={{ fontSize:"0.78rem",color:"var(--c-ink-3)",lineHeight:1.5 }}>
                Supports raw transcripts, call notes, or structured bullet points.
              </div>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Meeting transcript or notes</label>
            <textarea
              className="form-input"
              style={{ minHeight:180,fontFamily:"inherit" }}
              value={transcript}
              onChange={e=>setTranscript(e.target.value)}
              placeholder={`Paste transcript or notes here…\n\nExamples:\n— Discussed Q4 renewal and pricing concerns\n— Customer requested faster onboarding timeline\n— CFO approval needed before deal can close`}
            />
            {formErrors?.transcript && <div className="form-error">{formErrors.transcript}</div>}
            <div style={{ fontSize:"0.72rem",color:"var(--c-ink-3)",marginTop:5 }}>
              {transcript.length > 0 ? `${transcript.length} characters` : "Minimum 20 characters"}
            </div>
          </div>

          <div style={{ display:"flex",alignItems:"center",gap:12 }}>
            <button type="submit" className="btn btn-primary" disabled={processing}>
              {processing ? "Processing…" : "Process Meeting"}
            </button>
            {processing && <span style={{ fontSize:"0.78rem",color:"var(--c-ink-3)" }}>{loadingMsg}</span>}
          </div>
        </form>
      </div>

      {/* Processing skeleton */}
      {processing && (
        <div className="grid-2" style={{ marginBottom:16 }}>
          {[1,2,3,4,5].map(i => (
            <div key={i} className="card card-sm" style={{ gridColumn:i===1?"1/-1":undefined }}>
              <Skel w="30%" h={10} />
              <div style={{ display:"grid",gap:8,marginTop:12 }}>
                {[80,65,70].map((w,j)=><Skel key={j} w={`${w}%`} h={11}/>)}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Error */}
      {!processing && error === "Backend Offline" && <BackendOfflineCard onRetry={() => handleProcess()} />}
      {!processing && error && error !== "Backend Offline" && (
        <div className="error-box" style={{ marginBottom:16 }}>
          <span>Intelligence Engine Error: Please try again.</span>
          <button className="btn btn-xs btn-danger" onClick={() => handleProcess()}>Retry</button>
        </div>
      )}

      {/* Results */}
      {!processing && result && (
        <div className="fade-in">
          <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:16 }}>
            <div>
              <h2 style={{ margin:"0 0 2px",fontSize:"1rem",fontWeight:700,letterSpacing:"-0.015em", display:"flex", alignItems:"center" }}>
                Analysis — {result.contact}
                {!contact.trim() && <span className="badge badge-neutral" style={{ marginLeft:8, fontSize:"0.65rem", fontWeight:500 }}>Auto-detected</span>}
              </h2>
              <p style={{ fontSize:"0.75rem",color:"var(--c-ink-3)",margin:0 }}>AI-extracted from your meeting notes</p>
            </div>
            <div style={{ display:"flex",alignItems:"center",gap:10 }}>
              {saveStatus === "saved" && <span className="badge badge-green">✓ Saved to CRM</span>}
              {saveStatus === "saving" && <span className="badge badge-neutral">Saving...</span>}
              {saveStatus === "error" && (
                <>
                  <span className="badge badge-red">Save failed</span>
                  <button className="btn btn-secondary btn-sm" onClick={() => performSave(result!)}>Retry Save</button>
                </>
              )}
            </div>
          </div>

          {/* Summary & Category */}
          <div className="card" style={{ marginBottom:14 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 200px", gap: 16 }}>
              <div>
                <div className="section-heading">Summary</div>
                <textarea 
                  className="form-input" 
                  style={{ minHeight: 60 }} 
                  value={result.summary} 
                  onChange={e => setResult({ ...result, summary: e.target.value })} 
                />
              </div>
              <div>
                <div className="section-heading">Category / Industry</div>
                <input 
                  type="text"
                  className="form-input" 
                  value={result.category || ""} 
                  onChange={e => setResult({ ...result, category: e.target.value })} 
                  placeholder="e.g. Technology"
                />
              </div>
            </div>
          </div>

          {result.proposed_deal && (
            <div className="card" style={{ marginBottom:14, background:"var(--c-primary-soft, #EEF2FF)", border:"1px solid var(--c-primary)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <h3 style={{ margin:"0 0 4px", fontSize:"0.9rem", color:"var(--c-primary-dark, #3730A3)" }}>
                    ✨ Deal Opportunity Detected
                  </h3>
                  <p style={{ margin:0, fontSize:"0.8rem", color:"var(--c-primary-dark, #3730A3)" }}>
                    {result.proposed_deal.title} — ${result.proposed_deal.value.toLocaleString()}
                  </p>
                </div>
                {dealStatus === "created" ? (
                  <span className="badge badge-green">✓ Deal Created</span>
                ) : (
                  <button 
                    className="btn btn-primary btn-sm"
                    disabled={dealStatus === "creating"}
                    onClick={async () => {
                      setDealStatus("creating");
                      try {
                        await createDeal({
                          contact: result.contact,
                          title: result.proposed_deal!.title,
                          value: result.proposed_deal!.value,
                          stage: result.proposed_deal!.stage
                        });
                        setDealStatus("created");
                      } catch (err) {
                        setDealStatus("idle");
                        console.error(err);
                      }
                    }}
                  >
                    {dealStatus === "creating" ? "Creating..." : "Create Deal"}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 2-col grid */}
          <div className="grid-2">
            <div className="card card-sm">
              <div className="section-heading">Risks</div>
              <textarea className="form-input" style={{ minHeight: 80 }} value={result.risks.join("\n")} onChange={e => setResult({ ...result, risks: e.target.value.split("\n") })} />
            </div>
            <div className="card card-sm">
              <div className="section-heading">Requests</div>
              <textarea className="form-input" style={{ minHeight: 80 }} value={result.requests.join("\n")} onChange={e => setResult({ ...result, requests: e.target.value.split("\n") })} />
            </div>
            <div className="card card-sm">
              <div className="section-heading">Objections</div>
              <textarea className="form-input" style={{ minHeight: 80 }} value={result.objections.join("\n")} onChange={e => setResult({ ...result, objections: e.target.value.split("\n") })} />
            </div>
            <div className="card card-sm">
              <div className="section-heading">Next Actions</div>
              <textarea className="form-input" style={{ minHeight: 80 }} value={result.next_actions.join("\n")} onChange={e => setResult({ ...result, next_actions: e.target.value.split("\n") })} />
            </div>
          </div>

          {(saveStatus === "editing" || saveStatus === "error") && (
            <div style={{ marginTop: 20 }}>
              <button className="btn btn-primary" onClick={() => performSave(result!)}>
                Save to CRM
              </button>
            </div>
          )}

          {saveStatus === "saved" && (
            <div className="card" style={{ marginTop:14,background:"var(--c-green-bg)",border:"1px solid #86EFAC" }}>
              <p style={{ margin:0,fontSize:"0.82rem",color:"#166534" }}>
                ✓ Meeting notes, AI summary, and {result.next_actions.length} follow-up task{result.next_actions.length!==1?"s":""} saved successfully.
              </p>
              <Link
                to={`/workspace/${encodeURIComponent(result.contact)}`}
                className="btn btn-primary btn-sm"
                style={{ marginTop: 10, display: "inline-flex" }}
              >
                Open {result.contact}'s workspace →
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
