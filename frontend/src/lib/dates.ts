/**
 * dates.ts — Shared date formatting utilities
 *
 * All functions use `undefined` as the locale argument so the browser
 * automatically picks the user's system locale (e.g. en-IN → 12/04/2026,
 * en-GB → 12/04/2026, en-US → 04/12/2026).
 *
 * Pattern used throughout the app:
 *   relative first  → "3d ago"
 *   exact second    → "3d ago · 12 Apr 2026"
 *
 * The `title` attribute on the relative span carries the exact date so
 * keyboard/screen-reader users can access the full date on hover/focus.
 */

// ─── Core helpers ─────────────────────────────────────────────────────────────

/**
 * Parse any ISO string or Date-compatible string to a Date.
 * Returns null for null / invalid input — callers decide the fallback.
 */
export function parseDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Milliseconds since epoch for sorting. Returns 0 for null/invalid.
 */
export function toMs(iso: string | null | undefined): number {
  const d = parseDate(iso);
  return d ? d.getTime() : 0;
}

/**
 * Days elapsed since the given ISO date (floor, calendar days).
 * Positive = in the past. Negative = in the future.
 */
export function daysSince(iso: string | null | undefined): number {
  const d = parseDate(iso);
  if (!d) return 0;
  return Math.floor((Date.now() - d.getTime()) / 86400000);
}

/**
 * Days from today until the given date (calendar days).
 * Positive = future. Negative = past (overdue).
 */
export function daysUntil(iso: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = parseDate(iso);
  if (!d) return 0;
  return Math.ceil((d.getTime() - today.getTime()) / 86400000);
}

// ─── Absolute formatting (locale-aware) ──────────────────────────────────────

/**
 * Short absolute date using user's locale.
 * e.g. en-US: "Apr 12, 2026" | en-IN: "12 Apr 2026" | en-GB: "12 Apr 2026"
 */
export function fmtShortDate(iso: string | null | undefined): string {
  const d = parseDate(iso);
  if (!d) return "";
  return new Intl.DateTimeFormat(undefined, {
    day:   "numeric",
    month: "short",
    year:  "numeric",
  }).format(d);
}

/**
 * Month + year only — for timeline group headers.
 * e.g. "April 2026" in all locales (month name is translated by Intl).
 */
export function fmtMonthYear(iso: string | null | undefined): string {
  const d = parseDate(iso);
  if (!d) return "Unknown date";
  const now = new Date();
  if (d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()) {
    return "This month";
  }
  return new Intl.DateTimeFormat(undefined, {
    month: "long",
    year:  "numeric",
  }).format(d);
}

/**
 * Full date + time for timestamp tooltips.
 * e.g. "12 Apr 2026, 14:30" | "Apr 12, 2026, 2:30 PM"
 */
export function fmtDateTime(iso: string | null | undefined): string {
  const d = parseDate(iso);
  if (!d) return "";
  return new Intl.DateTimeFormat(undefined, {
    day:    "numeric",
    month:  "short",
    year:   "numeric",
    hour:   "2-digit",
    minute: "2-digit",
  }).format(d);
}

/**
 * Long weekday + full date — for dashboard greeting.
 * e.g. "Friday, April 12, 2026" | "Friday, 12 April 2026"
 */
export function fmtLongDate(d: Date = new Date()): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month:   "long",
    day:     "numeric",
    year:    "numeric",
  }).format(d);
}

// ─── Relative formatting ──────────────────────────────────────────────────────

/**
 * Relative label only: "Today", "Yesterday", "3d ago", "2w ago",
 * then falls back to short absolute date for older events.
 * Compact version omits "Today" / "Yesterday" — just "0d" / "1d".
 */
export function relativeDate(iso: string | null | undefined, compact = false): string {
  const d = parseDate(iso);
  if (!d) return "";
  const diffDays = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (diffDays === 0)  return compact ? "Today"     : "Today";
  if (diffDays === 1)  return compact ? "Yesterday" : "Yesterday";
  if (diffDays < 7)   return `${diffDays}d ago`;
  if (diffDays < 30)  return `${Math.floor(diffDays / 7)}w ago`;
  // Older than a month: fall back to short absolute date
  return fmtShortDate(iso);
}

/**
 * Combined relative + absolute: "3d ago · 12 Apr 2026"
 * Used wherever we want both "how long ago" and "exactly when".
 * Pass separator to customise (default " · ").
 */
export function relativeWithAbsolute(
  iso: string | null | undefined,
  separator = " · "
): string {
  const rel = relativeDate(iso);
  const abs = fmtShortDate(iso);
  if (!rel) return abs;
  if (!abs) return rel;
  // For very recent events (Today / Yesterday) only show relative
  const d = parseDate(iso);
  if (!d) return rel;
  const diff = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (diff < 2) return rel;
  return `${rel}${separator}${abs}`;
}

/**
 * Prose elapsed time for workspace/drawer headers.
 * e.g. "today", "yesterday", "3 days ago", "2 weeks ago", "12 Apr 2026"
 */
export function relativeProse(iso: string | null | undefined): string {
  const d = parseDate(iso);
  if (!d) return "";
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days === 0)  return "today";
  if (days === 1)  return "yesterday";
  if (days < 7)   return `${days} days ago`;
  if (days < 30)  return `${Math.floor(days / 7)} weeks ago`;
  return fmtShortDate(iso);
}

/**
 * Days-until label for follow-up due dates.
 * e.g. "Due today", "Due in 3d", "3d overdue"
 */
export function dueDateLabel(iso: string): string {
  const days = daysUntil(iso);
  if (days < 0)  return `${Math.abs(days)}d overdue`;
  if (days === 0) return "Due today";
  return `Due in ${days}d`;
}
