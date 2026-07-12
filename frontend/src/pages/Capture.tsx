import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Target, FileText, CheckSquare, Briefcase, AlertTriangle, CheckCircle } from "lucide-react";
import { addMemory, addMeeting, addFollowup, addDeal } from "../services/capture";
import ContactSelect from "../components/ContactSelect";
import { invalidateDrawerCache } from "../components/ContextDrawer";

const CATEGORIES = ["product","pricing","support","relationship","feedback","other"];
const PRIORITIES  = ["high","medium","low"];
const STAGES      = ["lead","qualified","demo","proposal","negotiation","won","lost"];

type Tab = "memory" | "meeting" | "followup" | "deal";

const TABS: { id: Tab; label: string; icon: JSX.Element; hint: string }[] = [
  { id: "memory",   label: "Memory",    icon: <FileText size={16} />, hint: "Log an insight or note about a customer" },
  { id: "meeting",  label: "Meeting",   icon: <Target size={16} />, hint: "Record what happened in a meeting" },
  { id: "followup", label: "Follow-up", icon: <CheckSquare size={16} />, hint: "Create a task to act on" },
  { id: "deal",     label: "Deal",      icon: <Briefcase size={16} />, hint: "Add a new opportunity to the pipeline" },
];

function Toast({ type, message, contact, onClose }: { type: "success"|"error"; message: string; contact?: string; onClose: () => void }) {
  return (
    <div className={`toast toast-${type}`}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {type === "success" ? <CheckCircle size={14} /> : <AlertTriangle size={14} />} {message}
      </span>
      {contact && type === "success" && (
        <Link
          to={`/people/${encodeURIComponent(contact)}`}
          style={{ fontSize: "0.75rem", color: "inherit", opacity: 0.75, textDecoration: "underline", textUnderlineOffset: 2, flexShrink: 0 }}
        >
          View workspace →
        </Link>
      )}
      <button onClick={onClose} className="btn-ghost" style={{ padding:"0 4px",fontSize:16,lineHeight:1 }}>×</button>
    </div>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="form-group">
      <label className="form-label">{label}</label>
      {children}
      {error && <div className="form-error">{error}</div>}
    </div>
  );
}

// ── Forms ─────────────────────────────────────────────────────────────────────

function MemoryForm({ onSuccess, initialContact }: { onSuccess: (m:string, contact:string)=>void; initialContact?: string }) {
  const [contact, setContact] = useState(initialContact ?? ""); const [text, setText]     = useState("");
  const [cat, setCat]         = useState(CATEGORIES[0]); const [tags, setTags] = useState("");
  const [loading, setLoading] = useState(false); const [errors, setErrors] = useState<Record<string,string>>({});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const err: Record<string,string> = {};
    if (!contact.trim()) err.contact = "Required"; if (!text.trim()) err.text = "Required";
    if (Object.keys(err).length) { setErrors(err); return; }
    setErrors({}); setLoading(true);
    try {
      await addMemory({ contact:contact.trim(), text:text.trim(), category:cat, tags:tags.split(",").map(t=>t.trim()).filter(Boolean) });
      onSuccess(`Memory saved for ${contact.trim()}`, contact.trim());
      setContact(""); setText(""); setTags(""); setCat(CATEGORIES[0]);
    } catch(error:unknown) { const err = error as { code?: string, response?: { data?: { detail?: string } } }; setErrors({ _: err?.code === "ERR_NETWORK" || !err.response ? "Intelligence Engine Offline." : err?.response?.data?.detail ?? "Failed to save" }); }
    finally { setLoading(false); }
  }

  return (
    <form onSubmit={submit}>
      <div className="grid-2">
        <Field label="Contact name" error={errors.contact}>
          <ContactSelect value={contact} onChange={setContact} placeholder="John Smith" />
        </Field>
        <Field label="Category">
          <select className="form-input" value={cat} onChange={e=>setCat(e.target.value)}>
            {CATEGORIES.map(c=><option key={c} value={c}>{c.charAt(0).toUpperCase()+c.slice(1)}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Tags (comma-separated)">
        <input className="form-input" value={tags} onChange={e=>setTags(e.target.value)} placeholder="budget, timeline, decision-maker" />
      </Field>
      <Field label="What happened?" error={errors.text}>
        <textarea className="form-input" style={{ minHeight:120 }} value={text} onChange={e=>setText(e.target.value)} placeholder="What did the customer say? What did you learn?" />
      </Field>
      {errors._ && <div className="form-error" style={{ marginBottom:12 }}>{errors._}</div>}
      <button className="btn btn-primary" type="submit" disabled={loading}>{loading?"Saving…":"Save Memory"}</button>
    </form>
  );
}

function MeetingForm({ onSuccess, initialContact }: { onSuccess: (m:string, contact:string)=>void; initialContact?: string }) {
  const [contact, setContact] = useState(initialContact ?? ""); const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false); const [errors, setErrors] = useState<Record<string,string>>({});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const err: Record<string,string> = {};
    if (!contact.trim()) err.contact = "Required"; if (!notes.trim()) err.notes = "Required";
    if (Object.keys(err).length) { setErrors(err); return; }
    setErrors({}); setLoading(true);
    try { await addMeeting({ contact:contact.trim(), notes:notes.trim() }); onSuccess(`Meeting logged for ${contact.trim()}`, contact.trim()); setContact(""); setNotes(""); }
    catch(error:unknown) { const err = error as { code?: string, response?: { data?: { detail?: string } } }; setErrors({ _: err?.code === "ERR_NETWORK" || !err.response ? "Intelligence Engine Offline." : err?.response?.data?.detail ?? "Failed to save" }); }
    finally { setLoading(false); }
  }

  return (
    <form onSubmit={submit}>
      <Field label="Contact name" error={errors.contact}>
        <ContactSelect value={contact} onChange={setContact} placeholder="John Smith" />
      </Field>
      <Field label="Meeting notes" error={errors.notes}>
        <textarea className="form-input" style={{ minHeight:140 }} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="What was discussed? Key concerns, decisions, next steps…" />
      </Field>
      {errors._ && <div className="form-error" style={{ marginBottom:12 }}>{errors._}</div>}
      <button className="btn btn-primary" type="submit" disabled={loading}>{loading?"Saving…":"Log Meeting"}</button>
    </form>
  );
}

