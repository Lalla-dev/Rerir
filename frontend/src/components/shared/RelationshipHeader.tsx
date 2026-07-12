import React from "react";
import { Link } from "react-router-dom";
import { Avatar, Typography, Button, Badge } from "../primitives";
import { Mail, Target, Shield } from "lucide-react";
import type { Contact } from "../../services/contacts";
import type { WorkspaceData } from "../../types";
import { invalidateDrawerCache } from "../../components/ContextDrawer";

export interface RelationshipHeaderProps {
  contactName: string;
  contactMeta?: Contact;
  workspace?: WorkspaceData;
  healthStatus: { label: string; variant: string };
  onDraftEmail: () => void;
}

export function RelationshipHeader({
  contactName,
  contactMeta,
  workspace,
  healthStatus,
  onDraftEmail
}: RelationshipHeaderProps) {
  const topDeal = (workspace?.deals || []).sort((a, b) => b.value - a.value)[0];

  return (
    <div style={{ display: "flex", gap: "var(--sp-6)", alignItems: "flex-start", marginBottom: "var(--sp-8)" }}>
      <Avatar size="lg" fallback={contactName.charAt(0)} />
      
      <div style={{ flex: 1 }}>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--sp-4)", marginBottom: "var(--sp-2)" }}>
          <Typography variant="h1" style={{ margin: 0, fontSize: "1.75rem", letterSpacing: "-0.02em" }}>
            {contactName}
          </Typography>
          <Badge variant={healthStatus.variant as any}>
            <Shield size={12} style={{ marginRight: 4 }} /> {healthStatus.label}
          </Badge>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--sp-3)", color: "var(--c-ink-2)", fontSize: "0.95rem", marginBottom: "var(--sp-5)" }}>
          {contactMeta?.job_title && <span>{contactMeta.job_title}</span>}
          {contactMeta?.company && (
            <>
              {contactMeta.job_title && <span>·</span>}
              <span>{contactMeta.company}</span>
            </>
          )}
          {contactMeta?.email && (
            <>
              <span>·</span>
              <a href={`mailto:${contactMeta.email}`} style={{ color: "var(--c-ink-2)", display: "flex", alignItems: "center", gap: 4, textDecoration: "none" }}>
                <Mail size={12} /> {contactMeta.email}
              </a>
            </>
          )}
          {topDeal && (
            <>
              <span>·</span>
              <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <Target size={12} /> ${Number(topDeal.value).toLocaleString()}
              </span>
            </>
          )}
        </div>

        <div style={{ display: "flex", gap: "var(--sp-3)", alignItems: "center" }}>
          <Button variant="primary" onClick={onDraftEmail}>
            Draft Email
          </Button>
          <Link
            to="/capture"
            state={{ tab: "memory", contact: contactName }}
            onClick={() => invalidateDrawerCache(contactName)}
            className="btn btn-secondary"
          >
            + Note
          </Link>
          <Link
            to="/capture"
            state={{ tab: "followup", contact: contactName }}
            onClick={() => invalidateDrawerCache(contactName)}
            className="btn btn-secondary"
          >
            + Task
          </Link>
        </div>
      </div>
    </div>
  );
}
