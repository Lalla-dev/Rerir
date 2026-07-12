import { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import { getContacts, createContact, type Contact } from "../services/contacts";
import { getRelationshipScore } from "../services/workspace";
import { ContactTrigger } from "../context/DrawerContext";
import { BackendOfflineCard } from "../components/DashboardPrimitives";
import { showToast } from "../components/shared";
import { User } from "lucide-react";

// ─── Score helpers ────────────────────────────────────────────────────────────

function parseScore(raw: string): number | null {
  const m = /relationship\s*score[^0-9]*(\d{1,3})/i.exec(raw);
  if (m) return Math.min(100, Math.max(0, parseInt(m[1], 10)));
  // Fallback: first number found
  const n = /(\d{1,3})/.exec(raw);
  return n ? Math.min(100, Math.max(0, parseInt(n[1], 10))) : null;
}

function scoreColor(score: number): string {
  if (score >= 70) return "var(--c-green)";
  if (score >= 40) return "var(--c-amber)";
  return "var(--c-red)";
}

// ─── ContactRow ───────────────────────────────────────────────────────────────
// BRIDGE: This component receives `canonical_name` (string) to maintain
// compatibility with the legacy Qdrant-backed relationship score APIs.
// The `id` (UUID) is used for all Postgres CRUD operations.

function ContactRow({ contact, fetchDelay = 0 }: { contact: Contact; fetchDelay?: number }) {
  const [score, setScore]       = useState<number | null>(null);
  const [scoreLoading, setScoreLoading] = useState(true);

  // BRIDGE: Legacy relationship score API uses canonical_name
  const contactName = contact.canonical_name;

  useEffect(() => {
    let cancelled = false;
    // Stagger requests by fetchDelay ms to avoid simultaneous Gemini bursts.
    // The shared cachedFetch layer in services/workspace.ts deduplicates
    // concurrent calls to the same contact, so only one HTTP call fires
    // even if Dashboard also requests the same score.
    const timer = setTimeout(() => {
      if (cancelled) return;
      getRelationshipScore(contactName)
        .then((data: { analysis: string }) => {
          if (cancelled) return;
          const s = parseScore(data.analysis ?? "");
          setScore(s);
        })
        .catch(() => { /* graceful degradation */ })
        .finally(() => { if (!cancelled) setScoreLoading(false); });
    }, fetchDelay);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [contactName, fetchDelay]);

  return (
    <div
      className="card card-sm"
      style={{ display: "flex", alignItems: "center", gap: 12 }}
    >
      {/* Avatar */}
      <div className="avatar avatar-md" style={{ flexShrink: 0 }}>
        {contactName.charAt(0).toUpperCase()}
      </div>

      {/* Name + score */}
      <div style={{ flex: 1, minWidth: 0 }}>
        {/* BRIDGE: ContactTrigger uses canonical_name for legacy drawer */}
        <ContactTrigger
          name={contactName}
          style={{ fontSize: "0.9rem", fontWeight: 500, color: "var(--c-ink)" }}
        >
          {contactName}
        </ContactTrigger>

        {/* Score bar + number */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 5 }}>
          {scoreLoading ? (
            <div className="skel" style={{ width: "100%", height: 3, borderRadius: 2 }} />
          ) : score !== null ? (
            <>
              <div style={{ flex: 1, height: 3, borderRadius: 2, background: "var(--c-border)" }}>
                <div style={{ width: `${score}%`, height: "100%", borderRadius: 2, background: scoreColor(score) }} />
              </div>
              <span style={{ fontSize: "0.72rem", color: scoreColor(score), fontWeight: 600, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>
                {score}
              </span>
            </>
          ) : (
            <span style={{ fontSize: "0.72rem", color: "var(--c-ink-3)", fontStyle: "italic" }}>
              Score unavailable
            </span>
          )}
        </div>
      </div>

      {/* Actions */}
      <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
        {/* BRIDGE: ContactTrigger and workspace link use canonical_name for legacy Qdrant APIs */}
        <ContactTrigger name={contactName} className="btn btn-secondary btn-sm">
          Quick view
        </ContactTrigger>
        <Link
          to={`/people/${encodeURIComponent(contactName)}`}
          className="btn btn-ghost btn-sm"
          style={{ padding: "4px 8px" }}
        >
          Open Workspace →
        </Link>
      </div>
    </div>
  );
}

export default function Contacts() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [filtered, setFiltered] = useState<Contact[]>([]);
  const [query,    setQuery]    = useState("");
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Create Modal state
  const [showCreate, setShowCreate] = useState(false);
  const [newContactName, setNewContactName] = useState("");
  const [creating, setCreating] = useState(false);

  async function handleCreateContact(e: React.FormEvent) {
    e.preventDefault();
    if (!newContactName.trim()) return;
    setCreating(true);
    try {
      const created = await createContact({ canonical_name: newContactName.trim() });
      // Optimistic: prepend to list immediately
      setContacts(prev => [created, ...prev]);
      setShowCreate(false);
      setNewContactName("");
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } }; message?: string };
      setError(e?.response?.data?.detail || e?.message || "Failed to create contact");
    } finally {
      setCreating(false);
    }
  }

  const loadData = async () => {
    try {
      const data = await getContacts();
      setContacts(data);
      setFiltered(data);
      setLoading(false);
    } catch (err: unknown) {
      const e = err as { message?: string };
      setError(e?.message ?? "Failed to load contacts");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    const q = query.toLowerCase();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFiltered(q ? contacts.filter(c => c.canonical_name.toLowerCase().includes(q)) : contacts);
  }, [query, contacts]);

  function handleExportCSV() {
    const csvContent = "data:text/csv;charset=utf-8,Contact Name,Email,Job Title\n" + filtered.map(c => {
      const name = '"' + c.canonical_name.replace(/"/g, '""') + '"';
      const email = c.email ? '"' + c.email.replace(/"/g, '""') + '"' : '';
      const title = c.job_title ? '"' + c.job_title.replace(/"/g, '""') + '"' : '';
      return `${name},${email},${title}`;
    }).join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "rerir_contacts.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  const handleImportCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsImporting(true);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const token = localStorage.getItem("access_token");
      const res = await fetch("http://127.0.0.1:8000/api/v2/integrations/csv/import", {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}` },
        body: formData
      });
      if (!res.ok) throw new Error("Import failed");
      const data = await res.json();
      showToast("success", `Import complete: ${data.message}`);
      loadData();
    } catch (err) {
      console.error(err);
      showToast("error", "Failed to import CSV");
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div>
      {/* Page header */}
      <div className="page-head" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <h1 className="page-title">Contacts</h1>
          <p className="page-desc">{!loading && !error ? `${contacts.length} contact${contacts.length !== 1 ? "s" : ""}` : "All customer contacts"}</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <input 
            type="file" 
            accept=".csv" 
            ref={fileInputRef} 
            style={{ display: "none" }} 
            onChange={handleImportCSV} 
          />
          <button 
            onClick={() => fileInputRef.current?.click()} 
            className="btn btn-secondary btn-sm"
            disabled={isImporting}
          >
            {isImporting ? "Importing..." : "Import CSV"}
          </button>
          <button onClick={handleExportCSV} className="btn btn-secondary btn-sm" disabled={filtered.length === 0}>Export CSV</button>
          <button onClick={() => setShowCreate(true)} className="btn btn-primary btn-sm">+ Add contact</button>
        </div>
      </div>

      {/* Search */}
      <div style={{ marginBottom: 16 }}>
        <input
          className="form-input"
          style={{ maxWidth: 340 }}
          placeholder="Search contacts…"
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
      </div>

      {/* Error */}
      {error && (
        <div style={{ marginBottom: 16 }}>
          <BackendOfflineCard onRetry={loadData} />
        </div>
      )}

      {/* Loading skeletons */}
      {loading && (
        <div style={{ display: "grid", gap: 8 }}>
          {[1, 2, 3, 4, 5].map(i => (
            <div key={i} className="card card-sm" style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div className="skel" style={{ width: 36, height: 36, borderRadius: "50%", flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <div className="skel" style={{ width: "35%", height: 13, marginBottom: 7 }} />
                <div className="skel" style={{ width: "18%", height: 10 }} />
              </div>
              <div className="skel" style={{ width: 80, height: 28, borderRadius: 6 }} />
            </div>
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && filtered.length === 0 && (
        <div className="card" style={{ padding: "60px 40px", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", background: "var(--c-bg)", border: "1px dashed var(--c-border)" }}>
          <div style={{ width: 64, height: 64, borderRadius: "50%", background: "var(--c-subtle)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--c-ink-3)", fontSize: "2rem", marginBottom: 16 }}>
            <User size={32} />
          </div>
          <h3 style={{ margin: "0 0 8px", fontSize: "1.2rem", fontWeight: 600 }}>{query ? "No contacts match your search" : "Your Relationship Graph"}</h3>
          <p style={{ margin: 0, fontSize: "0.95rem", color: "var(--c-ink-3)", maxWidth: 350 }}>
            {query
              ? "Try adjusting your search term to find what you're looking for."
              : "Your contacts and relationships will appear here once you add them or log a meeting. Start building your CRM today."}
          </p>
          {!query && (
            <button onClick={() => setShowCreate(true)} className="btn btn-primary" style={{ marginTop: 24, padding: "10px 24px" }}>+ Add Your First Contact</button>
          )}
        </div>
      )}

      {/* Contact list */}
      {!loading && !error && filtered.length > 0 && (
        <div style={{ display: "grid", gap: 6 }} className="fade-in">
          {filtered.map((contact, i) => (
            <ContactRow key={contact.id} contact={contact} fetchDelay={i * 200} />
          ))}
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div style={{
          position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
          background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000
        }}>
          <div className="card" style={{ width: 400, padding: 24 }}>
            <h2 style={{ fontSize: "1.1rem", fontWeight: 600, marginBottom: 16 }}>Create Contact</h2>
            <form onSubmit={handleCreateContact}>
              <div style={{ marginBottom: 16 }}>
                <label className="form-label">Contact Name</label>
                <input 
                  type="text" 
                  className="form-input" 
                  placeholder="e.g. Acme Corp" 
                  value={newContactName} 
                  onChange={e => setNewContactName(e.target.value)}
                  autoFocus
                  required
                />
              </div>
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                <button type="button" className="btn btn-ghost" onClick={() => setShowCreate(false)} disabled={creating}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={creating || !newContactName.trim()}>
                  {creating ? "Creating..." : "Create Contact"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
