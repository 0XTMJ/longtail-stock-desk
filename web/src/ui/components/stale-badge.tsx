import * as React from "react";
import { Badge } from "./badge";

/**
 * Renders a subtle "stale" / "as of" marker so users know when data was last
 * produced. Pair with warm-cache TTLs — cached data shows instantly, this tells
 * them how fresh it is.
 */
export function StaleBadge({
  fetchedAt,
  stale,
}: {
  fetchedAt?: string | null;
  stale?: boolean;
}) {
  if (!fetchedAt && !stale) return null;
  const label = fetchedAt ? `as of ${formatTime(fetchedAt)}` : "stale";
  return <Badge variant={stale ? "negative" : "neutral"}>{label}</Badge>;
}

// Pinned to a fixed locale + UTC so SSR (server timezone) and the client
// (visitor timezone/locale) render byte-identical output — otherwise the
// differing time string is a hydration mismatch that surfaces as a
// "client-side exception" on first paint.
function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    hour12: false,
  })} UTC`;
}
