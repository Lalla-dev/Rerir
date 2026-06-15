// Shared date utilities for the frontend

/**
 * Format an ISO string to a short local date (e.g., "Jun 12, 2023").
 */
export function fmtShortDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/**
 * Return a human‑readable "last activity" string like "today", "yesterday",
 * "3 days ago" etc. Optionally pass a cached `now` timestamp (ms) for testing.
 */
export function formatLastActivity(iso: string, now?: number): string {
  const reference = now ?? Date.now();
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const diffDays = Math.floor((reference - d.getTime()) / 86400000);
  if (diffDays === 0) return "today";
  if (diffDays === 1) return "yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;
  return fmtShortDate(iso);
}