function FollowupForm({ onSuccess, initialContact }: { onSuccess: (m:string, contact:string)=>void; initialContact?: string }) {
  const today = new Date().toISOString().split("T")[0];
  const [contact, setContact] = useState(initialContact ?? ""); const [task, setTask] = useState("");
  const [due, setDue]         = useState(today); const [pri, setPri] = useState("medium");
  const [loading, setLoading] = useState(false); const [errors, setErrors] = useState<Record<string,string>>({});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const err: Record<string,string> = {};
    if (!contact.trim()) err.contact = "Required"; if (!task.trim()) err.task = "Required"; if (!due) err.due = "Required";
    if (Object.keys(err).length) { setErrors(err); return; }
    setErrors({}); setLoading(true);
    try { await addFollowup({ contact:contact.trim(), task:task.trim(), due_date:due, priority:pri }); onSuccess(`Follow-up created for ${contact.trim()}`, contact.trim()); setContact(""); setTask(""); setDue(today); setPri("medium"); }
    catch(error:unknown) { const err = error as { code?: string, response?: { data?: { detail?: string } } }; setErrors({ _: err?.code === "ERR_NETWORK" || !err.response ? "Intelligence Engine Offline." : err?.response?.data?.detail ?? "Failed to save" }); }
    finally { setLoading(false); }
  }

  return (
    <form onSubmit={submit}>
      <Field label="Contact name" error={errors.contact}>
        <ContactSelect value={contact} onChange={setContact} placeholder="John Smith" />
      </Field>
      <Field label="What needs to happen?" error={errors.task}>
        <input className="form-input" value={task} onChange={e=>setTask(e.target.value)} placeholder="Send updated pricing deck" />
      </Field>
      <div className="grid-2">
        <Field label="Due date" error={errors.due}>
          <input className="form-input" type="date" value={due} min={today} onChange={e=>setDue(e.target.value)} />
        </Field>
        <Field label="Priority">
          <select className="form-input" value={pri} onChange={e=>setPri(e.target.value)}>
            {PRIORITIES.map(p=><option key={p} value={p}>{p.charAt(0).toUpperCase()+p.slice(1)}</option>)}
          </select>
        </Field>
      </div>
      {errors._ && <div className="form-error" style={{ marginBottom:12 }}>{errors._}</div>}
      <button className="btn btn-primary" type="submit" disabled={loading}>{loading?"Saving…":"Add Follow-up"}</button>
    </form>
  );
}

