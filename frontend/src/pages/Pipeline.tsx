import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  DndContext, DragOverlay, PointerSensor,
  useSensor, useSensors, useDroppable, useDraggable,
  closestCenter, type DragStartEvent, type DragEndEvent,
} from "@dnd-kit/core";
import { getPipeline, updateDealStage } from "../services/pipeline";
import { ContactTrigger } from "../context/DrawerContext";
import api from "../services/api";
import { BackendOfflineCard } from "../components/DashboardPrimitives";

type Deal = { id: string; contact: string; title: string; value: number; stage: string };
type PipelineData = Record<string, Deal[]>;

const STAGES = ["lead","qualified","demo","proposal","negotiation","won","lost"] as const;

// Stage accent colours — mapped to CSS tokens where possible, exact values for dnd feedback
const STAGE_META: Record<string, { label: string; color: string; badge: string }> = {
  lead:        { label: "Lead",        color: "#818CF8", badge: "badge-neutral" },
  qualified:   { label: "Qualified",   color: "#60A5FA", badge: "badge-blue"    },
  demo:        { label: "Demo",        color: "#38BDF8", badge: "badge-blue"    },
  proposal:    { label: "Proposal",    color: "#FBBF24", badge: "badge-amber"   },
  negotiation: { label: "Negotiation", color: "#FB923C", badge: "badge-amber"   },
  won:         { label: "Won",         color: "#34D399", badge: "badge-green"   },
  lost:        { label: "Lost",        color: "#9CA3AF", badge: "badge-neutral" },
};

// ─── DealCard ─────────────────────────────────────────────────────────────────

function DealCard({ deal, isDragging = false, isOverlay = false }: {
  deal: Deal; isDragging?: boolean; isOverlay?: boolean;
}) {
  const navigate = useNavigate();
  const { attributes, listeners, setNodeRef, transform, isDragging: activeDrag } = useDraggable({ id: deal.id, data: { deal } });

  function handleClick(e: React.MouseEvent) {
    if (isOverlay) return;
    e.stopPropagation();
    navigate(`/workspace/${encodeURIComponent(deal.contact)}`);
  }

  return (
    <div
      ref={isOverlay ? undefined : setNodeRef}
      {...(isOverlay ? {} : { ...attributes, ...listeners })}
      className={`deal-card${isDragging ? " dragging" : ""}${isOverlay ? " overlay" : ""}${activeDrag ? "" : " deal-card-clickable"}`}
      style={{ transform: transform ? `translate3d(${transform.x}px,${transform.y}px,0)` : undefined }}
      onClick={handleClick}
      title={`Open ${deal.contact}'s workspace`}
    >
      <div style={{ fontSize: "0.83rem", fontWeight: 600, color: "var(--c-ink)", marginBottom: 3, lineHeight: 1.3 }}>
        {deal.title}
      </div>
      <div style={{ fontSize: "0.72rem", color: "var(--c-ink-3)", marginBottom: 8 }}>
        <ContactTrigger name={deal.contact}>{deal.contact}</ContactTrigger>
      </div>
      <div style={{ fontSize: "0.83rem", fontWeight: 700, color: "var(--c-ink-2)", fontVariantNumeric: "tabular-nums" }}>
        ${Number(deal.value).toLocaleString()}
      </div>
    </div>
  );
}

// ─── KanbanColumn ─────────────────────────────────────────────────────────────

