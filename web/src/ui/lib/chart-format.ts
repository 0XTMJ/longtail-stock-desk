/**
 * Shared chart formatting — axis/tooltip format hints and the brand palette,
 * used by every recharts wrapper (line/bar/scatter). Hints are strings, NOT
 * formatter functions: the charts are Client Components and functions can't
 * cross the server→client boundary (RSC serialization).
 */

export type YFormat = "num" | "compact" | "usd" | "pct" | "pct1" | "pct0";
/** `hour` = HH:MM (UTC), for intraday windows where a date tick repeats. */
export type XFormat = "raw" | "date" | "dte" | "hour";

/**
 * Series palette as CSS variables (`--chart-1` … `--chart-8` in
 * src/theme/globals.css), so every chart follows the light/dark theme and no
 * hex lives in a component. Venue series should prefer the venue's own colour
 * (`VenueInfo.color`) and fall back to this palette.
 */
export const CHART_PALETTE = [
  "hsl(var(--chart-1))", // cyan — BasisPoint action colour
  "hsl(var(--chart-2))", // Solana purple
  "hsl(var(--chart-3))", // Solana green
  "hsl(var(--chart-4))", // amber
  "hsl(var(--chart-5))", // sky
  "hsl(var(--chart-6))", // rose
  "hsl(var(--chart-7))", // teal
  "hsl(var(--chart-8))", // neutral
];

/** Palette colour for the i-th series (wraps). */
export function seriesColor(i: number): string {
  return CHART_PALETTE[((i % CHART_PALETTE.length) + CHART_PALETTE.length) % CHART_PALETTE.length]!;
}

/** Zero / reference line ink, theme-aware. */
export const CHART_ZERO_STROKE = "hsl(var(--chart-neutral) / 0.5)";

export function compactUsd(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `$${(value / 1e3).toFixed(1)}K`;
  return `$${value.toFixed(2)}`;
}

/** Compact magnitude with no currency prefix — contracts, counts, notionals. */
export function compactNum(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

export const Y_FORMATTERS: Record<YFormat, (v: number) => string> = {
  num: (v) => (Math.abs(v) < 1 ? v.toFixed(3) : v.toFixed(2)),
  compact: compactNum,
  usd: compactUsd,
  pct: (v) => `${v.toFixed(2)}%`,
  pct1: (v) => `${v.toFixed(1)}%`,
  pct0: (v) => `${v.toFixed(0)}%`,
};

export function formatX(value: string | number, fmt: XFormat): string {
  if (fmt === "dte") return `${value}d`;
  if ((fmt === "date" || fmt === "hour") && typeof value === "string") {
    const d = new Date(value);
    // Fixed locale + UTC so the tick label matches between SSR and the client
    // (runtime-default locale/timezone differ server↔browser → hydration mismatch).
    if (Number.isNaN(d.getTime())) return String(value);
    return fmt === "hour"
      ? d.toISOString().slice(11, 16)
      : d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  }
  return String(value);
}

/**
 * Chart furniture ink — axis lines, gridlines and tick labels.
 *
 * All of it is drawn from the chart container's `currentColor`, which every
 * wrapper sets to `text-muted-foreground`, so a single set of opacities reads
 * correctly in both themes: the token is light on the dark background and dark
 * on paper.
 *
 * Raise/lower the whole app's axis contrast HERE rather than per chart.
 */
/** Axis (domain) lines. */
export const CHART_AXIS_OPACITY = 0.72;
/** Horizontal gridlines behind the plot — present, but never competing. */
export const CHART_GRID_OPACITY = 0.3;

/** Shared axis-tick / axis-label / tooltip styling for the recharts wrappers. */
export const CHART_TICK_STYLE = {
  fill: "currentColor",
  fontSize: 10,
  opacity: 1,
  fontFamily: "var(--font-mono)",
} as const;

/** Axis titles ("Equity (USD)", "Strike") — a touch larger than the ticks. */
export const CHART_AXIS_LABEL_STYLE = {
  fill: "currentColor",
  fontSize: 11,
  opacity: 1,
} as const;

export const CHART_TOOLTIP_STYLE = {
  background: "hsl(var(--popover))",
  border: "1px solid hsl(var(--border))",
  borderRadius: 6,
  fontSize: 11,
  color: "hsl(var(--foreground))",
} as const;

/** Tooltip *item* rows need their colour forced: recharts falls back to black
 *  when the series has no own colour (Bar/Pie fills live on Cells), which is
 *  unreadable on the dark popover. */
export const CHART_TOOLTIP_ITEM_STYLE = {
  color: "hsl(var(--foreground))",
} as const;
