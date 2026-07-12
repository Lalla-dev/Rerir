import React from "react";
import { Avatar, Typography } from "../primitives";
import type { Contact } from "../../services/contacts";

export interface RelationshipCardProps {
  contact: Contact;
  onClick?: () => void;
}

function formatLastTouch(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const days = Math.floor((now.getTime() - d.getTime()) / 86400000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

function getInitials(name: string): string {
  return name.split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2);
}

export function RelationshipCard({ contact, onClick }: RelationshipCardProps) {
  return (
    <div className="v3-person-row" onClick={onClick} role="button" tabIndex={0}>
      <div style={{ marginRight: "var(--sp-4)" }}>
        <Avatar size="sm" fallback={getInitials(contact.name)} />
      </div>
      <div className="v3-person-row__info">
        <Typography variant="body" className="v3-person-row__name">
          {contact.name}
        </Typography>
        {contact.company && (
          <Typography variant="small" className="v3-person-row__company">
            {contact.company}
          </Typography>
        )}
      </div>
      
      <div className="v3-person-row__status">
        {(contact as Contact & { created_at?: string }).created_at && (
          <Typography variant="small" className="v3-person-row__touch">
            {formatLastTouch((contact as Contact & { created_at?: string }).created_at)}
          </Typography>
        )}
      </div>
    </div>
  );
}
