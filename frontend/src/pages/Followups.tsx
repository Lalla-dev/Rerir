import { useEffect, useState } from "react";

import { getFollowups, updateFollowupStatus, deleteFollowup, updateFollowup } from "../services/followups";
import { ContactTrigger } from "../context/DrawerContext";
import ContactSelect from "../components/ContactSelect";
import api from "../services/api";

type Followup = { 
  id: string; 
  contact: string; 
  task: string; 
  due_date: string; 
  priority: string; 
  status: string;
  channel?: string;
  description?: string;
  notes?: { text: string; date: string }[];
  created_at?: string;
  completed_at?: string;
};

type Filter = "open" | "done" | "overdue" | "all";

function daysUntil(d: string) {
  const t = new Date(); t.setHours(0,0,0,0);
  const [y, m, day] = d.split("-").map(Number);
  const target = new Date(y, m - 1, day);
  return Math.ceil((target.getTime() - t.getTime()) / 86400000);
}

function PriorityDot({ p }: { p: string }) {
  const color = p === "high" ? "var(--c-red)" : p === "medium" ? "var(--c-amber)" : "var(--c-green)";
  return <span style={{ width:7,height:7,borderRadius:"50%",background:color,display:"inline-block",flexShrink:0 }} />;
}

function Skel() {
  return (
    <div className="skel" style={{ height: 80, borderRadius: 8 }} />
  );
}

