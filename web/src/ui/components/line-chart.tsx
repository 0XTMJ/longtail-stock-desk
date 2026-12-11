"use client";

import * as React from "react";
import {
  CartesianGrid,
  Label,
  Legend,
  Line,
  LineChart as RLineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "../lib/cn";
import { ChartWatermark } from "./chart-watermark";
import {
  CHART_AXIS_LABEL_STYLE,
  CHART_AXIS_OPACITY,
  CHART_GRID_OPACITY,
  CHART_TICK_STYLE,
} from "../lib/chart-format";

export interface ChartSeries {
  /** Key in each data row. */
  key: string;
  /** Legend/tooltip label (defaults to key). */
  label?: string;
  /** Explicit line colour; falls back to the brand palette. */
  color?: string;
  /**
   * Stroke width in px (default 1.5). Raise it on the series that carries the
   * point and lower it on supporting ones, so a busy chart still has a subject.
   */
  strokeWidth?: number;
  /** Stroke opacity (default 1). Fade context series behind the headline. */
  opacity?: number;
}

/** Horizontal marker line (e.g. zero baseline, ±z-score bands). */
export interface ReferenceLineSpec {
  value: number;
  /** Stroke colour; defaults to a faint neutral. */
  color?: string;
  label?: string;
}

/** Convenience single-series point shape. (type alias → implicit index
 *  signature, so LinePoint[] is assignable to the chart's data prop.) */
export type LinePoint = {
  x: string | number;
  y: number;
};

// Axis format hints live in lib/chart-format (shared by every recharts
// wrapper); re-exported here so existing `from "./line-chart"` imports keep
// working. Hints are strings, NOT formatter functions — this is a Client
// Component, and functions can't cross the server→client (RSC) boundary.
import {
  CHART_PALETTE as PALETTE,
  Y_FORMATTERS,
  formatX,
  type XFormat,
  type YFormat,
} from "../lib/chart-format";

export type { XFormat, YFormat };

/**
 * Shared themed line chart — the plan's single chart wrapper. Axes/grid follow
 * the container text colour (`currentColor`) so they stay theme-aware; series
 * lines use the brand palette. A faint `basispoint.xyz` watermark is drawn over
 * every chart by default.
 */
export function LineChart({
  data,
  xKey = "x",
  series,
  height = 240,
  yFormat = "num",
  xFormat = "raw",
  xLabel,
  yLabel,
  showLegend,
  referenceLines,
  watermark = "basispoint.xyz",
  className,
}: {
  data: Array<Record<string, number | string | null>>;
  xKey?: string;
  series: ChartSeries[];
  height?: number;
  yFormat?: YFormat;
  xFormat?: XFormat;
  /** Axis titles. Include units here, e.g. "Equity (USD)", "Date". */
  xLabel?: string;
  yLabel?: string;
  /** Force the legend on/off. Defaults to on when there is >1 series. */
  showLegend?: boolean;
  /** Horizontal marker lines (zero baseline, ±z bands, thresholds). */
  referenceLines?: ReferenceLineSpec[];
  /** Faint brand watermark drawn over every chart. Pass "" to disable. */
  watermark?: string;
  className?: string;
}) {
  if (data.length < 2 || series.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-muted-foreground"
        style={{ height }}
      >
        Not enough data to chart
      </div>
    );
  }

  const yFmt = Y_FORMATTERS[yFormat];
  // Axis/grid ink is shared app-wide — see lib/chart-format.
  const tickStyle = CHART_TICK_STYLE;
  const axisLabelStyle = CHART_AXIS_LABEL_STYLE;
  const legendVisible = showLegend ?? series.length > 1;
  // A many-series legend wraps to several rows and, inside a fixed-height
  // ResponsiveContainer, steals that space from the plot — squashing it to a
  // sliver. Reserve extra height (~3 legend entries per row) so the plot keeps
  // its intended `height` and the legend lives below it.
  const legendHeight = legendVisible
    ? Math.min(Math.ceil(series.length / 3) * 20, 200)
    : 0;
  const totalHeight = height + legendHeight;
  // The legend renders along the bottom; an x-axis title there would collide
  // with it (and the date/tenor ticks already convey the x meaning). Only show
  // the x-axis title when there is no legend competing for that space.
  const showXLabel = Boolean(xLabel) && !legendVisible;

  return (
    <div
      className={cn("relative text-muted-foreground", className)}
      style={{ width: "100%", height: totalHeight }}
    >
      <ChartWatermark text={watermark} />
      <ResponsiveContainer width="100%" height="100%">
        <RLineChart
          data={data}
          margin={{
            top: 8,
            right: 16,
            bottom: showXLabel ? 28 : 8,
            left: yLabel ? 16 : 4,
          }}
        >
          <CartesianGrid
            stroke="currentColor"
            strokeOpacity={CHART_GRID_OPACITY}
            vertical={false}
          />
          <XAxis
            dataKey={xKey}
            tick={tickStyle}
            tickFormatter={(v) => formatX(v as string | number, xFormat)}
            stroke="currentColor"
            strokeOpacity={CHART_AXIS_OPACITY}
            minTickGap={32}
            tickMargin={8}
          >
            {showXLabel ? (
              <Label
                value={xLabel}
                position="insideBottom"
                offset={-16}
                style={axisLabelStyle}
              />
            ) : null}
          </XAxis>
          <YAxis
            tick={tickStyle}
            tickFormatter={(v) => yFmt(v as number)}
            stroke="currentColor"
            strokeOpacity={CHART_AXIS_OPACITY}
            // The rotated axis title is drawn *inside* the axis box, so it
            // overlaps right-aligned ticks unless the box is widened for it —
            // some series run to four digits ("-3000.00%").
            width={yLabel ? 88 : 64}
            tickMargin={6}
            domain={["auto", "auto"]}
          >
            {yLabel ? (
              <Label
                value={yLabel}
                angle={-90}
                position="insideLeft"
                style={{ ...axisLabelStyle, textAnchor: "middle" }}
              />
            ) : null}
          </YAxis>
          <Tooltip content={<LineTooltip yFmt={yFmt} />} />
          {legendVisible ? (
            <Legend
              wrapperStyle={{
                fontSize: 11,
                maxHeight: 200,
                overflowY: "auto",
                paddingTop: 4,
              }}
            />
          ) : null}
          {referenceLines?.map((r, i) => (
            <ReferenceLine
              key={`ref-${i}`}
              y={r.value}
              // Default marker lines follow the theme ink like the axes do; a
              // fixed mid-grey read as mud on paper and as noise in the dark.
              stroke={r.color ?? "currentColor"}
              strokeOpacity={r.color ? 1 : 0.45}
              strokeDasharray="3 3"
              strokeWidth={1}
              ifOverflow="extendDomain"
            />
          ))}
          {series.map((s, i) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label ?? s.key}
              stroke={s.color ?? PALETTE[i % PALETTE.length]}
              strokeWidth={s.strokeWidth ?? 1.5}
              strokeOpacity={s.opacity ?? 1}
              dot={false}
              isAnimationActive={false}
              connectNulls
            />
          ))}
        </RLineChart>
      </ResponsiveContainer>
    </div>
  );
}

