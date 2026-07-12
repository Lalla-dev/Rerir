import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import api from "../services/api";
import {
  fetchPriorityBoard,
  type PriorityItem,
  type PriorityBoardData,
} from "../services/priorityBoard";

import { DashboardLayout } from "../components/layout/DashboardLayout";
import { MorningBrief } from "../components/shared/MorningBrief";
import { PriorityCard } from "../components/cards/PriorityCard";
import { HeroCard } from "../components/cards/HeroCard";

function GhostState() {
  return (
    <div className="v3-ghost">
      <p className="v3-ghost__message">Nothing needs you right now.</p>
      <p className="v3-ghost__sync">Next sync in a few minutes.</p>
    </div>
  );
}

// ─── Main Page ──────────────────────────────────────────────────────────────────

export default function PriorityBoard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [profileName, setProfileName] = useState("");
  const [data, setData] = useState<PriorityBoardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [focusedIdx, setFocusedIdx] = useState(-1);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const boardRef = useRef<HTMLDivElement>(null);

  // Load data
  useEffect(() => {
    api.get("/profile").then(res => {
      if (!res.data.has_completed_onboarding) {
        navigate("/onboarding");
      }
      if (res.data.display_name) setProfileName(res.data.display_name);
    }).catch(() => {});

    fetchPriorityBoard()
      .then(setData)
      .finally(() => setLoading(false));
  }, [navigate]);

  // Keyboard navigation
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (!data) return;
      const items = data.priorityItems.filter(i => !dismissedIds.has(i.id));

      // Don't capture if user is typing in an input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      switch (e.key.toLowerCase()) {
        case "j": {
          e.preventDefault();
          setFocusedIdx(prev => Math.min(prev + 1, items.length - 1));
          break;
        }
        case "k": {
          e.preventDefault();
          setFocusedIdx(prev => Math.max(prev - 1, 0));
          break;
        }
        case "enter": {
          e.preventDefault();
          if (focusedIdx >= 0 && focusedIdx < items.length) {
            navigate(`/people/${encodeURIComponent(items[focusedIdx].contactName)}`);
          }
          break;
        }
        case "o": {
          e.preventDefault();
          if (focusedIdx >= 0 && focusedIdx < items.length) {
            navigate(`/people/${encodeURIComponent(items[focusedIdx].contactName)}`);
          }
          break;
        }
        case "a": {
          if (focusedIdx >= 0 && focusedIdx < items.length) {
            const item = items[focusedIdx];
            if (item.pendingReview) {
              e.preventDefault();
              handleAcceptReview(item);
            }
          }
          break;
        }
        case "e": {
          if (focusedIdx >= 0 && focusedIdx < items.length) {
            const item = items[focusedIdx];
            if (item.pendingReview) {
              e.preventDefault();
              navigate(`/people/${encodeURIComponent(item.contactName)}`);
            }
          }
          break;
        }
        case "d": {
          if (e.metaKey || e.ctrlKey) {
            e.preventDefault();
            if (focusedIdx >= 0 && focusedIdx < items.length) {
              handleDismiss(items[focusedIdx].id);
            }
          }
          break;
        }
        case "escape": {
          e.preventDefault();
          break;
        }
      }
    }

    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [data, focusedIdx, dismissedIds, navigate]);

  // Actions
  async function handleAcceptReview(item: PriorityItem) {
    if (!item.pendingReview) return;
    try {
      const decisions = [{
        proposal_id: item.pendingReview.id,
        action: "accept",
        edited_data: item.pendingReview.proposedData,
      }];
      await api.post(`/api/v2/capture/${item.pendingReview.captureEventId}/commit`, { decisions });
      // Refresh data
      const newData = await fetchPriorityBoard();
      setData(newData);
    } catch {
      // Silently fail — review stays visible
    }
  }

  function handleDismiss(id: string) {
    setDismissedIds(prev => new Set([...prev, id]));
  }

  // Filter dismissed items
  const activeItems = data?.priorityItems.filter(i => !dismissedIds.has(i.id)) ?? [];
  const name = profileName || user?.user_metadata?.full_name || user?.user_metadata?.name || undefined;

  // Loading skeleton
  if (loading) {
    return (
      <DashboardLayout>
        <DashboardLayout.Header>
          <div className="skel" style={{ width: 240, height: 24, borderRadius: 6 }} />
          <div className="skel" style={{ width: 160, height: 14, borderRadius: 4, marginTop: 8 }} />
        </DashboardLayout.Header>
        <DashboardLayout.Content>
          {[1, 2, 3].map(i => (
            <div key={i} className="v3-card" style={{ opacity: 1, animation: "none" }}>
              <div className="skel" style={{ width: "45%", height: 14, borderRadius: 4, marginBottom: 8 }} />
              <div className="skel" style={{ width: "80%", height: 12, borderRadius: 4 }} />
            </div>
          ))}
        </DashboardLayout.Content>
      </DashboardLayout>
    );
  }

  // Ghost state — nothing needs attention
  if (activeItems.length === 0) {
    return (
      <DashboardLayout>
        <DashboardLayout.Header>
          <MorningBrief name={name} count={0} />
        </DashboardLayout.Header>
        <DashboardLayout.Content>
          <GhostState />
        </DashboardLayout.Content>
      </DashboardLayout>
    );
  }

  return (
    <div ref={boardRef}>
      <DashboardLayout>
        <DashboardLayout.Header>
          <MorningBrief name={name} count={activeItems.length} />
        </DashboardLayout.Header>

        <DashboardLayout.Content>
          <div className="v3-card-list">
            {activeItems.map((item, idx) => {
              const props = {
                key: item.id,
                item,
                focused: focusedIdx === idx,
                onClick: () => navigate(`/people/${encodeURIComponent(item.contactName)}`),
                onAcceptReview: () => handleAcceptReview(item),
                onEditReview: () => navigate(`/people/${encodeURIComponent(item.contactName)}`)
              };

              return (
                <div key={item.id}>
                  {idx === 0 ? <HeroCard {...props} /> : <PriorityCard {...props} />}
                  {idx < activeItems.length - 1 && <hr className="v3-separator" />}
                </div>
              );
            })}
          </div>
        </DashboardLayout.Content>
      </DashboardLayout>
    </div>
  );
}