function DealForm({ onSuccess, initialContact }: { onSuccess: (m:string, contact:string)=>void; initialContact?: string }) {
  const [contact, setContact] = useState(initialContact ?? ""); const [title, setTitle] = useState("");
  const [value, setValue]     = useState(""); const [stage, setStage] = useState("lead");
  const [loading, setLoading] = useState(false); const [errors, setErrors] = useState<Record<string,string>>({});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const err: Record<string,string> = {};
    if (!contact.trim()) err.contact = "Required"; if (!title.trim()) err.title = "Required";
    if (!value.trim()) err.value = "Required"; else if (isNaN(Number(value)) || Number(value) < 0) err.value = "Enter a valid number";
    if (Object.keys(err).length) { setErrors(err); return; }
    setErrors({}); setLoading(true);
    try { await addDeal({ contact:contact.trim(), title:title.trim(), value:Number(value), stage }); onSuccess(`Deal "${title.trim()}" added`, contact.trim()); setContact(""); setTitle(""); setValue(""); setStage("lead"); }
    catch(error:unknown) { const err = error as { code?: string, response?: { data?: { detail?: string } } }; setErrors({ _: err?.code === "ERR_NETWORK" || !err.response ? "Intelligence Engine Offline." : err?.response?.data?.detail ?? "Failed to save" }); }
    finally { setLoading(false); }
  }

  return (
    <form onSubmit={submit}>
      <Field label="Contact name" error={errors.contact}>
        <ContactSelect value={contact} onChange={setContact} placeholder="John Smith" />
      </Field>
      <Field label="Deal name" error={errors.title}>
        <input className="form-input" value={title} onChange={e=>setTitle(e.target.value)} placeholder="Enterprise License — Acme Corp" />
      </Field>
      <div className="grid-2">
        <Field label="Value ($)" error={errors.value}>
          <input className="form-input" type="number" min="0" value={value} onChange={e=>setValue(e.target.value)} placeholder="0" />
        </Field>
        <Field label="Stage">
          <select className="form-input" value={stage} onChange={e=>setStage(e.target.value)}>
            {STAGES.map(s=><option key={s} value={s}>{s.charAt(0).toUpperCase()+s.slice(1)}</option>)}
          </select>
        </Field>
      </div>
      {errors._ && <div className="form-error" style={{ marginBottom:12 }}>{errors._}</div>}
      <button className="btn btn-primary" type="submit" disabled={loading}>{loading?"Saving…":"Add Deal"}</button>
    </form>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function Capture() {
  const { state } = useLocation();
  const { tab: stateTab, contact: stateContact } = (state as { tab?: Tab; contact?: string }) ?? {};
  const [tab, setTab]   = useState<Tab>(stateTab ?? "memory");
  const [toast, setToast] = useState<{ type:"success"|"error"; message:string; contact?: string } | null>(null);

  const current = TABS.find(t => t.id === tab)!;

  function onSuccess(message: string, contact: string) {
    invalidateDrawerCache(contact); // drawer will fetch fresh data next open
    setToast({ type: "success", message, contact });
    setTimeout(() => setToast(null), 5000);
  }

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">Log Activity</h1>
        <p className="page-desc">Log customer activity directly — no API access needed</p>
      </div>

      <div className="capture-layout">
        {/* Left nav */}
        <div className="capture-nav">
          {TABS.map(t => (
            <button
              key={t.id}
              className={`capture-nav-item${tab === t.id ? " active" : ""}`}
              onClick={() => setTab(t.id)}
            >
              <span className="capture-nav-icon">{t.icon}</span>
              {t.label}
            </button>
          ))}
        </div>

        {/* Form card */}
        <div className="card card-lg fade-in" key={tab}>
          <div style={{ marginBottom:22 }}>
            <h2 style={{ margin: "0 0 4px" }}>{current.label}</h2>
            <p style={{ fontSize:"0.8rem",color:"var(--c-ink-3)",margin:0 }}>{current.hint}</p>
          </div>
          {tab === "memory"   && <MemoryForm   onSuccess={(m, c) => onSuccess(m, c)} initialContact={stateContact} />}
          {tab === "meeting"  && <MeetingForm  onSuccess={(m, c) => onSuccess(m, c)} initialContact={stateContact} />}
          {tab === "followup" && <FollowupForm onSuccess={(m, c) => onSuccess(m, c)} initialContact={stateContact} />}
          {tab === "deal"     && <DealForm     onSuccess={(m, c) => onSuccess(m, c)} initialContact={stateContact} />}
        </div>
      </div>

      {toast && <Toast type={toast.type} message={toast.message} contact={toast.contact} onClose={() => setToast(null)} />}
    </div>
  );
}