interface LineTooltipProps {
  /** Injected by recharts when it clones the element. */
  active?: boolean;
  label?: string | number;
  payload?: Array<{
    dataKey?: string | number;
    name?: string;
    value?: number | string | null;
    color?: string;
  }>;
  /** The chart's y formatter, so tooltip values read like the axis ticks. */
  yFmt: (v: number) => string;
}

/**
 * Tooltip rows carry a dot in their line's colour — with a dozen sectors or
 * venues stacked on one chart, the name alone doesn't tell you which line you
 * are reading, and the dots match the legend chips underneath the plot.
 *
 * recharts' own rows can't carry the colour: the item style is pinned to
 * `--foreground` app-wide so rows whose colour lives on a Cell (Bar/Pie) stay
 * legible on the dark popover, which flattens every row to the same ink.
 */
function LineTooltip({ active, label, payload, yFmt }: LineTooltipProps) {
  if (!active || !payload?.length) return null;
  // `connectNulls` still hands us gap points; a null through the formatter
  // would render as NaN.
  const rows = payload.filter((p) => typeof p.value === "number");
  if (rows.length === 0) return null;

  return (
    <div className="rounded-md border border-border bg-popover px-2.5 py-2 text-[11px] shadow-lg">
      {label == null ? null : (
        <div className="mb-1 text-muted-foreground">{String(label)}</div>
      )}
      {rows.map((p, i) => (
        <div key={p.dataKey ?? i} className="flex items-center gap-1.5">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ background: p.color }}
          />
          <span className="text-muted-foreground">{p.name}</span>
          <span className="ml-auto pl-3 font-mono tabular-nums text-foreground">
            {yFmt(p.value as number)}
          </span>
        </div>
      ))}
    </div>
  );
}
