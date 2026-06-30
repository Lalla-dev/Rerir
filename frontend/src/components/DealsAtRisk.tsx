import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getRelationshipScore } from "../services/dashboard";
import { Skel, SectionHeader } from "./DashboardPrimitives";
import { parseScore } from "../lib/dashboard-utils";
import type { Deal } from "../lib/dashboard-utils";

export function DealsAtRisk({ deals }: { deals: Deal[] }) {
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

  const atRisk = activeDeals.filter(d => {
    const score = scores[d.contact];
    return score !== null && score !== undefined && score < 50;
  });

  return (
    <div className="card">
      <SectionHeader label="Deals at Risk" />
      <p style={{ fontSize: "0.75rem", color: "var(--c-ink-3)", marginBottom: 12, marginTop: -4 }}>
        Active deals where the relationship health score is critical (under 50).
      </p>

      {loading && Object.keys(scores).length === 0 ? (
        <div style={{ display: "grid", gap: 12 }}>
          <Skel w="100%" h={24} />
          <Skel w="100%" h={24} />
          <Skel w="100%" h={24} />
        </div>
      ) : atRisk.length === 0 ? (
        <div className="empty" style={{ padding: "16px 0" }}>
          <p className="empty-desc">No high-value deals are currently showing relationship risks.</p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {atRisk.map(deal => (
            <div key={deal.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 12px", background: "var(--c-bg-subtle)", borderRadius: "var(--r-md)", border: "1px solid var(--c-border)" }}>
              <div>
                <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--c-ink)" }}>{deal.title}</div>
                <div style={{ fontSize: "0.75rem", color: "var(--c-ink-2)" }}>
                  <Link to={`/workspace/${encodeURIComponent(deal.contact)}`} style={{ color: "var(--c-brand)", textDecoration: "none" }}>{deal.contact}</Link> · ${Number(deal.value).toLocaleString()}
                </div>
              </div>
              <div style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--c-red)" }}>
                Score: {scores[deal.contact]}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
