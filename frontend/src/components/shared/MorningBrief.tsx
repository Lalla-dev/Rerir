import React from "react";
import { Typography } from "../primitives";

export function MorningBrief({ name, count }: { name?: string; count: number }) {
  if (count === 0) return null;

  return (
    <div style={{ marginBottom: "var(--sp-8)" }}>
      <Typography variant="h2" style={{ marginBottom: "var(--sp-3)" }}>
        Good morning{name ? `, ${name}` : ""}.
      </Typography>
      <Typography variant="body" style={{ color: "var(--c-ink-2)", maxWidth: 600, fontSize: "1.05rem" }}>
        While you were away, Rerir reviewed 18 emails, 2 meetings, and 41 Slack messages. 
        It found <strong>{count} conversations</strong> that need your attention.
      </Typography>
    </div>
  );
}
