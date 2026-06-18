import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { AgGridReact } from "ag-grid-react";
import type { ColDef, CellValueChangedEvent } from "ag-grid-community";
import { ModuleRegistry, ClientSideRowModelModule, ValidationModule, RowSelectionModule, QuickFilterModule, TextFilterModule, NumberFilterModule, CellStyleModule } from "ag-grid-community";
import { themeQuartz } from "ag-grid-community";
import "ag-grid-community/styles/ag-grid.css";
import "ag-grid-community/styles/ag-theme-quartz.css";
import Papa from "papaparse";
import { Search, Upload, Download, Loader2 } from "lucide-react";
import { BackendOfflineCard } from "../components/DashboardPrimitives";

ModuleRegistry.registerModules([ClientSideRowModelModule, ValidationModule, RowSelectionModule, QuickFilterModule, TextFilterModule, NumberFilterModule, CellStyleModule]);
import { getEntityData, patchEntityData, createEntityData, importCsvData } from "../services/dataStudio";

export interface Dataset {
  id: string;
  name: string;
  data: Record<string, unknown>[];
  isCRM: boolean;
}

export default function DataStudio() {
  const [datasets, setDatasets] = useState<Dataset[]>([
    { id: 'crm', name: 'CRM Master', data: [], isCRM: true }
  ]);
  const [activeDatasetId, setActiveDatasetId] = useState<string>('crm');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [isImporting, setIsImporting] = useState(false);
  const [importResults, setImportResults] = useState<{ imported: number; updated: number; skipped: number; errors: string[] } | null>(null);

  const activeDataset = datasets.find(d => d.id === activeDatasetId) || datasets[0];
  const rowData = activeDataset.data;

  const gridRef = useRef<AgGridReact>(null);

  // We map backend data into a unified spreadsheet view
  // Contacts is the root entity. We join Deals and Timeline based on Contact name.
  // In a robust system, we join by ID, but for this unified prototype we join by Name/Email since that's what the import uses.

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cData, dData, tData] = await Promise.all([
        getEntityData("contacts"),
        getEntityData("deals"),
        getEntityData("timeline")
      ]);

      // Merge into unified rows
      const merged = cData.map(c => {
        // Find matching deal (most recent/valuable)
        const cDeals = dData.filter(d => d.contact === c.contact);
        const latestDeal = cDeals.length > 0 ? cDeals[0] : null; // simplified
        
        // Find latest note
        const cNotes = tData.filter(t => t.contact === c.contact).sort((a, b) => {
          const aTime = a.created_at ? new Date(a.created_at as string).getTime() : 0;
          const bTime = b.created_at ? new Date(b.created_at as string).getTime() : 0;
          return bTime - aTime;
        });
        const latestNote = cNotes.length > 0 ? cNotes[0] : null;

        return {
          id: c.id, // The row ID is the contact ID
          name: c.contact || "",
          email: c.email || "",
          company: c.company || "",
          contact_no: c.phone || "",
          industry: c.industry || "",
          
          deal_id: latestDeal?.id || null,
          stage: latestDeal?.stage || "lead",
          deal_value: latestDeal?.value || 0,
          
          note_id: latestNote?.id || null,
          notes: latestNote?.text || "",
        };
      });
      setDatasets(prev => prev.map(d => d.id === 'crm' ? { ...d, data: merged } : d));
      setError(false);
    } catch (e) {
      console.error("Failed to load CRM data:", e);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const colDefs = useMemo<ColDef[]>(() => {
    if (!activeDataset.isCRM) {
      if (!rowData || rowData.length === 0) return [];
      // Generate dynamic columns for non-CRM dataset based on the first row's keys
      return Object.keys(rowData[0]).map(key => ({
        field: key,
        headerName: key,
        editable: true,
        minWidth: 150
      }));
    }

    const baseCols: ColDef[] = [
      { field: "name", headerName: "Name", editable: true, checkboxSelection: true, headerCheckboxSelection: true, minWidth: 200, pinned: "left" },
      { field: "email", headerName: "Email", editable: true, minWidth: 200 },
      { field: "company", headerName: "Company", editable: true, minWidth: 150 },
      { field: "contact_no", headerName: "Contact No.", editable: true, minWidth: 150 },
      { field: "industry", headerName: "Industry", editable: true, minWidth: 150 },
      { 
        field: "stage", 
        headerName: "Stage", 
        editable: true, 
        cellEditor: 'agSelectCellEditor', 
        cellEditorParams: { values: ['lead', 'qualified', 'demo', 'proposal', 'negotiation', 'won', 'lost'] },
        minWidth: 130
      },
      { 
        field: "deal_value", 
        headerName: "Deal Value", 
        editable: true, 
        filter: 'agNumberColumnFilter',
        valueFormatter: (params) => params.value != null ? `$${Number(params.value).toLocaleString()}` : "$0",
        minWidth: 130
      },
      { field: "notes", headerName: "Latest Note", editable: true, flex: 1, minWidth: 300, cellEditor: 'agLargeTextCellEditor' },
    ];

    // AI Computed Columns
    const aiCols: ColDef[] = [
      {
        headerName: "AI Relationship Score",
        valueGetter: (p) => {
          if (!p.data) return null;
          const val = Number(p.data.deal_value || 0);
          return Math.round(Math.min(100, Math.max(0, 40 + (val / 5000))));
        },
        editable: false,
        minWidth: 180,
        cellStyle: (p) => ({
          color: p.value > 70 ? 'var(--c-green)' : p.value < 40 ? 'var(--c-red)' : 'var(--c-amber)',
          fontWeight: 'bold'
        })
      },
      {
        headerName: "AI Suggested Action",
        valueGetter: (p) => {
          if (!p.data) return null;
          const stage = p.data.stage || '';
          if (stage === 'proposal' || stage === 'negotiation') return "Follow up to close deal";
          if (stage === 'lead') return "Send initial discovery email";
          return "Nurture relationship";
        },
        editable: false,
        minWidth: 220,
        cellStyle: { color: 'var(--c-blue)', fontStyle: 'italic' }
      }
    ];

    // Discover dynamic columns from data
    const existingFields = new Set([...baseCols.map(c => c.field), "id", "deal_id", "note_id"]);
    const dynamicCols: ColDef[] = [];
    rowData.forEach(row => {
      Object.keys(row).forEach(key => {
        if (!existingFields.has(key)) {
          existingFields.add(key);
          dynamicCols.push({ field: key, headerName: key.charAt(0).toUpperCase() + key.slice(1), editable: true, minWidth: 150 });
        }
      });
    });

    return [...baseCols, ...dynamicCols, ...aiCols];
  }, [rowData, activeDataset.isCRM]);

  const defaultColDef = useMemo<ColDef>(() => ({
    sortable: true,
    filter: true,
    resizable: true,
    enableRowGroup: true,
    menuTabs: ['filterMenuTab', 'generalMenuTab', 'columnsMenuTab'],
  }), []);

  const onCellValueChanged = async (event: CellValueChangedEvent) => {
    const { data, colDef, newValue, oldValue, node } = event;
    if (newValue === oldValue || !colDef.field) return;

    if (!activeDataset.isCRM) {
      // Local state update only
      setDatasets(prev => prev.map(d => {
        if (d.id === activeDataset.id) {
          const newData = [...d.data];
          if (node && node.rowIndex !== null) {
            newData[node.rowIndex] = { ...newData[node.rowIndex], [colDef.field!]: newValue };
          }
          return { ...d, data: newData };
        }
        return d;
      }));
      return;
    }

    try {
      const field = colDef.field;
      
      // Determine which entity to update based on field
      if (['name', 'email', 'company', 'contact_no', 'industry'].includes(field)) {
        // Map UI field to backend field
        let backendField = field;
        if (field === "name") backendField = "contact";
        if (field === "contact_no") backendField = "phone";
        
        await patchEntityData("contacts", [{ id: data.id, updates: { [backendField]: newValue } }]);
      } 
      else if (['stage', 'deal_value'].includes(field)) {
        let backendField = field === "deal_value" ? "value" : "stage";
        
        if (data.deal_id) {
          // Update existing deal
          await patchEntityData("deals", [{ id: data.deal_id, updates: { [backendField]: newValue } }]);
        } else {
          // Create new deal for this contact
          const res = await createEntityData("deals", { 
            contact: data.name, 
            title: `Deal with ${data.name}`,
            [backendField]: newValue 
          });
          // Update row data locally to track new deal_id
          if (event.node) event.node.setDataValue("deal_id", res.id);
        }
      }
      else if (field === 'notes') {
        if (data.note_id) {
           await patchEntityData("timeline", [{ id: data.note_id, updates: { text: newValue } }]);
        } else {
           const res = await createEntityData("timeline", {
             contact: data.name,
             text: newValue,
             category: "note"
           });
           if (event.node) event.node.setDataValue("note_id", res.id);
        }
      }
    } catch (e) {
      console.error("Failed to patch edit", e);
      if (event.node) event.node.setDataValue(colDef.field, oldValue);
      setSaveError("Intelligence Engine Offline. Change reverted.");
      setTimeout(() => setSaveError(null), 3000);
    }
  };

  const [saveError, setSaveError] = useState<string | null>(null);

  const exportCsv = () => {
    if (gridRef.current) {
      gridRef.current.api.exportDataAsCsv({ fileName: "crm-export.csv" });
    }
  };

  // Smart CSV Import Logic
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        if (results.data && results.data.length > 0) {
          const rows = results.data as Record<string, unknown>[];
          const newDatasetId = `ds-${Date.now()}`;
          setDatasets(prev => [
            ...prev,
            {
              id: newDatasetId,
              name: file.name,
              data: rows,
              isCRM: false
            }
          ]);
          setActiveDatasetId(newDatasetId);
        }
      }
    });
    e.target.value = '';
  };

  const importToCRM = async () => {
    if (activeDataset.isCRM || activeDataset.data.length === 0) return;
    setIsImporting(true);
    setImportResults(null);
    
    // Auto-map logic to match expected backend keys
    const mappedRows = activeDataset.data.map(row => {
      const data: Record<string, unknown> = {};
      Object.entries(row).forEach(([rawHeader, value]) => {
        const header = rawHeader.trim();
        const lower = header.toLowerCase();
        
        let targetKey = header;
        // Basic normalization to expected CRM keys
        if (['name', 'contact', 'client'].includes(lower)) targetKey = 'Name';
        if (['email', 'e-mail'].includes(lower)) targetKey = 'Email';
        if (['company', 'organization'].includes(lower)) targetKey = 'Company';
        if (['phone', 'contact no.'].includes(lower)) targetKey = 'Contact No.';
        if (['value', 'deal value', 'amount'].includes(lower)) targetKey = 'Deal Value';
        
        data[targetKey] = value;
      });
      return { data };
    });

    try {
      const res = await importCsvData({ 
        rows: mappedRows, 
        import_mode: "update", // Default to intelligent update for unified sheet
        dry_run: false 
      });
      
      setImportResults(res);
      await loadData();
    } catch (e) {
      console.error("Import failed", e);
      setImportResults({ imported: 0, updated: 0, skipped: mappedRows.length, errors: [String(e)] });
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div style={{ padding: "32px 40px", height: "100vh", display: "flex", flexDirection: "column", backgroundColor: "var(--c-bg-subtle)" }}>
      {/* Header Area */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: "1.75rem", fontWeight: 600, color: "var(--c-ink)" }}>Data Studio</h1>
            <p style={{ margin: "4px 0 0 0", color: "var(--c-ink-2)" }}>Universal, real-time editable spreadsheet.</p>
          </div>
          
          <div style={{ display: "flex", gap: 8 }}>
            {datasets.map(ds => (
              <button
                key={ds.id}
                onClick={() => setActiveDatasetId(ds.id)}
                style={{
                  padding: "6px 12px",
                  borderRadius: 6,
                  border: "1px solid",
                  borderColor: activeDatasetId === ds.id ? "var(--c-blue)" : "var(--c-border)",
                  backgroundColor: activeDatasetId === ds.id ? "var(--c-blue-50)" : "white",
                  color: activeDatasetId === ds.id ? "var(--c-blue-700)" : "var(--c-ink-2)",
                  fontWeight: activeDatasetId === ds.id ? 600 : 500,
                  cursor: "pointer",
                  fontSize: "0.85rem"
                }}
              >
                {ds.name}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", gap: 12, alignItems: "center", alignSelf: "flex-start" }}>
          {/* Search */}
          <div style={{ position: "relative" }}>
            <Search size={18} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--c-ink-3)" }} />
            <input 
              type="text" 
              placeholder="Search data..." 
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
              style={{ padding: "8px 16px 8px 36px", borderRadius: 8, border: "1px solid var(--c-border)", width: 200, outline: "none" }}
            />
          </div>
          
          {!activeDataset.isCRM && (
            <button onClick={importToCRM} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 16px", backgroundColor: "var(--c-blue)", border: "1px solid var(--c-blue-600)", borderRadius: 8, cursor: "pointer", color: "white", fontWeight: 600 }}>
              <Upload size={16} />
              Import Into CRM
            </button>
          )}

          <label style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 16px", backgroundColor: "white", border: "1px solid var(--c-border)", borderRadius: 8, cursor: "pointer", color: "var(--c-ink-2)", fontWeight: 500 }}>
            <Upload size={16} />
            Upload CSV
            <input type="file" accept=".csv" onChange={handleFileUpload} style={{ display: "none" }} />
          </label>
          
          <button onClick={exportCsv} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 16px", backgroundColor: "white", border: "1px solid var(--c-border)", borderRadius: 8, cursor: "pointer", color: "var(--c-ink-2)", fontWeight: 500 }}>
            <Download size={16} />
            Export
          </button>
        </div>
      </div>

      {isImporting && (
         <div style={{ marginBottom: 16, padding: "12px 16px", backgroundColor: "var(--c-blue-50)", color: "var(--c-blue-700)", borderRadius: 8, display: "flex", alignItems: "center", gap: 12 }}>
            <Loader2 size={16} className="animate-spin" />
            Processing intelligent import...
         </div>
      )}

      {importResults && (
         <div style={{ marginBottom: 16, padding: "12px 16px", backgroundColor: "var(--c-green-50)", color: "var(--c-green-700)", borderRadius: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
               <strong>Import Successful:</strong> {importResults.imported} imported, {importResults.updated} updated, {importResults.skipped} skipped.
            </div>
            <button onClick={() => setImportResults(null)} style={{ background: "none", border: "none", cursor: "pointer", color: "inherit", fontWeight: 600 }}>✕</button>
         </div>
      )}

      {saveError && (
         <div style={{ marginBottom: 16, padding: "12px 16px", backgroundColor: "var(--c-red-bg)", color: "var(--c-red)", borderRadius: 8, display: "flex", alignItems: "center", gap: 12, border: "1px solid #FECACA" }}>
            <span>⚠</span>
            {saveError}
         </div>
      )}

      {/* Main Sheet */}
      <div className="ag-theme-quartz" style={{ flex: 1, width: "100%", borderRadius: 12, overflow: "hidden", border: "1px solid var(--c-border)", backgroundColor: "white", display: "flex", flexDirection: "column" }}>
        {loading ? (
          <div style={{ display: "flex", justifyContent: "center", alignItems: "center", flex: 1 }}>
            <Loader2 size={32} className="animate-spin" style={{ color: "var(--c-ink-3)" }} />
          </div>
        ) : error ? (
          <div style={{ padding: 40, margin: "auto" }}>
            <BackendOfflineCard onRetry={loadData} />
          </div>
        ) : rowData.length === 0 ? (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 40 }}>
            <div className="card" style={{ maxWidth: 500, padding: "60px 40px", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", background: "var(--c-bg)", border: "1px dashed var(--c-border)" }}>
              <div style={{ width: 64, height: 64, borderRadius: "50%", background: "var(--c-subtle)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--c-ink-3)", fontSize: "2rem", marginBottom: 16 }}>
                📊
              </div>
              <h3 style={{ margin: "0 0 8px", fontSize: "1.2rem", fontWeight: 600 }}>Your Universal Spreadsheet is empty</h3>
              <p style={{ margin: 0, fontSize: "0.95rem", color: "var(--c-ink-3)", maxWidth: 380, lineHeight: 1.5 }}>
                Import a CSV to instantly populate your CRM, or add your first contact manually.
              </p>
              <label className="btn btn-primary" style={{ marginTop: 24, padding: "10px 24px", cursor: "pointer" }}>
                <Upload size={16} /> Import CSV
                <input type="file" accept=".csv" onChange={handleFileUpload} style={{ display: "none" }} />
              </label>
            </div>
          </div>
        ) : (
          <AgGridReact
            ref={gridRef}
            rowData={rowData}
            columnDefs={colDefs}
            defaultColDef={defaultColDef}
            rowSelection="multiple"
            onCellValueChanged={onCellValueChanged}
            suppressRowClickSelection={true}
            quickFilterText={searchText}
            // Use custom CSS variables to match Rerir light theme
            theme={themeQuartz}
          />
        )}
      </div>
    </div>
  );
}
