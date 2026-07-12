import React, { useState } from "react";
import { CheckCircle2 } from "lucide-react";

const S = {
  label: {
    fontSize: "0.68rem",
    fontWeight: 700,
    textTransform: "uppercase" as const,
    letterSpacing: "0.07em",
    color: "var(--c-ink-3)",
  } as React.CSSProperties,
};

export function Skel({ w = "100%", h = 12 }: { w?: string | number; h?: number }) {
  return <div className="skel" style={{ width: w, height: h }} />;
}

export function Label({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{ ...S.label, marginBottom: 10, ...style }}>
      {children}
    </div>
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement("textarea");
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <button
      onClick={handleCopy}
      className={`btn btn-secondary btn-xs${copied ? " btn-copied" : ""}`}
      style={copied ? { background: "var(--c-green-bg)", color: "var(--c-green)", borderColor: "#86EFAC" } : {}}
    >
      <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
        {copied ? <CheckCircle2 size={12} /> : null} {copied ? "Copied" : label}
      </span>
    </button>
  );
}