function KanbanColumn({ stage, deals, activeId, errorDealId, errorMsg, onErrorDismiss }: {
  stage: string; deals: Deal[]; activeId: string | null; errorDealId: string | null; errorMsg?: string; onErrorDismiss: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  const meta       = STAGE_META[stage] ?? { label: stage, color: "#9CA3AF", badge: "badge-neutral" };
  const stageValue = deals.reduce((s, d) => s + Number(d.value || 0), 0);

  return (
    <div className="kanban-col">
      {/* Header */}
      <div className="kanban-col-head" style={{ color: meta.color }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span className="kanban-col-title">{meta.label}</span>
          <span className={`badge ${meta.badge}`}>{deals.length}</span>
        </div>
        <div className="kanban-col-meta">${stageValue.toLocaleString()}</div>
      </div>

      {/* Drop zone */}
      <div ref={setNodeRef} className={`kanban-drop-zone${isOver ? " over" : ""}`}>
        {errorDealId && (
          <div className="error-box" style={{ fontSize: "0.75rem", display: "flex", gap: "4px", alignItems: "center" }}>
            <span style={{ flex: 1 }}>{errorMsg || "Move failed — reverted"}</span>
            <button className="btn btn-ghost btn-xs" onClick={onErrorDismiss} style={{ padding: "0 4px", color: "var(--c-red)" }}>×</button>
          </div>
        )}
        {deals.length === 0 && !isOver && (
          <div className="empty" style={{ padding: "20px 8px" }}>
            <p className="empty-desc">No deals</p>
          </div>
        )}
        {deals.map(deal => (
          <DealCard key={deal.id} deal={deal} isDragging={deal.id === activeId} />
        ))}
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function Pipeline() {
  const [pipeline,   setPipeline]   = useState<PipelineData | null>(null);
  const [loading,    setLoading]    = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [activeId,   setActiveId]   = useState<string | null>(null);
  const [activeDeal, setActiveDeal] = useState<Deal | null>(null);
  const [errorCols,  setErrorCols]  = useState<Record<string, { stage: string; msg: string }>>({});
  const snapshotRef = useRef<PipelineData | null>(null);

  // Create Modal state
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newContact, setNewContact] = useState("");
  const [newValue, setNewValue] = useState("");
  const [newStage, setNewStage] = useState<string>("lead");
  const [creating, setCreating] = useState(false);

  async function handleCreateDeal(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || !newContact.trim() || isNaN(Number(newValue))) return;
    setCreating(true);
    try {
      await api.post("/data-studio/deals", {
        title: newTitle.trim(),
        contact: newContact.trim(),
        value: Number(newValue),
        stage: newStage
      });
      setShowCreate(false);
      setNewTitle(""); setNewContact(""); setNewValue(""); setNewStage("lead");
      load(); // Refresh pipeline
    } catch (err: unknown) {
      const e = err as { message?: string };
      setFetchError("Failed to create deal: " + (e?.message || "Unknown error"));
    } finally {
      setCreating(false);
    }
  }

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { delay: 200, tolerance: 5 } }));

  async function load() {
    setLoading(true); setFetchError(null);
    try {
      const data = await getPipeline();
      const norm: PipelineData = {};
      for (const s of STAGES) norm[s] = data[s] ?? [];
      setPipeline(norm);
    } catch (err: unknown) { const e = err as { response?: { data?: { detail?: string } }, message?: string }; setFetchError(e?.response?.data?.detail ?? e?.message ?? "Failed to load"); }
    finally { setLoading(false); }
  }

  useEffect(() => { load(); }, []);

  function handleDragStart({ active }: DragStartEvent) {
    setActiveId(active.id as string);
    setActiveDeal(Object.values(pipeline ?? {}).flat().find(d => d.id === active.id) ?? null);
  }

  async function handleDragEnd({ active, over }: DragEndEvent) {
    setActiveId(null); setActiveDeal(null);
    if (!over || !pipeline) return;
    const dealId   = active.id as string;
    const newStage = over.id as string;
    const curStage = STAGES.find(s => pipeline[s]?.some(d => d.id === dealId));
    if (!curStage || curStage === newStage) return;

    snapshotRef.current = JSON.parse(JSON.stringify(pipeline));
    const deal = pipeline[curStage].find(d => d.id === dealId)!;
    setPipeline(prev => prev ? {
      ...prev,
      [curStage]: prev[curStage].filter(d => d.id !== dealId),
      [newStage]: [...prev[newStage], { ...deal, stage: newStage }],
    } : prev);

    try { await updateDealStage(dealId, newStage, deal.contact); }
    catch (err: unknown) {
      const e = err as { code?: string, response?: { status?: number } };
      
      // Force a full server re-fetch to guarantee the DOM and DND-kit sync correctly after a failed optimistic move
      load();
      
      let msg = "Move failed — reverted";
      if (e.code === "ERR_NETWORK" || !e.response) {
        msg = "Cannot reach server (connection refused)";
      } else if (e.response?.status === 422) {
        msg = "Invalid deal ID or payload (422)";
      }
      
      setErrorCols(prev => ({ ...prev, [dealId]: { stage: newStage, msg } }));
    }
  }

  const allDeals   = pipeline ? Object.values(pipeline).flat() : [];
  const totalValue = allDeals.reduce((s, d) => s + Number(d.value || 0), 0);

  // Loading
  if (loading) {
    return (
      <div>
        <div className="page-head">
          <h1 className="page-title">Pipeline</h1>
          <p className="page-desc">Sales deal tracker</p>
        </div>
        <div className="kanban-board">
          {STAGES.map(stage => (
            <div key={stage} className="kanban-col">
              <div className="kanban-col-head" style={{ color: STAGE_META[stage].color }}>
                <div className="skel" style={{ width: "60%", height: 10 }} />
                <div className="skel" style={{ width: "40%", height: 9, marginTop: 6 }} />
              </div>
              <div className="kanban-drop-zone">
                <div className="skel" style={{ height: 80, borderRadius: 8 }} />
                <div className="skel" style={{ height: 80, borderRadius: 8 }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Error
  if (fetchError) {
    return (
      <div>
        <div className="page-head"><h1 className="page-title">Pipeline</h1></div>
        <BackendOfflineCard onRetry={load} />
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="page-head" style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
        <div>
          <h1 className="page-title">Pipeline</h1>
          <div style={{ display: "flex", gap: 16, marginTop: 4 }}>
            <span style={{ fontSize: "0.8rem", color: "var(--c-ink-3)" }}>
              <strong style={{ color: "var(--c-ink)", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{allDeals.length}</strong> deals
            </span>
            <span style={{ fontSize: "0.8rem", color: "var(--c-ink-3)" }}>
              <strong style={{ color: "var(--c-ink)", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>${totalValue.toLocaleString()}</strong> total value
            </span>
          </div>
        </div>
        <button onClick={() => setShowCreate(true)} className="btn btn-primary btn-sm">+ Add deal</button>
      </div>
      {/* Board */}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        {allDeals.length === 0 ? (
          <div className="card" style={{ margin: "60px auto", maxWidth: 500, padding: "60px 40px", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", background: "var(--c-bg)", border: "1px dashed var(--c-border)" }}>
            <div style={{ width: 64, height: 64, borderRadius: "50%", background: "var(--c-subtle)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--c-ink-3)", fontSize: "2rem", marginBottom: 16 }}>
              📈
            </div>
            <h3 style={{ margin: "0 0 8px", fontSize: "1.2rem", fontWeight: 600 }}>Your pipeline is empty</h3>
            <p style={{ margin: 0, fontSize: "0.95rem", color: "var(--c-ink-3)", maxWidth: 380, lineHeight: 1.5 }}>
              Use the Meeting Processor to automatically extract deal signals from transcripts, or manually add your first deal to start tracking revenue.
            </p>
            <button onClick={() => setShowCreate(true)} className="btn btn-primary" style={{ marginTop: 24, padding: "10px 24px" }}>+ Add Your First Deal</button>
          </div>
        ) : (
          <div className="kanban-board">
            {STAGES.map(stage => {
              const stageDeals = pipeline?.[stage] ?? [];
              const errorDealId = Object.keys(errorCols).find(id => errorCols[id].stage === stage) ?? null;
              return (
                <KanbanColumn
                  key={stage}
                  stage={stage}
                  deals={stageDeals}
                  activeId={activeId}
                  errorDealId={errorDealId}
                  errorMsg={errorDealId ? errorCols[errorDealId].msg : undefined}
                  onErrorDismiss={() => errorDealId && setErrorCols(p => { const n = { ...p }; delete n[errorDealId]; return n; })}
                />
              );
            })}
          </div>
        )}
        <DragOverlay dropAnimation={{ duration: 180, easing: "ease" }}>
          {activeDeal ? <DealCard deal={activeDeal} isOverlay /> : null}
        </DragOverlay>
      </DndContext>

      {/* Create Deal Modal */}
      {showCreate && (
        <div style={{
          position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
          background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000
        }}>
          <div className="card" style={{ width: 420, padding: 24 }}>
            <h2 style={{ fontSize: "1.1rem", fontWeight: 600, marginBottom: 16 }}>Create Deal</h2>
            <form onSubmit={handleCreateDeal}>
              <div style={{ marginBottom: 12 }}>
                <label className="form-label">Deal Title</label>
                <input type="text" className="form-input" placeholder="e.g. Enterprise License" value={newTitle} onChange={e => setNewTitle(e.target.value)} required autoFocus />
              </div>
              <div style={{ marginBottom: 12 }}>
                <label className="form-label">Contact Name</label>
                <input type="text" className="form-input" placeholder="e.g. Acme Corp" value={newContact} onChange={e => setNewContact(e.target.value)} required />
              </div>
              <div style={{ marginBottom: 12 }}>
                <label className="form-label">Value ($)</label>
                <input type="number" className="form-input" placeholder="e.g. 50000" value={newValue} onChange={e => setNewValue(e.target.value)} required min="0" />
              </div>
              <div style={{ marginBottom: 20 }}>
                <label className="form-label">Stage</label>
                <select className="form-input" value={newStage} onChange={e => setNewStage(e.target.value)}>
                  {STAGES.map(s => <option key={s} value={s}>{STAGE_META[s].label}</option>)}
                </select>
              </div>
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShowCreate(false)} disabled={creating}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={creating || !newTitle.trim() || !newContact.trim() || !newValue}>
                  {creating ? "Creating..." : "Create Deal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
