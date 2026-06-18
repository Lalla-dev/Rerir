import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getContacts } from "../services/contacts";
import { getRelationshipScore } from "../services/workspace";
import { ContactTrigger } from "../context/DrawerContext";
import api from "../services/api";
import { BackendOfflineCard } from "../components/DashboardPrimitives";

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

function ContactRow({ contact, fetchDelay = 0 }: { contact: string; fetchDelay?: number }) {
  const [score, setScore]       = useState<number | null>(null);
  const [scoreLoading, setScoreLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    // Stagger requests by fetchDelay ms to avoid simultaneous Gemini bursts.
    // The shared cachedFetch layer in services/workspace.ts deduplicates
    // concurrent calls to the same contact, so only one HTTP call fires
    // even if Dashboard also requests the same score.
    const timer = setTimeout(() => {
      if (cancelled) return;
      getRelationshipScore(contact)
        .then((data: { analysis: string }) => {
          if (cancelled) return;
          const s = parseScore(data.analysis ?? "");
          setScore(s);
        })
        .catch(() => { /* graceful degradation */ })
        .finally(() => { if (!cancelled) setScoreLoading(false); });
    }, fetchDelay);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [contact, fetchDelay]);

  return (
    <div
      className="card card-sm"
      style={{ display: "flex", alignItems: "center", gap: 12 }}
    >
      {/* Avatar */}
      <div className="avatar avatar-md" style={{ flexShrink: 0 }}>
        {contact.charAt(0).toUpperCase()}
      </div>

      {/* Name + score */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <ContactTrigger
          name={contact}
          style={{ fontSize: "0.9rem", fontWeight: 500, color: "var(--c-ink)" }}
        >
          {contact}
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
        <ContactTrigger name={contact} className="btn btn-secondary btn-sm">
          Quick view
        </ContactTrigger>
        <Link
          to={`/workspace/${encodeURIComponent(contact)}`}
          className="btn btn-ghost btn-sm"
          style={{ flexShrink: 0 }}
        >
          Full workspace →
        </Link>
      </div>
    </div>
  );
}

export default function Contacts() {
  const [contacts, setContacts] = useState<string[]>([]);
  const [filtered, setFiltered] = useState<string[]>([]);
  const [query,    setQuery]    = useState("");
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState<string | null>(null);

  // Create Modal state
  const [showCreate, setShowCreate] = useState(false);
  const [newContactName, setNewContactName] = useState("");
  const [creating, setCreating] = useState(false);

  async function handleCreateContact(e: React.FormEvent) {
    e.preventDefault();
    if (!newContactName.trim()) return;
    setCreating(true);
    try {
      await api.post("/data-studio/contacts", { contact: newContactName.trim() });
      setShowCreate(false);
      setNewContactName("");
      load(); // Refresh list
    } catch (err: unknown) {
      const e = err as { message?: string };
      setError("Failed to create contact: " + (e?.message || "Unknown error"));
    } finally {
      setCreating(false);
    }
  }

  async function load() {
    setLoading(true); setError(null);
    try {
      const data = await getContacts();
      setContacts(data);
      setFiltered(data);
    } catch (err: unknown) {
      const e = err as { message?: string };
      setError(e?.message ?? "Failed to load contacts");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  useEffect(() => {
    const q = query.toLowerCase();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFiltered(q ? contacts.filter(c => c.toLowerCase().includes(q)) : contacts);
  }, [query, contacts]);

  function handleExportCSV() {
    const csvContent = "data:text/csv;charset=utf-8,Contact Name\n" + filtered.map(c => '"' + c.replace(/"/g, '""') + '"').join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "rerir_contacts.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return (
    <div>
      {/* Page header */}
      <div className="page-head" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <h1 className="page-title">Contacts</h1>
          <p className="page-desc">{!loading && !error ? `${contacts.length} contact${contacts.length !== 1 ? "s" : ""}` : "All customer contacts"}</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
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
          <BackendOfflineCard onRetry={load} />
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
            ◎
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
          {filtered.map((contact, index) => (
            <ContactRow key={contact} contact={contact} fetchDelay={index * 800} />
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