// Sub-component for individual Follow-up row
function FollowupRow({ 
  f, 
  onUpdate, 
  onDelete 
}: { 
  f: Followup; 
  onUpdate: (id: string, updates: Partial<Followup>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  
  // Edit state
  const [task, setTask] = useState(f.task);
  const [desc, setDesc] = useState(f.description || "");
  const [contact, setContact] = useState(f.contact);
  const [due, setDue] = useState(f.due_date);
  const [pri, setPri] = useState(f.priority);
  const [channel, setChannel] = useState(f.channel || "email");
  const [newNote, setNewNote] = useState("");
  
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  
  const isDone = f.status === "done";
  const days = daysUntil(f.due_date);
  const overdue = days < 0 && !isDone;

  async function handleSave() {
    setSaving(true);
    try {
      const updates: Partial<Followup> = {
        task,
        description: desc,
        contact,
        due_date: due,
        priority: pri,
        channel,
      };
      if (newNote.trim()) {
        updates.notes = [...(f.notes || []), { text: newNote.trim(), date: new Date().toISOString() }];
      }
      await onUpdate(f.id, updates);
      setNewNote("");
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleCompleteToggle() {
    const nextStatus = isDone ? "open" : "done";
    setSaving(true);
    try {
      await onUpdate(f.id, { status: nextStatus });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await onDelete(f.id);
    } finally {
      setDeleting(false);
    }
  }

  if (editing) {
    return (
      <div className="followup-card" style={{ padding: 16, border: "1px solid var(--c-primary)", background: "var(--c-bg)" }}>
        <div style={{ display: "grid", gap: 12 }}>
          <div>
            <label className="form-label">Task Title</label>
            <input className="form-input" value={task} onChange={e => setTask(e.target.value)} autoFocus />
          </div>
          <div>
            <label className="form-label">Description (Optional)</label>
            <textarea className="form-input" style={{ minHeight: 60 }} value={desc} onChange={e => setDesc(e.target.value)} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
            <div>
              <label className="form-label">Company/Contact</label>
              <ContactSelect value={contact} onChange={setContact} />
            </div>
            <div>
              <label className="form-label">Due Date</label>
              <input type="date" className="form-input" value={due} onChange={e => setDue(e.target.value)} />
            </div>
            <div>
              <label className="form-label">Priority</label>
              <select className="form-input" value={pri} onChange={e => setPri(e.target.value)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>
          
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 4 }}>
            <div>
              <label className="form-label">Channel</label>
              <select className="form-input" value={channel} onChange={e => setChannel(e.target.value)}>
                <option value="email">Email</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="sms">SMS</option>
                <option value="call">Call</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div></div>
          </div>

          <div style={{ borderTop: "1px solid var(--c-border)", paddingTop: 12, marginTop: 4 }}>
            <label className="form-label">Add Note / Progress Update</label>
            <textarea className="form-input" style={{ minHeight: 60 }} value={newNote} onChange={e => setNewNote(e.target.value)} placeholder="Type a progress update or completion note..." />
          </div>

          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 8 }}>
            <button className="btn btn-sm btn-ghost" onClick={() => setEditing(false)} disabled={saving}>Cancel</button>
            <button className="btn btn-sm btn-primary" onClick={handleSave} disabled={saving}>{saving ? "Saving..." : "Save Changes"}</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`followup-card${isDone ? " done" : ""}`} style={{ position: "relative" }}>
      <div style={{ display:"flex",alignItems:"flex-start",gap:12 }}>
        <div style={{ paddingTop:2 }}>
          {isDone ? (
            <span style={{ fontSize:14,color:"var(--c-green)",cursor:"pointer" }} onClick={handleCompleteToggle} title="Reopen task">✓</span>
          ) : (
            <div style={{ cursor: "pointer" }} onClick={handleCompleteToggle} title="Mark complete">
              <PriorityDot p={f.priority} />
            </div>
          )}
        </div>

        <div style={{ flex:1,minWidth:0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div style={{
              fontSize:"0.83rem",
              fontWeight: 500,
              color: isDone ? "var(--c-ink-3)" : "var(--c-ink)",
              textDecoration: isDone ? "line-through" : "none",
              marginBottom:4,
              lineHeight:1.65,
            }}>
              {f.channel && f.channel !== "other" && (
                <span style={{ 
                  textTransform: "capitalize", 
                  fontSize: "0.7rem", 
                  background: "var(--c-subtle)", 
                  padding: "2px 6px", 
                  borderRadius: 4, 
                  marginRight: 6,
                  color: "var(--c-ink-2)",
                  border: "1px solid var(--c-border)"
                }}>
                  {f.channel}
                </span>
              )}
              {f.task}
            </div>
            
            {/* Hover Actions Menu */}
            <div className="row-actions" style={{ display: "flex", gap: 4 }}>
              <button className="btn btn-xs btn-ghost" onClick={() => setEditing(true)}>Edit</button>
              <button className="btn btn-xs btn-ghost" onClick={handleCompleteToggle}>{isDone ? "Reopen" : "Complete"}</button>
              <button className="btn btn-xs btn-ghost" onClick={handleDelete} disabled={deleting} style={{ color: "var(--c-red)" }}>Del</button>
            </div>
          </div>
          
          {f.description && (
             <div style={{ fontSize: "0.78rem", color: "var(--c-ink-2)", marginBottom: 8 }}>
               {f.description}
             </div>
          )}

          {f.notes && f.notes.length > 0 && (
            <div style={{ background: "var(--c-subtle)", padding: "8px 12px", borderRadius: 6, marginBottom: 8, display: "grid", gap: 6 }}>
              {f.notes.map((n, i) => (
                <div key={i} style={{ fontSize: "0.75rem", color: "var(--c-ink-2)" }}>
                  <strong style={{ color: "var(--c-ink-3)", marginRight: 6 }}>{new Date(n.date).toLocaleDateString()}:</strong>
                  {n.text}
                </div>
              ))}
            </div>
          )}

          <div style={{ display:"flex",alignItems:"center",gap:10,flexWrap:"wrap" }}>
            <span style={{ fontSize:"0.75rem",color:"var(--c-ink-3)" }}>
              <ContactTrigger name={f.contact}>{f.contact}</ContactTrigger>
            </span>
            <span style={{
              fontSize:"0.72rem",
              color: overdue ? "var(--c-red)" : isDone ? "var(--c-green)" : "var(--c-ink-3)",
              fontWeight: overdue ? 600 : 400,
            }}>
              {isDone ? "Completed" : overdue ? `${Math.abs(days)}d overdue` : days === 0 ? "Due today" : `Due in ${days}d`}
            </span>
            {!isDone && (
              <span className={`badge ${f.priority==="high"?"badge-red":f.priority==="medium"?"badge-amber":"badge-green"}`}>
                {f.priority}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Followups() {
  const [followups, setFollowups] = useState<Followup[]>([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState<string|null>(null);
  const [filter, setFilter]       = useState<Filter>("open");

  // Create Modal state
  const [showCreate, setShowCreate] = useState(false);
  const [newTask, setNewTask] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newContact, setNewContact] = useState("");
  const [newDue, setNewDue] = useState(() => new Date().toISOString().split("T")[0]);
  const [newPri, setNewPri] = useState("medium");
  const [newChannel, setNewChannel] = useState("email");
  const [creating, setCreating] = useState(false);

  async function handleCreateFollowup(e: React.FormEvent) {
    e.preventDefault();
    if (!newTask.trim() || !newContact.trim() || !newDue) return;
    setCreating(true);
    try {
      await api.post("/data-studio/followups", {
        task: newTask.trim(),
        description: newDesc.trim(),
        contact: newContact.trim(),
        due_date: newDue,
        priority: newPri,
        channel: newChannel,
        status: "open"
      });
      setShowCreate(false);
      setNewTask(""); setNewDesc(""); setNewContact(""); 
      setNewDue(new Date().toISOString().split("T")[0]);
      setNewPri("medium"); setNewChannel("email");
      load();
    } catch (err: unknown) {
      const e = err as { message?: string };
      setError("Failed to create follow-up: " + (e?.message || "Unknown error"));
    } finally {
      setCreating(false);
    }
  }

  async function load() {
    setLoading(true); setError(null);
    try { setFollowups(await getFollowups()); }
    catch(err:unknown) { const e = err as Error; setError(e?.message ?? "Failed to load"); }
    finally { setLoading(false); }
  }

  useEffect(() => { load(); }, []);

  async function handleUpdate(id: string, updates: Partial<Followup>) {
    // Optimistic update
    const snapshot = followups;
    const current = followups.find(f => f.id === id);
    if (!current) return;
    
    const updated = { ...current, ...updates };
    setFollowups(prev => prev.map(f => f.id === id ? updated : f));

    try {
      if (Object.keys(updates).length === 1 && updates.status) {
        await updateFollowupStatus(id, updates.status);
      } else {
        await updateFollowup(id, updated);
      }
      // Re-fetch to guarantee sync
      load().catch(() => {});
    } catch {
      setFollowups(snapshot);
    }
  }

  async function handleDelete(id: string) {
    const snapshot = followups;
    setFollowups(prev => prev.filter(f => f.id !== id));
    try {
      await deleteFollowup(id);
      load().catch(() => {});
    } catch {
      setFollowups(snapshot);
    }
  }

  const open     = followups.filter(f => f.status === "open");
  const done     = followups.filter(f => f.status === "done");
  const overdue  = followups.filter(f => f.status === "open" && daysUntil(f.due_date) < 0);

  const counts: Record<Filter, number> = {
    open: open.length, done: done.length, overdue: overdue.length, all: followups.length,
  };

  const filtered = filter === "open" ? open : filter === "done" ? done : filter === "overdue" ? overdue : followups;

  const FILTERS: { id: Filter; label: string }[] = [
    { id: "open",    label: "Open" },
    { id: "overdue", label: "Overdue" },
    { id: "done",    label: "Completed" },
    { id: "all",     label: "All" },
  ];

  const EMPTY_MSGS: Record<Filter,string> = {
    open: "No open follow-ups. You're caught up.",
    overdue: "No overdue tasks.",
    done: "Nothing completed yet.",
    all: "No follow-ups yet.",
  };

  return (
    <div>
      <style>{`
        .row-actions { opacity: 0; transition: opacity 0.1s; }
        .followup-card:hover .row-actions { opacity: 1; }
      `}</style>
      <div className="page-head" style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
        <div>
          <h1 className="page-title">Follow-ups</h1>
          <p className="page-desc">{!loading ? `${followups.length} task${followups.length !== 1 ? "s" : ""}` : "Track and manage all customer tasks"}</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="btn btn-primary btn-sm">
          + Add Follow-up
        </button>
      </div>

      {/* Filter tabs */}
      <div className="tab-bar">
        {FILTERS.map(f => (
          <button
            key={f.id}
            className={`tab-btn${filter === f.id ? " active" : ""}`}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
            {!loading && (
              <span className={`badge ${filter === f.id ? "badge-ink" : "badge-neutral"}`} style={{ marginLeft: 4 }}>
                {counts[f.id]}
              </span>
            )}
          </button>
        ))}
      </div>

      {error && (
        <div className="error-box" style={{ marginBottom: 16 }}>
          <span>{error}</span>
          <button className="btn btn-xs btn-danger" onClick={load}>Retry</button>
        </div>
      )}

      {loading && (
        <div style={{ display:"grid",gap:8 }}>
          {[1,2,3].map(i=><Skel key={i} />)}
        </div>
      )}

      {!loading && !error && filtered.length === 0 && (
        <div className="empty">
          <div className="empty-icon">✓</div>
          <div className="empty-title">All clear</div>
          <p className="empty-desc">{EMPTY_MSGS[filter]}</p>
        </div>
      )}

      {!loading && !error && filtered.length > 0 && (
        <div style={{ display:"grid",gap:8 }} className="fade-in">
          {filtered.map(f => (
            <FollowupRow 
              key={f.id} 
              f={f} 
              onUpdate={handleUpdate} 
              onDelete={handleDelete} 
            />
          ))}
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div style={{
          position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
          background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000
        }}>
          <div className="card" style={{ width: 420, padding: 24, maxHeight: "90vh", overflowY: "auto" }}>
            <h2 style={{ fontSize: "1.1rem", fontWeight: 600, marginBottom: 16 }}>Create Follow-up</h2>
            <form onSubmit={handleCreateFollowup} style={{ display: "grid", gap: 12 }}>
              <div>
                <label className="form-label">Task</label>
                <input type="text" className="form-input" placeholder="e.g. Send proposal" value={newTask} onChange={e => setNewTask(e.target.value)} required autoFocus />
              </div>
              <div>
                <label className="form-label">Contact</label>
                <ContactSelect value={newContact} onChange={setNewContact} />
              </div>
              <div>
                <label className="form-label">Description (Optional)</label>
                <textarea className="form-input" rows={2} value={newDesc} onChange={e => setNewDesc(e.target.value)} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label className="form-label">Due Date</label>
                  <input type="date" className="form-input" value={newDue} onChange={e => setNewDue(e.target.value)} required />
                </div>
                <div>
                  <label className="form-label">Priority</label>
                  <select className="form-input" value={newPri} onChange={e => setNewPri(e.target.value)}>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="form-label">Channel</label>
                <select className="form-input" value={newChannel} onChange={e => setNewChannel(e.target.value)}>
                  <option value="email">Email</option>
                  <option value="call">Call</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="sms">SMS</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 8 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShowCreate(false)} disabled={creating}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={creating || !newTask.trim() || !newContact.trim() || !newDue}>
                  {creating ? "Creating..." : "Create"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
