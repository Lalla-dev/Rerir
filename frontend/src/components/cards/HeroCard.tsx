import React from "react";
import { Surface, Typography, Avatar, Chip, Button } from "../primitives";
import { Mail, Calendar, MessageSquare, Phone, FileText } from "lucide-react";
import type { PriorityItem } from "../../services/priorityBoard";

import { InlineReview } from "../shared/InlineReview";

function getSourceIcon(source: string) {
  if (source.includes("Gmail")) return <Mail size={12} />;
  if (source.includes("Calendar") || source.includes("Meet")) return <Calendar size={12} />;
  if (source.includes("Slack")) return <MessageSquare size={12} />;
  if (source.includes("Phone")) return <Phone size={12} />;
  return <FileText size={12} />;
}

export interface HeroCardProps {
  item: PriorityItem;
  focused?: boolean;
  onClick?: () => void;
  onAcceptReview?: () => void;
  onEditReview?: () => void;
}

export function HeroCard({ item, focused, onClick, onAcceptReview, onEditReview }: HeroCardProps) {
  return (
    <Surface 
      variant="hero" 
      padding="xl" 
      interactive 
      onClick={onClick}
      className={focused ? "v3-card--focused" : ""}
    >
      <Typography variant="small" style={{ fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "var(--sp-4)" }}>
        The most important one:
      </Typography>

      {/* Header: Avatar + Meta + Source Chip */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "var(--sp-5)" }}>
        <div style={{ display: "flex", gap: "var(--sp-3)", alignItems: "center" }}>
          <Avatar size="md" />
          <div>
            <Typography variant="body" style={{ fontWeight: 600, display: "flex", alignItems: "center", gap: "var(--sp-2)" }}>
              {item.contactName}
              {item.isNew && (
                <span style={{ fontSize: "0.65rem", padding: "2px 6px", background: "var(--c-brand, #18181B)", color: "white", borderRadius: "var(--r-sm)", fontWeight: 700, letterSpacing: "0.05em" }}>NEW</span>
              )}
            </Typography>
            <Typography variant="small">
              {item.role} · {item.companyName}
            </Typography>
          </div>
        </div>

        {/* Source Chip */}
        <Chip icon={getSourceIcon(item.source)}>
          {item.source}
        </Chip>
      </div>

      {/* Content */}
      <div style={{ marginBottom: "var(--sp-6)", maxWidth: 650, fontSize: "1.05rem" }}>
        <p style={{ marginBottom: "var(--sp-3)", lineHeight: 1.5, color: "var(--c-ink)" }}>{item.whatHappened}</p>
        <p style={{ marginBottom: "var(--sp-3)", lineHeight: 1.5, color: "var(--c-ink)" }}>{item.whyItMatters}</p>
        <p style={{ lineHeight: 1.5, color: "var(--c-ink)" }}><strong>Recommended next step:</strong> {item.nextAction}</p>
      </div>

      {item.pendingReview && (
        <div style={{ marginBottom: "var(--sp-6)" }}>
          <InlineReview
            review={item.pendingReview}
            onAccept={onAcceptReview!}
            onEdit={onEditReview!}
          />
        </div>
      )}

      {/* CTAs */}
      <div style={{ display: "flex", gap: "var(--sp-3)", alignItems: "center", marginBottom: "var(--sp-4)" }}>
        <Button variant="primary" onClick={(e) => { e.stopPropagation(); onClick?.(); }}>
          → {item.primaryAction?.label || "Take Action"} (Est: 45 seconds)
        </Button>
      </div>

      {/* Muted Footer */}
      <Typography variant="small" className="v3-text-muted">
        {item.contextFooter}
      </Typography>
    </Surface>
  );
}
