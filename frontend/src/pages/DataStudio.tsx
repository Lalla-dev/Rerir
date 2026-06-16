import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { AgGridReact } from "ag-grid-react";
import type { ColDef, CellValueChangedEvent } from "ag-grid-community";
import { ModuleRegistry, ClientSideRowModelModule, ValidationModule } from "ag-grid-community";
import { themeQuartz } from "ag-grid-community";
import "ag-grid-community/styles/ag-grid.css";
import "ag-grid-community/styles/ag-theme-quartz.css";
import Papa from "papaparse";
import { Search, Upload, Download, Loader2 } from "lucide-react";

ModuleRegistry.registerModules([ClientSideRowModelModule, ValidationModule]);
import { getEntityData, patchEntityData, createEntityData, importCsvData } from "../services/dataStudio";

export default function DataStudio() {
  const [rowData, setRowData] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchText, setSearchText] = useState("");

  // Import CSV State
  const [showImportModal, setShowImportModal] = useState(false);
  const [importHeaders, setImportHeaders] = useState<string[]>([]);
  const [importAllRows, setImportAllRows] = useState<Record<string, unknown>[]>([]);
  const [importMapping, setImportMapping] = useState<Record<string, string>>({}); // target CRM field -> CSV header
  const [isImporting, setIsImporting] = useState(false);
  const [importResults, setImportResults] = useState<{ imported: number; updated: number; skipped: number; errors: string[] } | null>(null);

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
      setRowData(merged);
    } catch (e) {
      console.error("Failed to load CRM data:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const colDefs = useMemo<ColDef[]>(() => [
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
      valueFormatter: (params) => {
        return params.value != null ? `$${Number(params.value).toLocaleString()}` : "$0";
      },
      minWidth: 130
    },
    { field: "notes", headerName: "Latest Note", editable: true, flex: 1, minWidth: 300, cellEditor: 'agLargeTextCellEditor' },
  ], []);

  const defaultColDef = useMemo<ColDef>(() => ({
    sortable: true,
    filter: true,
    resizable: true,
    menuTabs: ['filterMenuTab'],
  }), []);

  const onCellValueChanged = async (event: CellValueChangedEvent) => {
    const { data, colDef, newValue, oldValue } = event;
    if (newValue === oldValue || !colDef.field) return;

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
    }
  };

  const exportCsv = () => {
    if (gridRef.current) {
      gridRef.current.api.exportDataAsCsv({ fileName: "crm-export.csv" });
    }
  };

  // CSV Import Logic
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        if (results.meta.fields) {
          const headers = results.meta.fields;
          const rows = results.data as Record<string, unknown>[];
          
          setImportHeaders(headers);
          setImportAllRows(rows);
          
          // Intelligent auto-detection of fields
          const newMapping: Record<string, string> = {};
          const crmFields = ["Name", "Email", "Company", "Contact No.", "Industry", "Stage", "Deal Value", "Notes"];
          
          const aliases: Record<string, string[]> = {
            "Name": ["name", "first name", "contact", "contact name", "client"],
            "Email": ["email", "email address", "e-mail"],
            "Company": ["company", "organization", "account"],
            "Contact No.": ["phone", "contact no.", "mobile", "cell", "telephone"],
            "Industry": ["industry", "sector", "vertical"],
            "Stage": ["stage", "status", "pipeline stage"],
            "Deal Value": ["deal value", "value", "amount", "size", "mrr", "arr"],
            "Notes": ["notes", "description", "background", "comments"]
          };

          let mapConfidence = 0;

          crmFields.forEach(f => {
            // Find best matching header
            const match = headers.find(h => aliases[f].includes(h.toLowerCase().trim()));
            if (match) {
              newMapping[f] = match;
              mapConfidence++;
            }
          });

          setImportMapping(newMapping);
          setImportResults(null);
          
          // If confidence is high (we found at least Name or Email), we auto-import.
          if (newMapping["Name"] || newMapping["Email"]) {
             executeImport(false, rows, newMapping);
             setShowImportModal(false);
          } else {
             // Low confidence, ask user to review mapping
             setShowImportModal(true);
          }
        }
      }
    });
    // Reset file input
    e.target.value = '';
  };

  const executeImport = async (isDryRun: boolean, rowsToImport = importAllRows, mapping = importMapping) => {
    if (rowsToImport.length === 0) return;
    setIsImporting(true);
    
    const mappedRows = rowsToImport.map(row => {
      const data: Record<string, unknown> = {};
      Object.entries(mapping).forEach(([crmField, csvHeader]) => {
        if (csvHeader && row[csvHeader]) {
          data[crmField] = row[csvHeader];
        }
      });
      return { data };
    });

    try {
      const res = await importCsvData({ 
        rows: mappedRows, 
        import_mode: "update", // Default to intelligent update for unified sheet
        dry_run: isDryRun 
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
        <div>
          <h1 style={{ margin: 0, fontSize: "1.75rem", fontWeight: 600, color: "var(--c-ink)" }}>CRM Ledger</h1>
          <p style={{ margin: "4px 0 0 0", color: "var(--c-ink-2)" }}>Unified, real-time editable spreadsheet.</p>
        </div>

        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          {/* Search */}
          <div style={{ position: "relative" }}>
            <Search size={18} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--c-ink-3)" }} />
            <input 
              type="text" 
              placeholder="Search CRM..." 
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
              style={{ padding: "8px 16px 8px 36px", borderRadius: 8, border: "1px solid var(--c-border)", width: 250, outline: "none" }}
            />
          </div>
          
          <label style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 16px", backgroundColor: "white", border: "1px solid var(--c-border)", borderRadius: 8, cursor: "pointer", color: "var(--c-ink-2)", fontWeight: 500 }}>
            <Upload size={16} />
            Import CSV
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

      {/* Main Sheet */}
      <div className="ag-theme-quartz" style={{ flex: 1, width: "100%", borderRadius: 12, overflow: "hidden", border: "1px solid var(--c-border)", backgroundColor: "white" }}>
        {loading ? (
          <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100%" }}>
            <Loader2 size={32} className="animate-spin" style={{ color: "var(--c-ink-3)" }} />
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

      {/* Manual Mapping Modal (Fallback only) */}
      {showImportModal && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 999 }}>
          <div style={{ backgroundColor: "white", width: 600, maxHeight: "90vh", borderRadius: 12, padding: 24, overflowY: "auto", display: "flex", flexDirection: "column" }}>
            <h2 style={{ margin: "0 0 16px", fontSize: "1.25rem" }}>Review CSV Import</h2>
            <p style={{ margin: "0 0 24px", color: "var(--c-ink-2)" }}>We couldn't automatically map all your columns. Please review the mapping before importing.</p>
            
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 24 }}>
              {["Name", "Email", "Company", "Contact No.", "Industry", "Stage", "Deal Value", "Notes"].map(field => (
                <div key={field} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <label style={{ fontSize: "0.85rem", fontWeight: 600 }}>{field}{field === "Name" ? "*" : ""}</label>
                  <select 
                    value={importMapping[field] || ""} 
                    onChange={e => setImportMapping({...importMapping, [field]: e.target.value})}
                    style={{ padding: 8, borderRadius: 6, border: "1px solid var(--c-border)", outline: "none" }}
                  >
                    <option value="">-- Ignore --</option>
                    {importHeaders.map(h => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
              ))}
            </div>
            
            <div style={{ display: "flex", gap: 12, justifyContent: "flex-end" }}>
               <button onClick={() => setShowImportModal(false)} style={{ padding: "8px 16px", backgroundColor: "transparent", border: "1px solid var(--c-border)", borderRadius: 6, cursor: "pointer" }}>Cancel</button>
               <button onClick={() => { setShowImportModal(false); executeImport(false); }} style={{ padding: "8px 16px", backgroundColor: "var(--c-ink)", color: "white", border: "none", borderRadius: 6, cursor: "pointer" }}>Complete Import</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
