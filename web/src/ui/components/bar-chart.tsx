"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Bar,
  BarChart as RBarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "../lib/cn";
import { ChartWatermark } from "./chart-watermark";
import {
  CHART_PALETTE,
  CHART_AXIS_OPACITY,
  CHART_GRID_OPACITY,
  CHART_TICK_STYLE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_STYLE,
  CHART_ZERO_STROKE,
  Y_FORMATTERS,
  formatX,
  type XFormat,
  type YFormat,
} from "../lib/chart-format";

export interface BarDatum {
  /** Category label (contract symbol, bucket range, …). */
  label: string;
  value: number;
  /** Explicit bar colour; falls back to the brand palette's first colour. */
  color?: string;
  /** Navigate here on bar click (client-side push). */
  href?: string;
  /** Extra line shown in the tooltip under the value (e.g. "APR +12.4%"). */
  hint?: string;
}

/**
 * Shared themed bar chart. `layout="horizontal"` draws horizontal bars with
 * category labels on the left (rankings: OI by contract, funding extremes);
 * `layout="vertical"` draws classic columns (histograms). Same string format
 * hints as LineChart (Client Component — no functions across the RSC boundary)
 * and the same basispoint.xyz watermark.
 */
export function BarChart({
  data,
  layout = "vertical",
  height = 240,
  valueFormat = "num",
  zeroLine = false,
  barSize,
  categoryWidth = 76,
  watermark = "basispoint.xyz",
  className,
}: {
  data: BarDatum[];
  /** "vertical" = columns; "horizontal" = ranked horizontal bars. */
  layout?: "vertical" | "horizontal";
  height?: number;
  /** Format hint for the value axis + tooltip. */
  valueFormat?: YFormat;
  /** Draw a reference line at value 0 (diverging charts). */
  zeroLine?: boolean;
  barSize?: number;
  /** Width reserved for category labels in horizontal layout (long symbols). */
  categoryWidth?: number;
  /** Faint brand watermark drawn over every chart. Pass "" to disable. */
  watermark?: string;
  className?: string;
}) {
  const router = useRouter();
  if (data.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-muted-foreground"
        style={{ height }}
      >
        No data to chart
      </div>
    );
  }

  const fmt = Y_FORMATTERS[valueFormat];
  const horizontal = layout === "horizontal";
  const clickable = data.some((d) => d.href);

  // recharts naming is inverted: layout="vertical" renders horizontal bars.
  const valueAxisProps = {
    type: "number" as const,
    tick: CHART_TICK_STYLE,
    tickFormatter: (v: number) => fmt(v),
    stroke: "currentColor",
    strokeOpacity: CHART_AXIS_OPACITY,
    tickMargin: 6,
  };
  const categoryAxisProps = {
    type: "category" as const,
    dataKey: "label",
    tick: CHART_TICK_STYLE,
    stroke: "currentColor",
    strokeOpacity: CHART_AXIS_OPACITY,
    tickMargin: 6,
    interval: 0 as const,
  };

  return (
    <div
      className={cn("relative text-muted-foreground", className)}
      style={{ width: "100%", height }}
    >
      <ChartWatermark text={watermark} />
      <ResponsiveContainer width="100%" height="100%">
        <RBarChart
          data={data}
          layout={horizontal ? "vertical" : "horizontal"}
          margin={{ top: 8, right: 16, bottom: 4, left: horizontal ? 8 : 0 }}
        >
          <CartesianGrid
            stroke="currentColor"
            strokeOpacity={CHART_GRID_OPACITY}
            horizontal={!horizontal}
            vertical={horizontal}
          />
          {/* NB: XAxis/YAxis must be DIRECT children — recharts v2 finds them
              by child type, and a wrapping fragment hides them entirely. */}
          <XAxis
            {...(horizontal
              ? valueAxisProps
              : { ...categoryAxisProps, interval: "preserveStartEnd" as const, minTickGap: 12 })}
          />
          <YAxis
            {...(horizontal
              ? { ...categoryAxisProps, width: categoryWidth }
              : { ...valueAxisProps, width: 56 })}
          />
          <Tooltip
            cursor={{ fill: "currentColor", opacity: 0.06 }}
            contentStyle={CHART_TOOLTIP_STYLE}
            labelStyle={{ color: "hsl(var(--muted-foreground))" }}
            itemStyle={CHART_TOOLTIP_ITEM_STYLE}
            formatter={(value: number, _name: string, entry) => {
              const hint = (entry?.payload as BarDatum | undefined)?.hint;
              return [hint ? `${fmt(value)} · ${hint}` : fmt(value), null];
            }}
          />
          {zeroLine ? (
            <ReferenceLine
              {...(horizontal ? { x: 0 } : { y: 0 })}
              stroke={CHART_ZERO_STROKE}
              strokeWidth={1}
            />
          ) : null}
          <Bar
            dataKey="value"
            isAnimationActive={false}
            barSize={barSize}
            radius={horizontal ? [0, 2, 2, 0] : [2, 2, 0, 0]}
            className={clickable ? "cursor-pointer" : undefined}
            onClick={(entry) => {
              const href = (entry?.payload as BarDatum | undefined)?.href;
              if (href) router.push(href);
            }}
          >
            {data.map((d, i) => (
              <Cell key={i} fill={d.color ?? CHART_PALETTE[0]} />
            ))}
          </Bar>
        </RBarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** One series (a set of same-coloured bars) in a {@link GroupedBarChart}. */
export interface GroupedBarSeries {
  /** Key read from each row for this series' value. */
  key: string;
  /** Legend/tooltip label. */
  label: string;
  /** Bar colour; falls back to the brand palette by series index. */
  color?: string;
}

/** One category row: a label plus a numeric value per series key. */
export type GroupedBarDatum = { label: string } & Record<string, number | string | null>;

/**
 * Grouped (clustered) bar chart — several bars per category, one per series,
 * drawn side by side. Used for comparing the same metric across time windows
 * (e.g. funding rate now / 3d / 7d per contract). `layout="vertical"` draws
 * columns rising from an X category axis; `layout="horizontal"` runs the
 * categories down the Y axis with the bars extending right, which is what fits
 * a narrow tile with long category labels. Same themed styling + watermark as
 * {@link BarChart}.
 */
export function GroupedBarChart({
  data,
  series,
  layout = "vertical",
  height = 260,
  valueFormat = "num",
  zeroLine = false,
  barSize,
  categoryWidth = 76,
  categoryTicks = "labels",
  categoryFormat = "raw",
  fadeCategories,
  watermark = "basispoint.xyz",
  className,
}: {
  data: GroupedBarDatum[];
  series: GroupedBarSeries[];
  /** "vertical" = columns; "horizontal" = categories down the side. */
  layout?: "vertical" | "horizontal";
  height?: number;
  valueFormat?: YFormat;
  /** Draw a reference line at value 0 (diverging metrics like funding). */
  zeroLine?: boolean;
  barSize?: number;
  /** Width reserved for category labels in horizontal layout (long symbols). */
  categoryWidth?: number;
  /**
   * Category-axis tick density. "labels" (the default) prints every category,
   * which is what a handful of named bars wants. "dense" lets recharts thin and
   * space the ticks — a 30-to-90-day series printed one label per category is
   * an unreadable smear.
   */
  categoryTicks?: "labels" | "dense";
  /**
   * Format hint for category labels — a string, not a function, because this is
   * a Client Component and formatters can't cross the RSC boundary. "date"
   * renders an ISO day as "Aug 19", pinned to en-US/UTC so the tick matches
   * between the server and client render.
   */
  categoryFormat?: XFormat;
  /**
   * Categories drawn at reduced opacity — a bucket the caller knows is
   * incomplete (a part-week at the edge of a window, say), so a short bar can't
   * be read as a real fall in the metric.
   */
  fadeCategories?: readonly string[];
  /** Faint brand watermark drawn over every chart. Pass "" to disable. */
  watermark?: string;
  className?: string;
}) {
  if (data.length === 0 || series.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-muted-foreground"
        style={{ height }}
      >
        No data to chart
      </div>
    );
  }

  const fmt = Y_FORMATTERS[valueFormat];
  const horizontal = layout === "horizontal";
  const faded = new Set(fadeCategories ?? []);

  // recharts naming is inverted: layout="vertical" renders horizontal bars.
  const valueAxisProps = {
    type: "number" as const,
    tick: CHART_TICK_STYLE,
    tickFormatter: (v: number) => fmt(v),
    stroke: "currentColor",
    strokeOpacity: CHART_AXIS_OPACITY,
    tickMargin: 6,
  };
  const dense = categoryTicks === "dense";
  const categoryAxisProps = {
    type: "category" as const,
    dataKey: "label",
    tick: CHART_TICK_STYLE,
    stroke: "currentColor",
    strokeOpacity: CHART_AXIS_OPACITY,
    tickMargin: 6,
    ...(categoryFormat === "raw"
      ? {}
      : { tickFormatter: (v: string | number) => formatX(v, categoryFormat) }),
    // recharts only honours minTickGap when it is allowed to skip ticks, so
    // the thinning and the spacing have to be set together.
    ...(dense
      ? { interval: "preserveStartEnd" as const, minTickGap: 24, tickLine: false }
      : { interval: 0 as const }),
  };

  return (
    <div
      className={cn("relative text-muted-foreground", className)}
      style={{ width: "100%", height }}
    >
      <ChartWatermark text={watermark} />
      <ResponsiveContainer width="100%" height="100%">
        <RBarChart
          data={data}
          layout={horizontal ? "vertical" : "horizontal"}
          margin={{ top: 8, right: 16, bottom: 4, left: horizontal ? 8 : 0 }}
        >
          <CartesianGrid
            stroke="currentColor"
            strokeOpacity={CHART_GRID_OPACITY}
            horizontal={!horizontal}
            vertical={horizontal}
          />
          {/* NB: XAxis/YAxis must be DIRECT children — recharts v2 finds them
              by child type, and a wrapping fragment hides them entirely. */}
          <XAxis {...(horizontal ? valueAxisProps : categoryAxisProps)} />
          <YAxis
            {...(horizontal
              ? { ...categoryAxisProps, width: categoryWidth }
              : { ...valueAxisProps, width: 56 })}
          />
          <Tooltip
            cursor={{ fill: "currentColor", opacity: 0.06 }}
            contentStyle={CHART_TOOLTIP_STYLE}
            labelStyle={{ color: "hsl(var(--muted-foreground))" }}
            itemStyle={CHART_TOOLTIP_ITEM_STYLE}
            formatter={(value: number, name: string) => [value == null ? "—" : fmt(value), name]}
          />
          <Legend
            wrapperStyle={{ fontSize: 11, color: "hsl(var(--muted-foreground))" }}
            iconType="circle"
            iconSize={8}
          />
          {zeroLine ? (
            <ReferenceLine
              {...(horizontal ? { x: 0 } : { y: 0 })}
              stroke={CHART_ZERO_STROKE}
              strokeWidth={1}
            />
          ) : null}
          {series.map((s, i) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label}
              fill={s.color ?? CHART_PALETTE[i % CHART_PALETTE.length]}
              isAnimationActive={false}
              barSize={barSize}
              radius={horizontal ? [0, 2, 2, 0] : [2, 2, 0, 0]}
            >
              {faded.size > 0
                ? data.map((d) => (
                    <Cell key={d.label} fillOpacity={faded.has(d.label) ? 0.45 : 1} />
                  ))
                : null}
            </Bar>
          ))}
        </RBarChart>
      </ResponsiveContainer>
    </div>
  );
}
