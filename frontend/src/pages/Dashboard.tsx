import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Sparkles } from "lucide-react";
import {
  getContacts, getFeed
} from "../services/dashboard";
import api from "../services/api";
import { showToast } from "../components/shared";
import { InboxFeed } from "../components/InboxFeed";
import type { FeedItem } from "../components/InboxFeed";
import { greeting } from "../lib/dashboard-utils";
import { motion } from "motion/react";
import { pageTransition } from "../lib/motion";

export default function Dashboard() {
  const [contacts,  setContacts]  = useState<string[]>([]);
  const [feed,      setFeed]      = useState<FeedItem[]>([]);
  
  const [cL, setCL] = useState(true);
  const [feedL, setFeedL] = useState(true);
  const [profileName, setProfileName] = useState("");

  const navigate = useNavigate();

  async function loadC() { try { setContacts(await getContacts()); } catch (e) { console.error(e); } finally { setCL(false); } }
  async function loadFeed() { try { setFeed(await getFeed()); } catch (e) { console.error(e); } finally { setFeedL(false); } }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadC(); loadFeed();

    api.get("/profile").then(res => {
      if (!res.data.has_completed_onboarding) {
        navigate("/onboarding");
      }
      if (res.data.display_name) setProfileName(res.data.display_name);
    }).catch(() => {});
  }, [navigate]);

  const coreLoading = feedL;

  const handleApprove = async (item: FeedItem) => {
    try {
      const decisions = item.proposals.map(p => ({
        proposal_id: p.id,
        action: "accept",
        edited_data: p.proposed_data
      }));
      await api.post(`/api/v2/capture/${item.id}/commit`, { decisions });
      loadFeed();
    } catch (e) {
      console.error(e);
      showToast("error", "Failed to commit");
    }
  };

  const handleDiscard = async (item: FeedItem) => {
    try {
      const decisions = item.proposals.map(p => ({
        proposal_id: p.id,
        action: "reject",
        edited_data: p.proposed_data
      }));
      await api.post(`/api/v2/capture/${item.id}/commit`, { decisions });
      loadFeed();
    } catch (e) {
      console.error(e);
      showToast("error", "Failed to discard");
    }
  };

  const handleEdit = (item: FeedItem) => {
    showToast("info", "Reviewing proposals is handled by the global ProposalReview modal. Feature coming soon.");
  };

  if (!coreLoading && feed.length === 0 && contacts.length === 0) {
    return (
      <motion.div {...pageTransition} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '100px 0', textAlign: 'center' }}>
        <div style={{ width: 64, height: 64, background: 'var(--c-subtle)', borderRadius: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '2rem', marginBottom: 24, color: 'var(--c-ink-2)' }}>
          <Sparkles size={24} />
        </div>
        <h2 style={{ fontSize: '1.5rem', marginBottom: 12 }}>Welcome to your Intelligence Feed</h2>
        <p style={{ color: 'var(--c-ink-2)', maxWidth: 400, marginBottom: 32 }}>
          Your Inbox is currently empty. Connect your integrations or capture a meeting to start seeing intelligence flow in.
        </p>
        <div style={{ display: 'flex', gap: 16 }}>
          <button className="btn btn-primary" onClick={() => {
            const e = new KeyboardEvent('keydown', { key: 'k', metaKey: true });
            window.dispatchEvent(e);
          }}>Log a Note (Cmd+K)</button>
          <button className="btn btn-secondary" onClick={() => window.dispatchEvent(new CustomEvent('trigger-sync', { detail: 'calendar' }))}>Sync Calendar</button>
          <button className="btn btn-secondary" onClick={() => window.dispatchEvent(new CustomEvent('trigger-sync', { detail: 'gmail' }))}>Sync Gmail</button>
          <Link to="/integrations" className="btn btn-ghost">Integrations</Link>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div {...pageTransition}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 40, maxWidth: 800, margin: "0 auto 40px auto" }}>
        <div>
          <h1 className="animate-greeting" style={{
            fontSize: "1.75rem", fontWeight: 800, letterSpacing: "-0.035em",
            color: "var(--c-ink)", margin: 0, lineHeight: 1.2,
          }}>
            {greeting(profileName)}
          </h1>
          <span className="animate-greeting-delay" style={{ fontSize: "0.9rem", color: "var(--c-ink-3)", fontWeight: 500, display: "block", marginTop: 4 }}>
            Here is what happened while you were away.
          </span>
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <button className="btn btn-secondary btn-sm" onClick={() => window.dispatchEvent(new CustomEvent('trigger-sync', { detail: 'calendar' }))}>Sync Calendar</button>
          <button className="btn btn-secondary btn-sm" onClick={() => window.dispatchEvent(new CustomEvent('trigger-sync', { detail: 'gmail' }))}>Sync Gmail</button>
        </div>
      </div>

      <div style={{ maxWidth: 800, margin: "0 auto" }}>
        {feedL ? (
          <div style={{ color: "var(--c-ink-3)" }}>Loading intelligence feed...</div>
        ) : (
          <InboxFeed 
            items={feed}
            onApprove={handleApprove}
            onDiscard={handleDiscard}
            onEdit={handleEdit}
          />
        )}
      </div>
    </motion.div>
  );
}
