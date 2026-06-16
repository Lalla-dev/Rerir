import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getRelationshipScore } from "../services/dashboard";
import { Skel, SectionHeader } from "./DashboardPrimitives";
import { parseScore, scoreColor } from "../lib/dashboard-utils";
import type { Deal } from "../lib/dashboard-utils";

export function RelationshipIntelligence({ contacts, contactsLoading }: {
  contacts: string[]; contactsLoading: boolean;
}) {
  type RelRow = { contact: string; score: number | null; raw: string };

  const [rows, setRows] = useState<RelRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fetchedFor = useRef<string>("");

  async function load(list: string[]) {
    if (!list.length) return;
    const key = list.slice(0, 5).join(",");
    if (key === fetchedFor.current) return;
    fetchedFor.current = key;

    setLoading(true); setError(null);
    const top = list.slice(0, 5);

    const parsed: Array<{ contact: string; score: number | null; raw: string }> = [];
    for (let i = 0; i < top.length; i++) {
      try {
        const r = await getRelationshipScore(top[i]);
        parsed.push({
          contact: top[i],
          score: parseScore(r.analysis ?? ""),
          raw: r.analysis ?? "",
        });
      } catch {
        parsed.push({ contact: top[i], score: null, raw: "" });
      }
      if (i < top.length - 1) await new Promise(res => setTimeout(res, 600));
    }

    parsed.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    setRows(parsed);
    setLoading(false);
  }

  useEffect(() => {
    if (!contactsLoading && contacts.length) {
      load(contacts);
    }
  }, [contactsLoading, contacts]);

  const navigate = useNavigate();
  const isLoading = contactsLoading || loading;

  const strong    = rows.filter(r => r.score !== null && r.score >= 70);
  const needsWork = rows.filter(r => r.score !== null && r.score < 50);
  const mid       = rows.filter(r => r.score !== null && r.score >= 50 && r.score < 70);

  return (
    <div className="card">
      <SectionHeader label="Relationship Intelligence" to="/contacts" />

      {isLoading && (
        <div style={{ display: "grid", gap: 8 }}>
          {[1, 2, 3, 4].map(i => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Skel w="28px" h={28} />
              <div style={{ flex: 1, display: "grid", gap: 5 }}>
                <Skel w="40%" h={10} />
                <Skel w="100%" h={4} />
              </div>
              <Skel w="24px" h={10} />
            </div>
          ))}
        </div>
      )}

      {!isLoading && error && (
        <div className="error-box">
          <span>{error}</span>
          <button className="btn btn-xs btn-danger" onClick={() => { fetchedFor.current = ""; load(contacts); }}>Retry</button>
        </div>
      )}

      {!isLoading && !error && rows.length === 0 && (
        <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--c-ink-3)", textAlign: "center", padding: "18px 0" }}>
          No contacts yet.
        </p>
      )}

      {!isLoading && !error && rows.length > 0 && (
        <div style={{ display: "grid", gap: 6 }}>
          {strong.length > 0 && (
            <div style={{ fontSize: "0.65rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em", color: "var(--c-green)", marginBottom: 2 }}>
              Strong
            </div>
          )}
          {strong.map(r => <RelRow key={r.contact} r={r} navigate={navigate} />)}

          {mid.length > 0 && (
            <div style={{ fontSize: "0.65rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em", color: "var(--c-ink-3)", marginTop: strong.length > 0 ? 8 : 0, marginBottom: 2 }}>
              Engaged
            </div>
          )}
          {mid.map(r => <RelRow key={r.contact} r={r} navigate={navigate} />)}

          {needsWork.length > 0 && (
            <div style={{ fontSize: "0.65rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em", color: "var(--c-red)", marginTop: (strong.length > 0 || mid.length > 0) ? 8 : 0, marginBottom: 2 }}>
              Needs attention
            </div>
          )}
          {needsWork.map(r => <RelRow key={r.contact} r={r} navigate={navigate} />)}
        </div>
      )}
    </div>
  );
}

