import React, { useState } from "react";
import { ContactTrigger } from "../context/DrawerContext";
import { MessageSquare, Calendar, FileText, Sparkles, Mail, Undo2 } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { listContainer, listItem } from "../lib/motion";

import { TrustLayer } from "./trust/TrustLayer";
import { undoCapture } from "../services/capture";

interface Proposal {
  id: string;
  capture_event_id: string;
  proposal_type: string;
  proposed_data: any;
  confidence: number;
  reasoning: string;
  status: string;
  human_summary?: string;
  confidence_reasons?: string[];
  source_context?: any;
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
  const [localItems, setLocalItems] = useState<FeedItem[]>(items);
  const [animatingOut, setAnimatingOut] = useState<string | null>(null);

  React.useEffect(() => {
    setLocalItems(items);
  }, [items]);

  const handleApprove = (item: FeedItem) => {
    // Rely on AnimatePresence for the exit animation. The global state update
    // will trigger the removal of the item from pendingItems.
    onApprove(item);
  };

  const handleUndo = async (item: FeedItem) => {
    try {
      await undoCapture(item.id);
      setLocalItems(prev => prev.map(i => i.id === item.id ? { ...i, status: 'undone' } : i));
    } catch (e) {
      console.error("Failed to undo capture event", e);
    }
  };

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
    return "Note";
  };

  const pendingItems = localItems.filter(i => i.status === "proposals_ready" || i.status === "pending");
  const processedItems = localItems.filter(i => i.status === "committed" || i.status === "rejected" || i.status === "undone");

  return (
    <div className="inbox-feed">
      {pendingItems.length > 0 && (
        <div style={{ marginBottom: 40 }}>
          <h2 className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-4 pl-1">
            Needs Your Review
          </h2>
          <motion.div 
            className="flex flex-col gap-4"
            variants={listContainer}
            initial="initial"
            animate="animate"
          >
            <AnimatePresence mode="popLayout">
              {pendingItems.map(item => (
                <motion.div 
                  key={item.id} 
                  layout
                  variants={listItem}
                  initial="initial"
                  animate="animate"
                  // When approved, shrink and fly toward the sidebar (left)
                  exit={{ opacity: 0, scale: 0.8, x: -150, transition: { duration: 0.4, ease: "easeIn" } }}
                  className="bg-white border border-gray-100 rounded-xl p-5 shadow-sm"
                  style={{ borderLeft: "3px solid var(--c-brand)" }}
                >
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 text-gray-400">{getIcon(item.source, item.input_type)}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider bg-gray-50 border border-gray-100 text-gray-500 px-2 py-0.5 rounded-full">
                        {getSourceLabel(item.source)}
                      </span>
                      <span className="text-gray-300 text-sm">•</span>
                      <ContactTrigger name={item.resolved_contact_name || "Unknown"} style={{ fontSize: "13px", fontWeight: 600, color: "var(--c-ink)" }}>
                        {item.resolved_contact_name || "Unknown"}
                      </ContactTrigger>
                      <span className="text-[11px] text-gray-400 ml-auto">
                        {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>

                    <div className="text-[14px] text-gray-600 leading-relaxed mb-4 italic border-l-2 border-gray-100 pl-3">
                      "{item.raw_content}"
                    </div>

                    <div className="bg-gray-50/50 rounded-lg p-4 mb-4 border border-gray-100">
                      {item.proposals.length === 0 ? (
                        <div className="text-sm text-gray-400">Reviewing details...</div>
                      ) : (
                        <div className="flex flex-col gap-3">
                          {item.proposals.map(p => (
                            <div key={p.id} className="flex gap-2.5 items-start">
                              <div className="text-purple-400 mt-1"><Sparkles size={12} /></div>
                              <div>
                                <div className="text-[14px] font-medium text-gray-800">
                                  {p.proposal_type === "create_deal" && `Create Deal: ${p.proposed_data?.title || 'Unknown'} ($${p.proposed_data?.value || 0})`}
                                  {p.proposal_type === "update_deal" && `Update Deal to ${p.proposed_data?.stage || 'Unknown'}`}
                                  {p.proposal_type === "create_followup" && `Create Task: ${p.proposed_data?.task || 'Unknown'}`}
                                  {(p.proposal_type === "create_memory" || p.proposal_type === "log_interaction") && `Note: ${p.proposed_data?.category || 'general'}`}
                                  {p.proposal_type === "competitor_mention" && `Competitor Mentioned: ${p.proposed_data?.competitor || 'Unknown'}`}
                                  {p.proposal_type === "buying_signal" && `Buying Signal: ${p.proposed_data?.signal || 'Unknown'}`}
                                </div>
                                <div className="text-[12px] text-gray-500 mt-0.5">
                                  {p.reasoning}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex justify-end gap-2">
                      <button className="px-4 py-1.5 text-[13px] font-medium text-gray-500 hover:text-gray-900 transition-colors" onClick={() => onDiscard(item)}>
                        Dismiss
                      </button>
                      <button className="px-4 py-1.5 text-[13px] font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 shadow-sm transition-all" onClick={() => onEdit(item)}>
                        Details
                      </button>
                      <button className="px-5 py-1.5 text-[13px] font-medium text-white bg-purple-600 rounded-lg hover:bg-purple-700 shadow-sm transition-all" onClick={() => handleApprove(item)}>
                        Looks good
                      </button>
                    </div>
                  </div>
                </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </motion.div>
        </div>
      )}

      {processedItems.length > 0 && (
        <div>
          <h2 className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-4 pl-1">
            Relationship Memory
          </h2>
          <motion.div 
            className="flex flex-col gap-4"
            variants={listContainer}
            initial="initial"
            animate="animate"
          >
            <AnimatePresence mode="popLayout">
              {processedItems.map(item => (
                <motion.div 
                  key={item.id} 
                  layout
                  variants={listItem}
                  initial="initial"
                  animate="animate"
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="bg-white border border-gray-100 rounded-xl shadow-sm p-5"
                >
                
                {item.status === 'undone' ? (
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] text-gray-500 italic">Action safely reversed.</span>
                    <button className="text-[12px] text-purple-600 font-medium hover:text-purple-700" onClick={() => console.log("Restore not implemented")}>Restore</button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between mb-4 pb-3 border-b border-gray-50">
                      <div className="flex items-center gap-2 text-[12px] font-medium text-gray-500">
                        {getIcon(item.source, item.input_type)}
                        <span>{getSourceLabel(item.source)}</span>
                        <span className="text-gray-300 mx-1">/</span>
                        <ContactTrigger name={item.resolved_contact_name || "Unknown"} style={{ color: "var(--c-ink)" }}>
                          {item.resolved_contact_name || "Unknown"}
                        </ContactTrigger>
                      </div>
                      
                      {item.status === 'committed' && (
                        <button 
                          onClick={() => handleUndo(item)}
                          className="flex items-center gap-1.5 text-[11px] font-medium text-gray-400 hover:text-gray-700 transition-colors bg-gray-50 px-2 py-1 rounded"
                        >
                          <Undo2 size={12} />
                          Undo
                        </button>
                      )}
                    </div>

                    {item.proposals.filter(p => p.status === 'accepted' || p.status === 'edited').length > 0 ? (
                      <div className="space-y-4">
                        {item.proposals.filter(p => p.status === 'accepted' || p.status === 'edited').map(p => (
                          <TrustLayer 
                            key={p.id}
                            confidence={p.confidence}
                            human_summary={p.human_summary}
                            confidence_reasons={p.confidence_reasons || [p.reasoning]}
                            source_context={p.source_context}
                            undoable={false} // Handled at the card level now
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="text-[13px] text-gray-500 italic">Dismissed without taking action.</div>
                    )}
                  </>
                )}
                </motion.div>
              ))}
            </AnimatePresence>
          </motion.div>
        </div>
      )}
      
      <AnimatePresence>
        {items.length === 0 && (
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="text-center py-20 px-4"
          >
            <div className="flex justify-center text-purple-300 mb-4"><Sparkles size={32} /></div>
            <div className="font-semibold text-gray-900 mb-2">You're all caught up</div>
            <p className="text-[13px] text-gray-500 max-w-xs mx-auto leading-relaxed">
              I'm monitoring your connected accounts and will surface new intelligence here.
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
