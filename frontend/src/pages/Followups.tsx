import { useEffect, useState, useMemo } from "react";
import { DndContext, type DragEndEvent, closestCorners, useDraggable, useDroppable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { CheckCircle2 } from "lucide-react";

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

const COLUMNS = ["Overdue", "Today", "Tomorrow", "This Week", "Future", "Completed"] as const;
type KanbanColumn = typeof COLUMNS[number];

function daysUntil(d: string) {
  const t = new Date(); t.setHours(0,0,0,0);
  const [y, m, day] = d.split("-").map(Number);
  const target = new Date(y, m - 1, day);
  return Math.ceil((target.getTime() - t.getTime()) / 86400000);
}

function getKanbanColumn(f: Followup): KanbanColumn {
  if (f.status === "done") return "Completed";
  const days = daysUntil(f.due_date);
  if (days < 0) return "Overdue";
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days <= 7) return "This Week";
  return "Future";
}

function PriorityDot({ p }: { p: string }) {
  const color = p === "high" ? "var(--c-red)" : p === "medium" ? "var(--c-amber)" : "var(--c-green)";
  return <span style={{ width:7,height:7,borderRadius:"50%",background:color,display:"inline-block",flexShrink:0 }} />;
}

// ----------------------------------------
// Draggable Followup Card
// ----------------------------------------
function DraggableFollowupCard({ 
  f, onUpdate, onDelete 
}: { 
  f: Followup; 
  onUpdate: (id: string, updates: Partial<Followup>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: f.id,
    data: f
  });

  const [editing, setEditing] = useState(false);
  const [task, setTask] = useState(f.task);
  const [desc, setDesc] = useState(f.description || "");
  const [due, setDue] = useState(f.due_date);
  const [pri, setPri] = useState(f.priority);
  const [newNote, setNewNote] = useState("");
  const [saving, setSaving] = useState(false);

  const style = transform ? {
    transform: CSS.Translate.toString(transform),
    zIndex: isDragging ? 100 : undefined,
    opacity: isDragging ? 0.8 : 1,
  } : undefined;

  async function handleSave() {
    setSaving(true);
    try {
      const updates: Partial<Followup> = { task, description: desc, due_date: due, priority: pri };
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

  if (editing) {
    return (
      <div className="followup-card" style={{ padding: 12, border: "1px solid var(--c-primary)", background: "var(--c-bg)", marginBottom: 8, borderRadius: 8 }}>
        <div style={{ display: "grid", gap: 8 }}>
          <input className="form-input" style={{ padding: 6, fontSize: "0.85rem" }} value={task} onChange={e => setTask(e.target.value)} autoFocus />
          <textarea className="form-input" style={{ padding: 6, fontSize: "0.8rem", minHeight: 40 }} value={desc} onChange={e => setDesc(e.target.value)} placeholder="Description..." />
          <input type="date" className="form-input" style={{ padding: 6, fontSize: "0.8rem" }} value={due} onChange={e => setDue(e.target.value)} />
          <select className="form-input" style={{ padding: 6, fontSize: "0.8rem" }} value={pri} onChange={e => setPri(e.target.value)}>
             <option value="low">Low</option>
             <option value="medium">Medium</option>
             <option value="high">High</option>
          </select>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 4 }}>
            <button className="btn btn-sm btn-ghost" style={{ padding: "4px 8px" }} onClick={() => setEditing(false)} disabled={saving}>Cancel</button>
            <button className="btn btn-sm btn-primary" style={{ padding: "4px 8px" }} onClick={handleSave} disabled={saving}>Save</button>
          </div>
        </div>
      </div>
    );
  }

  const isDone = f.status === "done";
  const days = daysUntil(f.due_date);
  const overdue = days < 0 && !isDone;

  return (
    <div 
      ref={setNodeRef} 
      style={style} 
      {...listeners} 
      {...attributes}
      className={`followup-card${isDone ? " done" : ""}`} 
      // Add a wrapper to stop propagation for button clicks
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button') || (e.target as HTMLElement).closest('.no-drag')) {
          e.stopPropagation();
        }
      }}
    >
      <div style={{ display:"flex",alignItems:"flex-start",gap:8 }}>
        <div style={{ paddingTop:2 }}>
          {isDone ? (
            <CheckCircle2 size={16} color="var(--c-green)" />
          ) : (
            <PriorityDot p={f.priority} />
          )}
        </div>

        <div style={{ flex:1,minWidth:0 }}>
           <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
             <div style={{
               fontSize:"0.83rem",
               fontWeight: 600,
               color: isDone ? "var(--c-ink-3)" : "var(--c-ink)",
               textDecoration: isDone ? "line-through" : "none",
               marginBottom: 2,
               lineHeight: 1.3,
             }}>
               {f.task}
             </div>
             
             {/* Hover Actions Menu */}
             <div className="row-actions no-drag" style={{ display: "flex", gap: 4 }}>
               <button className="btn btn-xs btn-ghost" style={{ padding: "2px 4px" }} onClick={(e) => { e.stopPropagation(); setEditing(true); }}>Edit</button>
               <button className="btn btn-xs btn-ghost" style={{ padding: "2px 4px", color: "var(--c-red)" }} onClick={(e) => { e.stopPropagation(); onDelete(f.id); }}>Del</button>
             </div>
           </div>

           <div style={{ fontSize:"0.75rem",color:"var(--c-ink-3)", marginBottom: 4 }}>
              <span className="no-drag"><ContactTrigger name={f.contact}>{f.contact}</ContactTrigger></span>
              {f.channel && f.channel !== "other" && ` • ${f.channel}`}
           </div>

           <div style={{ display:"flex",alignItems:"center",gap:6,flexWrap:"wrap", marginTop: 6 }}>
             <span style={{
               fontSize:"0.65rem",
               padding: "2px 6px",
               borderRadius: 4,
               background: overdue ? "var(--c-red-bg)" : isDone ? "var(--c-green-bg)" : "var(--c-subtle)",
               color: overdue ? "var(--c-red)" : isDone ? "var(--c-green)" : "var(--c-ink-3)",
               fontWeight: 600,
             }}>
               {isDone ? "Completed" : overdue ? `${Math.abs(days)}d overdue` : days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days}d`}
             </span>
             {!isDone && (
               <span style={{ fontSize: "0.65rem", padding: "2px 6px", borderRadius: 4, background: "var(--c-subtle)", color: "var(--c-ink-3)", fontWeight: 600, textTransform: "uppercase" }}>
                 {f.priority}
               </span>
             )}
           </div>
        </div>
      </div>
    </div>
  );
}

// ----------------------------------------
// Droppable Kanban Column
// ----------------------------------------
function DroppableColumn({ id, title, followups, onUpdate, onDelete }: { 
  id: KanbanColumn; 
  title: string; 
  followups: Followup[];
  onUpdate: (id: string, updates: Partial<Followup>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <div 
      ref={setNodeRef} 
      style={{ 
        flex: "1 1 0", 
        minWidth: 260, 
        background: isOver ? "var(--c-blue-50)" : "var(--c-bg-subtle)", 
        borderRadius: 12, 
        padding: 16,
        display: "flex",
        flexDirection: "column",
        border: isOver ? "1px dashed var(--c-blue)" : "1px solid var(--c-border)",
        transition: "all 0.2s"
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <h3 style={{ fontSize: "0.9rem", fontWeight: 700, color: "var(--c-ink)", margin: 0, textTransform: "uppercase", letterSpacing: "0.02em" }}>{title}</h3>
        <span style={{ background: "var(--c-subtle)", padding: "2px 8px", borderRadius: 12, fontSize: "0.75rem", fontWeight: 600, color: "var(--c-ink-2)" }}>{followups.length}</span>
      </div>
      <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
        {followups.map(f => (
          <DraggableFollowupCard key={f.id} f={f} onUpdate={onUpdate} onDelete={onDelete} />
        ))}
        {followups.length === 0 && (
           <div style={{ padding: 24, textAlign: "center", color: "var(--c-ink-3)", fontSize: "0.8rem", border: "1px dashed var(--c-border)", borderRadius: 8 }}>
             Drop items here
           </div>
        )}
      </div>
    </div>
  );
}

export default function Followups() {
  const [followups, setFollowups] = useState<Followup[]>([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState<string|null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [newTask, setNewTask] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newContact, setNewContact] = useState("");
  const [newDue, setNewDue] = useState(() => new Date().toISOString().split("T")[0]);
  const [newPri, setNewPri] = useState("medium");
  const [newChannel, setNewChannel] = useState("email");
  const [creating, setCreating] = useState(false);

  async function reload() {
    try { setFollowups(await getFollowups()); }
    catch(err:unknown) { const e = err as Error; setError(e?.message ?? "Failed to load"); }
  }

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const data = await getFollowups();
        if (active) {
          setFollowups(data);
          setLoading(false);
        }
      } catch (err: unknown) {
        if (active) {
          const e = err as Error;
          setError(e?.message ?? "Failed to load");
          setLoading(false);
        }
      }
    };
    init();
    return () => { active = false; };
  }, []);

  async function handleUpdate(id: string, updates: Partial<Followup>) {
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
      reload().catch(() => {});
    } catch {
      setFollowups(snapshot);
    }
  }

  async function handleDelete(id: string) {
    const snapshot = followups;
    setFollowups(prev => prev.filter(f => f.id !== id));
    try {
      await deleteFollowup(id);
      reload().catch(() => {});
    } catch {
      setFollowups(snapshot);
    }
  }

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over) return;

    const followupId = active.id as string;
    const targetColumn = over.id as KanbanColumn;
    const current = followups.find(f => f.id === followupId);
    
    if (!current) return;
    if (getKanbanColumn(current) === targetColumn) return; // No change

    const updates: Partial<Followup> = {};
    const today = new Date();
    
    if (targetColumn === "Completed") {
      updates.status = "done";
    } else {
      updates.status = "open"; // Reopen if moved out of completed
      let offset = 0;
      if (targetColumn === "Overdue") offset = -1;
      else if (targetColumn === "Today") offset = 0;
      else if (targetColumn === "Tomorrow") offset = 1;
      else if (targetColumn === "This Week") offset = 3;
      else if (targetColumn === "Future") offset = 14;

      const newDate = new Date(today);
      newDate.setDate(today.getDate() + offset);
      updates.due_date = newDate.toISOString().split("T")[0];
    }

    await handleUpdate(followupId, updates);
  }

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
      reload();
    } catch (err: unknown) {
      const e = err as { message?: string };
      setError("Failed to create follow-up: " + (e?.message || "Unknown error"));
    } finally {
      setCreating(false);
    }
  }

  // Auto-sort items
  const sortedFollowups = useMemo(() => {
    return [...followups].sort((a, b) => {
      const pMap: Record<string, number> = { high: 3, medium: 2, low: 1 };
      return (pMap[b.priority] || 0) - (pMap[a.priority] || 0);
    });
  }, [followups]);

  // Group by columns
  const columnsData: Record<KanbanColumn, Followup[]> = {
    "Overdue": [],
    "Today": [],
    "Tomorrow": [],
    "This Week": [],
    "Future": [],
    "Completed": []
  };

  sortedFollowups.forEach(f => {
    columnsData[getKanbanColumn(f)].push(f);
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 64px)" }}>
      <style>{`
        .row-actions { opacity: 0; transition: opacity 0.1s; }
        .followup-card:hover .row-actions { opacity: 1; }
        .followup-card {
           background: white;
           padding: 12px;
           border-radius: 8px;
           border: 1px solid var(--c-border);
           box-shadow: 0 1px 2px rgba(0,0,0,0.02);
           cursor: grab;
        }
        .followup-card:active {
           cursor: grabbing;
        }
        .followup-card.done {
           opacity: 0.6;
        }
      `}</style>
      <div className="page-head" style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 24 }}>
        <div>
          <h1 className="page-title">Follow-ups Board</h1>
          <p className="page-desc">{!loading ? `${followups.length} task${followups.length !== 1 ? "s" : ""}` : "Track and manage all customer tasks"}</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="btn btn-primary btn-sm">
          + Add Follow-up
        </button>
      </div>

      {error && (
        <div className="error-box" style={{ marginBottom: 16 }}>
          <span>{error}</span>
          <button className="btn btn-xs btn-danger" onClick={reload}>Retry</button>
        </div>
      )}

      {loading ? (
        <div style={{ padding: 40, textAlign: "center" }}>Loading...</div>
      ) : (
        <div style={{ flex: 1, overflowX: "auto", paddingBottom: 24 }}>
          <DndContext collisionDetection={closestCorners} onDragEnd={handleDragEnd}>
            <div style={{ display: "flex", gap: 16, height: "100%", alignItems: "stretch" }}>
              {COLUMNS.map(col => (
                <DroppableColumn key={col} id={col} title={col} followups={columnsData[col]} onUpdate={handleUpdate} onDelete={handleDelete} />
              ))}
            </div>
          </DndContext>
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