function RelRow({ r, navigate }: { r: { contact: string; score: number | null }; navigate: ReturnType<typeof useNavigate> }) {
  return (
    <button
      type="button"
      onClick={() => navigate(`/workspace/${encodeURIComponent(r.contact)}`)}
      style={{
        display: "flex", alignItems: "center", gap: 10, width: "100%",
        background: "none", border: "none", cursor: "pointer", padding: "5px 0",
        textAlign: "left",
      }}
    >
      <div style={{
        width: 28, height: 28, borderRadius: "50%",
        background: "var(--c-muted)", border: "1px solid var(--c-border)",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: "0.7rem", fontWeight: 700, color: "var(--c-ink-2)", flexShrink: 0,
      }}>
        {r.contact.charAt(0).toUpperCase()}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: "0.82rem", fontWeight: 500, color: "var(--c-ink)", marginBottom: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {r.contact}
        </div>
        {r.score !== null && (
          <div style={{ height: 3, borderRadius: 999, background: "var(--c-muted)", overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${r.score}%`, background: scoreColor(r.score), borderRadius: 999, transition: "width 0.6s ease" }} />
          </div>
        )}
      </div>
      {r.score !== null && (
        <span style={{ fontSize: "0.78rem", fontWeight: 700, color: scoreColor(r.score), flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>
          {r.score}
        </span>
      )}
    </button>
  );
}

export function WhaleRiskMatrix({ deals }: { deals: Deal[] }) {
  const [scores, setScores] = useState<Record<string, number | null>>({});
  const [loading, setLoading] = useState(false);
  const fetched = useRef(false);

  const activeDeals = deals.filter(d => !["won", "lost"].includes(d.stage))
                           .sort((a, b) => Number(b.value) - Number(a.value))
                           .slice(0, 10);

  useEffect(() => {
    if (activeDeals.length === 0 || fetched.current) return;
    fetched.current = true;
    setLoading(true);

    const contacts = Array.from(new Set(activeDeals.map(d => d.contact)));
    const fetchScores = async () => {
      const results: Record<string, number | null> = {};
      for (let i = 0; i < contacts.length; i++) {
        try {
          const r = await getRelationshipScore(contacts[i]);
          results[contacts[i]] = parseScore(r.analysis ?? "");
        } catch {
          results[contacts[i]] = null;
        }
        if (i < contacts.length - 1) await new Promise(res => setTimeout(res, 600));
      }
      setScores(results);
      setLoading(false);
    };
    fetchScores();
  }, [activeDeals]);

  if (deals.length === 0) return null;

  const maxVal = Math.max(...activeDeals.map(d => Number(d.value)), 10000);
  
  return (
    <div className="card">
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <SectionHeader label="Whale Risk Matrix" />
        <span style={{ background: "var(--c-muted)", color: "var(--c-ink-3)", padding: "2px 6px", borderRadius: 4, fontSize: "0.6rem", textTransform: "uppercase", fontWeight: 700, marginBottom: 14 }} title="This matrix is a heuristic estimate based on AI-generated relationship scores.">Heuristic Estimate</span>
      </div>
      <p style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", marginBottom: 12, marginTop: -4 }}>
        Top 10 active deals. High value + Low relationship score = Fire Alarm.
      </p>

      {loading && Object.keys(scores).length === 0 ? (
        <div style={{ height: 200, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Skel w="100%" h={200} />
        </div>
      ) : (
        <div style={{ position: "relative", width: "100%", height: 220, background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: "var(--r-md)", overflow: "hidden" }}>
          <div style={{ position: "absolute", top: 0, left: 0, width: "50%", height: "50%", background: "rgba(254, 202, 202, 0.15)" }} />
          <div style={{ position: "absolute", top: "50%", left: 0, right: 0, borderTop: "1px dashed var(--c-border-md)" }} />
          <div style={{ position: "absolute", top: 0, bottom: 0, left: "50%", borderLeft: "1px dashed var(--c-border-md)" }} />
          <span style={{ position: "absolute", bottom: 4, left: "50%", transform: "translateX(-50%)", fontSize: "0.6rem", color: "var(--c-ink-3)", fontWeight: 600 }}>RELATIONSHIP SCORE (50)</span>
          <span style={{ position: "absolute", top: "50%", left: 4, transform: "translateY(-50%)", fontSize: "0.6rem", color: "var(--c-ink-3)", fontWeight: 600, writingMode: "vertical-rl" }}>MEDIAN VALUE</span>

          <svg width="100%" height="100%" style={{ position: "absolute", top: 0, left: 0, overflow: "visible" }}>
            {activeDeals.map(deal => {
              const score = scores[deal.contact];
              if (score === undefined || score === null) return null;
              
              const xPercent = 10 + (score / 100) * 80;
              const yPercent = 90 - (Number(deal.value) / maxVal) * 80;

              const isLate = ["proposal", "negotiation"].includes(deal.stage);
              const dotColor = isLate ? "var(--c-amber)" : "var(--c-blue)";

              return (
                <circle
                  key={deal.id}
                  cx={`${xPercent}%`}
                  cy={`${yPercent}%`}
                  r={7}
                  fill={dotColor}
                  stroke="var(--c-surface)"
                  strokeWidth={2}
                  style={{ cursor: "pointer", transition: "all 0.2s ease" }}
                  onMouseEnter={(e) => { e.currentTarget.setAttribute("r", "10"); }}
                  onMouseLeave={(e) => { e.currentTarget.setAttribute("r", "7"); }}
                >
                  <title>{`${deal.title}\nContact: ${deal.contact}\nValue: $${Number(deal.value).toLocaleString()}\nScore: ${score}`}</title>
                </circle>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}
