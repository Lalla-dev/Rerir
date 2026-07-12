import React from "react";
import { Link } from "react-router-dom";
import { ContactTrigger } from "../context/DrawerContext";
import { MessageSquare, Calendar, FileText, Sparkles, Zap, Mail } from "lucide-react";

interface Proposal {
  id: string;
  capture_event_id: string;
  proposal_type: string;
  proposed_data: any;
  confidence: number;
  reasoning: string;
  status: string;
}

export interface FeedItem {
  id: string;
  input_type: string;
  source: string;
  raw_content: string;
  status: string;
  created_at: string;
  resolved_contact_name: string;
  proposals: Proposal[];
}

interface InboxFeedProps {
  items: FeedItem[];
  onApprove: (item: FeedItem) => void;
  onDiscard: (item: FeedItem) => void;
  onEdit: (item: FeedItem) => void;
}

export function InboxFeed({ items, onApprove, onDiscard, onEdit }: InboxFeedProps) {
  const getIcon = (source: string, inputType: string) => {
    if (source === "gmail") return <Mail size={16} />;
    if (source === "slack") return <MessageSquare size={16} />;
    if (source === "calendar" || inputType === "meeting_transcript") return <Calendar size={16} />;
    return <FileText size={16} />;
  };

  const getSourceLabel = (source: string) => {
    if (source === "gmail") return "Gmail";
    if (source === "slack") return "Slack";
    if (source === "calendar") return "Google Meet";
    return "Manual Note";
  };

  const pendingItems = items.filter(i => i.status === "proposals_ready" || i.status === "pending");
  const processedItems = items.filter(i => i.status === "committed" || i.status === "rejected");

  return (
    <div className="inbox-feed">
      {pendingItems.length > 0 && (
        <div style={{ marginBottom: 40 }}>
          <h2 style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--c-ink)", letterSpacing: "0.05em", marginBottom: 16, textTransform: "uppercase" }}>
            Action Required
          </h2>
          <div style={{ display: "grid", gap: 16 }}>
            {pendingItems.map(item => (
              <div key={item.id} className="card hover-card" style={{ padding: 20, borderLeft: "3px solid var(--c-brand)", position: "relative" }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                  <div style={{ fontSize: "1.5rem", display: "flex", alignItems: "center", height: 24 }}>{getIcon(item.source, item.input_type)}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                      <span style={{ 
                        fontWeight: 600, 
                        fontSize: "0.75rem", 
                        padding: "2px 8px", 
                        borderRadius: "12px", 
                        background: "var(--c-surface)", 
                        border: "1px solid var(--c-border)",
                        color: "var(--c-ink-2)",
                        textTransform: "uppercase",
                        letterSpacing: "0.02em"
                      }}>
                        {getSourceLabel(item.source)}
                      </span>
                      <span style={{ color: "var(--c-ink-3)", fontSize: "0.85rem" }}>•</span>
                      <ContactTrigger name={item.resolved_contact_name || "Unknown"} style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--c-ink)" }}>
                        {item.resolved_contact_name || "Unknown"}
                      </ContactTrigger>
                      <span style={{ color: "var(--c-ink-3)", fontSize: "0.85rem", marginLeft: "auto" }}>
                        {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>

                    <div style={{ color: "var(--c-ink-2)", fontSize: "0.9rem", lineHeight: 1.5, marginBottom: 16, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden", fontStyle: "italic" }}>
                      "{item.raw_content}"
                    </div>

                    <div style={{ background: "var(--c-subtle)", borderRadius: 8, padding: 16, marginBottom: 16, border: "1px solid var(--c-border)" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                        <span style={{ display: 'flex', alignItems: 'center' }}><Sparkles size={14} color="var(--c-brand)" /></span>
                        <span style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", color: "var(--c-brand)", letterSpacing: "0.05em" }}>
                          AI Understood
                        </span>
                      </div>
                      
                      {item.proposals.length === 0 ? (
                        <div style={{ fontSize: "0.85rem", color: "var(--c-ink-2)" }}>Analyzing content...</div>
                      ) : (
                        <div style={{ display: "grid", gap: 12 }}>
                          {item.proposals.map(p => (
                            <div key={p.id} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                              <div style={{ color: "var(--c-green)", marginTop: 2 }}><Zap size={12} /></div>
                              <div>
                                <div style={{ fontSize: "0.85rem", color: "var(--c-ink)", fontWeight: 500 }}>
                                  {p.proposal_type === "create_deal" && `Create Deal: ${p.proposed_data?.title || 'Unknown'} ($${p.proposed_data?.value || 0})`}
                                  {p.proposal_type === "update_deal" && `Update Deal to ${p.proposed_data?.stage || 'Unknown'}`}
                                  {p.proposal_type === "create_followup" && `Create Task: ${p.proposed_data?.task || 'Unknown'}`}
                                  {(p.proposal_type === "create_memory" || p.proposal_type === "log_interaction") && `Log Note: ${p.proposed_data?.category || 'general'}`}
                                  {p.proposal_type === "competitor_mention" && `Competitor Mentioned: ${p.proposed_data?.competitor || 'Unknown'}`}
                                  {p.proposal_type === "buying_signal" && `Buying Signal: ${p.proposed_data?.signal || 'Unknown'}`}
                                </div>
                                <div style={{ fontSize: "0.8rem", color: "var(--c-ink-3)", marginTop: 2 }}>
                                  {p.reasoning}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                      <button className="btn btn-secondary btn-sm" onClick={() => onDiscard(item)}>
                        Discard
                      </button>
                      <button className="btn btn-secondary btn-sm" onClick={() => onEdit(item)}>
                        Review & Edit
                      </button>
                      <button className="btn btn-primary btn-sm" style={{ background: "var(--c-ink)", color: "white" }} onClick={() => onApprove(item)}>
                        Approve All
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {processedItems.length > 0 && (
        <div>
          <h2 style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--c-ink-3)", letterSpacing: "0.05em", marginBottom: 16, textTransform: "uppercase" }}>
            Recently Processed
          </h2>
          <div style={{ display: "grid", gap: 8 }}>
            {processedItems.map(item => (
              <div key={item.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 8 }}>
                <div style={{ display: "flex", alignItems: "center", opacity: 0.7 }}>{getIcon(item.source, item.input_type)}</div>
                <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: "0.85rem", color: "var(--c-ink-2)" }}>
                    {item.status === "committed" ? "Logged and processed" : "Discarded"} item from <span style={{fontWeight: 500}}>{getSourceLabel(item.source)}</span> for
                  </span>
                  <ContactTrigger name={item.resolved_contact_name || "Unknown"} style={{ fontSize: "0.85rem", fontWeight: 600 }}>
                    {item.resolved_contact_name || "Unknown"}
                  </ContactTrigger>
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--c-ink-3)" }}>
                  {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      
      {items.length === 0 && (
        <div className="empty" style={{ textAlign: "center", padding: "60px 20px" }}>
          <div className="empty-icon" style={{ display: "flex", justifyContent: "center", color: "var(--c-brand)", marginBottom: 16 }}><Sparkles size={32} /></div>
          <div className="empty-title" style={{ fontWeight: 600, marginBottom: 8 }}>Inbox Zero</div>
          <p className="empty-desc" style={{ color: "var(--c-ink-2)" }}>You're all caught up. The AI will monitor your connected accounts and surface new intelligence here.</p>
        </div>
      )}
    </div>
  );
}
