import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { getContacts, type Contact } from "../services/contacts";

type Filter = "all" | "needs_attention" | "on_track" | "new";
type Sort = "priority" | "alpha" | "recent";

import { DashboardLayout } from "../components/layout/DashboardLayout";
import { RelationshipCard } from "../components/cards/RelationshipCard";

export default function People() {
  const navigate = useNavigate();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("alpha");
  const [now] = useState(() => Date.now());

  useEffect(() => {
    getContacts({})
      .then(data => setContacts(Array.isArray(data) ? data : []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // Debounced search
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 200);
    return () => clearTimeout(t);
  }, [search]);

  const filtered = useMemo(() => {
    let result = [...contacts];

    // Search
    if (debouncedSearch) {
      const q = debouncedSearch.toLowerCase();
      result = result.filter(c =>
        c.name.toLowerCase().includes(q) ||
        (c.company?.toLowerCase().includes(q)) ||
        (c.email?.toLowerCase().includes(q))
      );
    }

    // Filter
    if (filter === "new") {
      const twoDays = now - 2 * 86400000;
      result = result.filter(c => (c as Contact & { created_at?: string }).created_at && new Date((c as Contact & { created_at?: string }).created_at!).getTime() > twoDays);
    }

    // Sort
    result.sort((a, b) => {
      if (sort === "alpha") return a.name.localeCompare(b.name);
      if (sort === "recent") {
        const da = (a as Contact & { created_at?: string }).created_at ? new Date((a as Contact & { created_at?: string }).created_at!).getTime() : 0;
        const db = (b as Contact & { created_at?: string }).created_at ? new Date((b as Contact & { created_at?: string }).created_at!).getTime() : 0;
        return db - da;
      }
      return a.name.localeCompare(b.name); // default
    });

    return result;
  }, [contacts, debouncedSearch, filter, sort, now]);

  const FILTERS: { key: Filter; label: string }[] = [
    { key: "all", label: "All" },
    { key: "needs_attention", label: "Needs Attention" },
    { key: "on_track", label: "On Track" },
    { key: "new", label: "New" },
  ];

  return (
    <DashboardLayout>
      <DashboardLayout.Header>
        <h1 style={{ fontSize: "1.3rem", fontWeight: 700, letterSpacing: "-0.025em", marginBottom: 4 }}>
          People
        </h1>
        <p style={{ fontSize: "0.82rem", color: "var(--c-ink-3)" }}>
          {contacts.length} relationship{contacts.length !== 1 ? "s" : ""}
        </p>
      </DashboardLayout.Header>

      <DashboardLayout.Content>
      {/* Search */}
      <div className="v3-people__search">
        <input
          className="v3-search-input"
          type="text"
          placeholder="Search people, companies..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          autoFocus
        />
        <select
          className="btn btn-secondary btn-sm"
          value={sort}
          onChange={e => setSort(e.target.value as Sort)}
          style={{ fontSize: "0.72rem", cursor: "pointer" }}
        >
          <option value="alpha">A → Z</option>
          <option value="recent">Recent first</option>
        </select>
      </div>

      {/* Filters */}
      <div className="v3-filter-group">
        {FILTERS.map(f => (
          <button
            key={f.key}
            className={`v3-filter-btn${filter === f.key ? " v3-filter-btn--active" : ""}`}
            onClick={() => setFilter(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Contact list */}
      {loading ? (
        <div style={{ display: "grid", gap: 8 }}>
          {[1, 2, 3, 4, 5].map(i => (
            <div key={i} style={{ display: "flex", gap: 12, alignItems: "center", padding: "10px 12px" }}>
              <div className="skel" style={{ width: 32, height: 32, borderRadius: "50%" }} />
              <div style={{ flex: 1 }}>
                <div className="skel" style={{ width: "40%", height: 13, borderRadius: 4, marginBottom: 4 }} />
                <div className="skel" style={{ width: "25%", height: 10, borderRadius: 4 }} />
              </div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: "60px 20px", color: "var(--c-ink-3)" }}>
          <p style={{ fontSize: "1rem", marginBottom: 8 }}>No people found.</p>
          {debouncedSearch && <p style={{ fontSize: "0.82rem" }}>Try a different search term.</p>}
        </div>
      ) : (
        <div>
          {filtered.map(c => (
            <RelationshipCard 
              key={c.id || c.name} 
              contact={c} 
              onClick={() => navigate(`/people/${encodeURIComponent(c.name)}`)} 
            />
          ))}
        </div>
      )}
      </DashboardLayout.Content>
    </DashboardLayout>
  );
}
