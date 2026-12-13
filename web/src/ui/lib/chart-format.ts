/**
 * Shared chart formatting — axis/tooltip format hints and the brand palette,
 * used by every recharts wrapper (line/bar/scatter). Hints are strings, NOT
 * formatter functions: the charts are Client Components and functions can't
 * cross the server→client boundary (RSC serialization).
 */

export type YFormat = "num" | "compact" | "usd" | "pct" | "pct1" | "pct0" | "bps" | "int";
/** `hour` = HH:MM (UTC), for intraday windows where a date tick repeats. */
export type XFormat = "raw" | "date" | "dte" | "hour";

/**
 * Series palette as CSS variables (`--chart-1` … `--chart-8` in
 * src/theme/globals.css), so every chart follows the light/dark theme and no
 * hex lives in a component. Venue series should prefer the venue's own colour
 * (`VenueInfo.color`) and fall back to this palette.
 */
export const CHART_PALETTE = [
  "hsl(var(--chart-1))", // ink blue (the subject)
  "hsl(var(--chart-2))", // ink-2
  "hsl(var(--chart-3))", // ink-3
  "hsl(var(--chart-4))",
  "hsl(var(--chart-5))",
  "hsl(var(--chart-6))",
  "hsl(var(--chart-7))",
  "hsl(var(--chart-8))",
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
  const sign = value < 0 ? "−" : "";
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}k`;
  return `${sign}$${abs.toFixed(0)}`;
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
  num: (v) => (Number.isInteger(v) ? v.toLocaleString("en-US") : Math.abs(v) < 1 ? v.toFixed(2) : v.toLocaleString("en-US", { maximumFractionDigits: 2 })),
  compact: compactNum,
  usd: compactUsd,
  pct: (v) => `${v.toFixed(2)}%`,
  pct1: (v) => `${v.toFixed(1)}%`,
  pct0: (v) => `${v.toFixed(0)}%`,
  bps: (v) => `${v.toFixed(Math.abs(v) < 10 ? 1 : 0)} bps`,
  int: (v) => v.toFixed(0),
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
 * The one chart theme (plans/design-direction.md): page fonts, `rule` gridlines at 1px, no chart border,
 * direct labels instead of legends, numbers in Plex Mono. Venue colours come from src/lib/venues.ts.
 */
export const CHART_THEME = {
  ink: "#16181D",
  ink2: "#4A4F57",
  ink3: "#8A8F98",
  rule: "#E4E0D8",
  ruleStrong: "#C9C4BA",
  accent: "#1D3FBB",
  positive: "#0F7B4D",
  negative: "#B42318",
  sans: "var(--font-sans), system-ui, sans-serif",
  mono: "var(--font-mono), ui-monospace, monospace",
} as const;

/** Kept for the vendored wrappers: axis lines are drawn in rule-strong, gridlines in rule. */
export const CHART_AXIS_OPACITY = 1;
export const CHART_GRID_OPACITY = 1;

/**
 * Chart type (plans/type-spec.md, same values as the Atlas): every number in a chart (ticks, value labels,
 * tooltips) is `chart-num` = Plex Mono 11; categories, legends and direct labels are `chart-label` = Plex Sans 12
 * (500 for direct line labels); chart titles are `h3`. HTML parts of a chart use the matching CSS classes.
 */
export const CHART_TYPE = {
  num: { fontFamily: CHART_THEME.mono, fontSize: 11 },
  label: { fontFamily: CHART_THEME.sans, fontSize: 12 },
  numClass: "chart-num",
  labelClass: "chart-label",
  titleClass: "h3",
} as const;

export const CHART_TICK_STYLE = {
  fill: CHART_THEME.ink3,
  ...CHART_TYPE.num,
} as const;

export const CHART_AXIS_LABEL_STYLE = {
  fill: CHART_THEME.ink2,
  ...CHART_TYPE.label,
} as const;

/** Direct label at the end of a line: chart-label at 500. */
export const CHART_DIRECT_LABEL_STYLE = {
  ...CHART_TYPE.label,
  fontWeight: 500,
} as const;

export const CHART_TOOLTIP_STYLE = {
  background: "#FFFFFF",
  border: `1px solid ${CHART_THEME.ruleStrong}`,
  borderRadius: 2,
  ...CHART_TYPE.label,
  color: CHART_THEME.ink,
} as const;

export const CHART_TOOLTIP_ITEM_STYLE = {
  color: CHART_THEME.ink,
} as const;
