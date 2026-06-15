import React, { useState } from "react";
import type { Followup, Deal } from "../types";
import {
  buildTimeline, groupByMonth, daysBetween, DEFAULT_GAP_DAYS
} from "../lib/timeline-builder";
import type { RawEvent } from "../lib/timeline-builder";
import { 
  LastContactBanner, LiveStrip, GapIndicator, InlineAddNote, EventRow, GroupHeader 
} from "./timeline/TimelineComponents";

interface UnifiedTimelineProps {
  events:         RawEvent[];
  followups:      Followup[];
  deals:          Deal[];
  compact?:       boolean;
  limit?:         number;
  showLiveStrip?: boolean;
  showDeals?:     boolean;
  gapDays?:       number;
  contactName?:   string;
  onRefresh?:     () => void;
}

export default function UnifiedTimeline({
  events,
  followups,
  deals,
  compact       = false,
  limit,
  showLiveStrip = true,
  showDeals     = false,
  gapDays       = DEFAULT_GAP_DAYS,
  contactName,
  onRefresh,
}: UnifiedTimelineProps) {

  const allItems = buildTimeline(events, followups, showDeals, deals);
  const maxItems = limit ?? (compact ? 8 : 9999);
  const visible  = allItems.slice(0, maxItems);
  const remaining = allItems.length - visible.length;
  const groups   = groupByMonth(visible);
  const hasHistory = visible.length > 0;

  const [addingNoteAfterId, setAddingNoteAfterId] = useState<string | null>(null);

  return (
    <div>
      <style>{`
        .row-actions { opacity: 0; transition: opacity 0.1s; }
        .timeline-event-row:hover .row-actions { opacity: 1; }
      `}</style>
      
      {showLiveStrip && (
        <LiveStrip followups={followups} deals={deals} compact={compact} />
      )}

      {events.length > 0 && (
        <LastContactBanner events={events} compact={compact} />
      )}

      {contactName && onRefresh && !compact && (
        <div style={{ marginBottom: 16 }}>
          {addingNoteAfterId === "top" ? (
             <InlineAddNote 
               contactName={contactName} 
               onRefresh={onRefresh} 
               onCancel={() => setAddingNoteAfterId(null)} 
             />
          ) : (
             <div 
               style={{ 
                 padding: "10px 12px", border: "1px dashed var(--c-border-md)", 
                 borderRadius: "var(--r-md)", color: "var(--c-ink-3)", 
                 fontSize: "0.8rem", cursor: "pointer", textAlign: "center"
               }}
               onClick={() => setAddingNoteAfterId("top")}
             >
               + Quick Add Note
             </div>
          )}
        </div>
      )}

      {!hasHistory && (
        <div className="empty" style={{ padding: compact ? "14px 0" : "24px 20px" }}>
          <p className="empty-desc" style={{ fontSize: compact ? "0.74rem" : "0.81rem" }}>
            No recorded activity yet.
          </p>
        </div>
      )}

      {hasHistory && (
        <div>
          {groups.map((group, gi) => {
            const isLastGroup = gi === groups.length - 1;
            return (
              <div key={group.heading}>
                {(!compact || groups.length > 1) && (
                  <GroupHeader heading={group.heading} />
                )}

                {group.items.map((item, ii) => {
                  const isLastItem = isLastGroup && ii === group.items.length - 1 && remaining === 0;

                  const flatIndex = groups
                    .slice(0, gi)
                    .reduce((s, g) => s + g.items.length, 0) + ii;
                  const nextItem  = visible[flatIndex + 1] ?? null;
                  const isSignificantKind = item.kind === "meeting" || item.kind === "memory";
                  const nextIsSignificantKind = nextItem?.kind === "meeting" || nextItem?.kind === "memory";
                  const showGap   = !compact
                    && isSignificantKind
                    && nextIsSignificantKind
                    && nextItem?.date
                    && item.date
                    && daysBetween(item.date, nextItem.date) >= gapDays;
                  const gapSize   = showGap
                    ? daysBetween(item.date!, nextItem!.date!)
                    : 0;

                  return (
                    <React.Fragment key={`${item.kind}-${item.date ?? ""}-${ii}`}>
                      <EventRow 
                        item={item} 
                        isLast={isLastItem && addingNoteAfterId !== item.id} 
                        compact={compact}
                        contactName={contactName}
                        onRefresh={onRefresh}
                        onShowAddNote={() => setAddingNoteAfterId(item.id ?? null)}
                      />
                      {addingNoteAfterId === item.id && (
                        <div style={{ marginLeft: compact ? 26 : 38, marginBottom: 16 }}>
                          <InlineAddNote 
                            contactName={contactName!} 
                            onRefresh={onRefresh!} 
                            onCancel={() => setAddingNoteAfterId(null)} 
                          />
                        </div>
                      )}
                      {showGap && gapSize > 0 && <GapIndicator days={gapSize} />}
                    </React.Fragment>
                  );
                })}
              </div>
            );
          })}

          {remaining > 0 && (
            <div style={{
              paddingTop: compact ? 10 : 12,
              borderTop: "1px solid var(--c-border)",
              marginTop: compact ? 8 : 10,
              fontSize: "0.69rem", color: "var(--c-ink-3)",
            }}>
              +{remaining} earlier event{remaining !== 1 ? "s" : ""}
              {compact && " — open full workspace to see all"}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
