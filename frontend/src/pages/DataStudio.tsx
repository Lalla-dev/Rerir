import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { AgGridReact } from "ag-grid-react";
import type { ColDef, CellValueChangedEvent } from "ag-grid-community";
import "ag-grid-community/styles/ag-grid.css";
import "ag-grid-community/styles/ag-theme-quartz.css";
import { getEntityData, patchEntityData, postAiCommand, createEntityData, deleteEntityData } from "../services/dataStudio";
import type { DataStudioEdit } from "../services/dataStudio";

type Tab = "contacts" | "deals" | "followups" | "timeline";

export default function DataStudio() {
  const [activeTab, setActiveTab] = useState<Tab>("contacts");
  const [rowData, setRowData] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);
  const [aiCommand, setAiCommand] = useState("");
  const [aiPreview, setAiPreview] = useState<{ id: string; field: string; old: unknown; new: unknown }[] | null>(null);
  const [applying, setApplying] = useState(false);

  const gridRef = useRef<AgGridReact>(null);

  // Define column definitions for each tab
  const colDefsMap: Record<Tab, ColDef[]> = useMemo(() => ({
    contacts: [
      { field: "contact", headerName: "Name", editable: true, checkboxSelection: true, headerCheckboxSelection: true },
      { field: "company", headerName: "Company", editable: true },
      { field: "industry", headerName: "Industry", editable: true },
    ],
    deals: [
      { field: "title", headerName: "Deal Name", editable: true, checkboxSelection: true, headerCheckboxSelection: true },
      { field: "contact", headerName: "Contact", editable: true },
      { field: "stage", headerName: "Stage", editable: true, cellEditor: 'agSelectCellEditor', cellEditorParams: { values: ['lead', 'qualified', 'demo', 'proposal', 'negotiation', 'won', 'lost'] } },
      { field: "value", headerName: "Value", editable: true, filter: 'agNumberColumnFilter' },
    ],
    followups: [
      { field: "task", headerName: "Task", editable: true, checkboxSelection: true, headerCheckboxSelection: true },
      { field: "contact", headerName: "Contact", editable: true },
      { field: "status", headerName: "Status", editable: true, cellEditor: 'agSelectCellEditor', cellEditorParams: { values: ['open', 'done'] } },
      { field: "due_date", headerName: "Due Date", editable: true },
      { field: "priority", headerName: "Priority", editable: true, cellEditor: 'agSelectCellEditor', cellEditorParams: { values: ['low', 'medium', 'high'] } },
    ],
    timeline: [
      { field: "contact", headerName: "Contact", editable: true, checkboxSelection: true, headerCheckboxSelection: true },
      { field: "text", headerName: "Note", editable: true, flex: 1 },
      { field: "category", headerName: "Category", editable: true },
      { field: "created_at", headerName: "Date", editable: true },
    ]
  }), []);

  const defaultColDef = useMemo<ColDef>(() => ({
    sortable: true,
    filter: true,
    resizable: true,
    enableRowGroup: true,
  }), []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setRowData([]);
    setAiPreview(null);
    try {
      const data = await getEntityData(activeTab);
      setRowData(data);
    } catch (e) {
      console.error("Failed to load data for tab:", activeTab, e);
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData();
  }, [loadData]);

  const onCellValueChanged = async (event: CellValueChangedEvent) => {
    const { data, colDef, newValue, oldValue } = event;
    if (newValue === oldValue || !colDef.field) return;
    try {
      await patchEntityData(activeTab, [{ id: data.id, updates: { [colDef.field]: newValue } }]);
      // Optionally notify success
    } catch (e) {
      console.error("Failed to patch edit", e);
      // Revert cell back (simplified handling)
      if (event.node) event.node.setDataValue(colDef.field, oldValue);
    }
  };

  const handleAiCommandSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiCommand.trim()) return;
    setApplying(true);
    try {
      const res = await postAiCommand(activeTab, aiCommand);
      try {
        let diffStr = res.diff.trim();
        if (diffStr.startsWith("```json")) diffStr = diffStr.substring(7);
        if (diffStr.startsWith("```")) diffStr = diffStr.substring(3);
        if (diffStr.endsWith("```")) diffStr = diffStr.substring(0, diffStr.length - 3);
        const parsed = JSON.parse(diffStr);
        setAiPreview(Array.isArray(parsed) ? parsed : []);
      } catch (err) {
        console.error("Failed to parse AI response:", err);
        setAiPreview([]);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setApplying(false);
    }
  };

  const applyAiPreview = async () => {
    if (!aiPreview || aiPreview.length === 0) return;
    setApplying(true);
    try {
      const editsByNode: Record<string, Record<string, unknown>> = {};
      for (const p of aiPreview) {
        if (!editsByNode[p.id]) editsByNode[p.id] = {};
        editsByNode[p.id][p.field] = p.new;
      }
      const edits: DataStudioEdit[] = Object.keys(editsByNode).map(id => ({ id, updates: editsByNode[id] }));
      await patchEntityData(activeTab, edits);
      setAiCommand("");
      loadData();
    } catch (err) {
      console.error(err);
    } finally {
      setApplying(false);
    }
  };

  const cancelAiPreview = () => setAiPreview(null);

  const exportCsv = () => {
    if (gridRef.current) {
      gridRef.current.api.exportDataAsCsv();
    }
  };

  const addRow = async () => {
    try {
      const payload: Record<string, unknown> = {};
      const res = await createEntityData(activeTab, payload);
      setRowData([{ id: res.id, created_at: res.created_at, ...payload }, ...rowData]);
    } catch (e) {
      console.error("Failed to add row", e);
    }
  };

  const deleteSelected = async () => {
    if (!gridRef.current) return;
    const selectedNodes = gridRef.current.api.getSelectedNodes();
    if (selectedNodes.length === 0) return;
    if (!confirm(`Delete ${selectedNodes.length} selected row(s)?`)) return;
    try {
      setLoading(true);
      const deletePromises = selectedNodes.map(n => deleteEntityData(activeTab, n.data.id));
      await Promise.all(deletePromises);
      await loadData();
    } catch (e) {
      console.error("Failed to delete rows", e);
      setLoading(false);
    }
  };

  return (
    <div style={{ height: "100vh", display: "flex", flexDirection: "column", backgroundColor: "var(--c-bg)" }}>
      {/* Header */}
      <div style={{ padding: "16px 24px", borderBottom: "1px solid var(--c-border)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", gap: 24, alignItems: "center" }}>
          <h1 style={{ margin: 0, fontSize: "1.25rem", color: "var(--c-ink)" }}>Data Studio</h1>
          <div style={{ display: "flex", gap: 8 }}>
            {(["contacts", "deals", "followups", "timeline"] as Tab[]).map(t => (
              <button
                key={t}
                onClick={() => setActiveTab(t)}
                style={{
                  padding: "6px 12px",
                  borderRadius: 6,
                  border: "none",
                  backgroundColor: activeTab === t ? "var(--c-ink)" : "transparent",
                  color: activeTab === t ? "var(--c-bg)" : "var(--c-ink-2)",
                  cursor: "pointer",
                  fontWeight: activeTab === t ? 600 : 400,
                  textTransform: "capitalize",
                }}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          <button
            onClick={addRow}
            style={{
              padding: "8px 16px",
              borderRadius: 6,
              border: "1px solid var(--c-border)",
              backgroundColor: "white",
              cursor: "pointer",
              fontWeight: 500
            }}
          >
            + Add Row
          </button>
          <button
            onClick={deleteSelected}
            style={{
              padding: "8px 16px",
              borderRadius: 6,
              border: "1px solid #ffcccb",
              color: "red",
              backgroundColor: "white",
              cursor: "pointer",
              fontWeight: 500
            }}
          >
            🗑 Delete Selected
          </button>
          <button
            onClick={exportCsv}
            style={{
              padding: "8px 16px",
              borderRadius: 6,
              border: "1px solid var(--c-border)",
              backgroundColor: "white",
              cursor: "pointer",
              fontWeight: 500
            }}
          >
            Export CSV
          </button>
        </div>
      </div>

      {/* AI Command Bar */}
      <div style={{ padding: "16px 24px", borderBottom: "1px solid var(--c-border)", backgroundColor: "var(--c-bg-subtle)" }}>
        <form onSubmit={handleAiCommandSubmit} style={{ display: "flex", gap: 12 }}>
          <input
            type="text"
            placeholder="AI Command: e.g. 'Clean company names', 'Flag stale deals'..."
            value={aiCommand}
            onChange={e => setAiCommand(e.target.value)}
            disabled={applying || loading}
            style={{
              flex: 1,
              padding: "10px 16px",
              borderRadius: 8,
              border: "1px solid var(--c-border)",
              fontSize: "0.95rem"
            }}
          />
          <button
            type="submit"
            disabled={applying || loading || !aiCommand.trim()}
            style={{
              padding: "10px 24px",
              borderRadius: 8,
              border: "none",
              backgroundColor: "var(--c-primary)",
              color: "white",
              fontWeight: 600,
              cursor: "pointer"
            }}
          >
            {applying ? "Running..." : "Preview AI Actions"}
          </button>
        </form>

        {aiPreview && (
          <div style={{ marginTop: 16, padding: 16, backgroundColor: "white", borderRadius: 8, border: "1px solid var(--c-border)" }}>
            <h3 style={{ margin: "0 0 12px 0", fontSize: "1rem" }}>Preview Changes ({aiPreview.length})</h3>
            {aiPreview.length === 0 ? (
              <p style={{ margin: 0, color: "var(--c-ink-3)" }}>No changes suggested.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 20, maxHeight: 150, overflowY: "auto", fontSize: "0.85rem", color: "var(--c-ink-2)" }}>
                {aiPreview.map((p, i) => (
                  <li key={i} style={{ marginBottom: 4 }}>
                    Change <strong>{p.field}</strong>: <del style={{ color: "var(--c-red)" }}>{JSON.stringify(p.old)}</del> &rarr; <ins style={{ color: "var(--c-green)" }}>{JSON.stringify(p.new)}</ins>
                  </li>
                ))}
              </ul>
            )}
            <div style={{ display: "flex", gap: 12, marginTop: 16 }}>
              <button onClick={applyAiPreview} disabled={applying || aiPreview.length === 0} style={{ padding: "6px 16px", backgroundColor: "var(--c-ink)", color: "white", border: "none", borderRadius: 6, cursor: "pointer" }}>Apply Changes</button>
              <button onClick={cancelAiPreview} disabled={applying} style={{ padding: "6px 16px", backgroundColor: "transparent", color: "var(--c-ink-2)", border: "1px solid var(--c-border)", borderRadius: 6, cursor: "pointer" }}>Cancel</button>
            </div>
          </div>
        )}
      </div>

      {/* Grid */}
      <div className="ag-theme-quartz" style={{ flex: 1, width: "100%" }}>
        {loading ? (
          <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100%" }}>
            <div style={{ color: "var(--c-ink-3)" }}>Loading data...</div>
          </div>
        ) : (
          <AgGridReact
            ref={gridRef}
            rowData={rowData}
            columnDefs={colDefsMap[activeTab]}
            defaultColDef={defaultColDef}
            rowSelection="multiple"
            onCellValueChanged={onCellValueChanged}
            suppressRowClickSelection={true}
          />
        )}
      </div>
    </div>
  );
}
