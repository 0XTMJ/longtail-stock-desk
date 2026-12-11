"use client";

import * as React from "react";
import {
  Area,
  AreaChart as RAreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "../lib/cn";
import { ChartWatermark } from "./chart-watermark";
import {
  CHART_AXIS_OPACITY,
  CHART_GRID_OPACITY,
  CHART_TICK_STYLE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_STYLE,
  Y_FORMATTERS,
  formatX,
  type XFormat,
  type YFormat,
} from "../lib/chart-format";

/**
 * Single-series area chart with the Solana signature fill (purple → green,
 * fading to transparent). This is the "chart fills" use of the gradient: the
 * equity curve and other hero series. Stops read `--sol-purple` / `--sol-green`
 * so the fill is themeable and no hex lives here.
 */
export function AreaChart({
  data,
  xKey = "x",
  yKey = "y",
  label = "Value",
  height = 220,
  yFormat = "usd",
  xFormat = "date",
  watermark = "basispoint.xyz",
  className,
}: {
  data: Array<Record<string, number | string | null>>;
  xKey?: string;
  yKey?: string;
  label?: string;
  height?: number;
  yFormat?: YFormat;
  xFormat?: XFormat;
  watermark?: string;
  className?: string;
}) {
  const id = React.useId().replace(/:/g, "");
  if (data.length < 2) {
    return (
      <div className="flex items-center justify-center text-xs text-muted-foreground" style={{ height }}>
        Not enough data to chart
      </div>
    );
  }
  const fmt = Y_FORMATTERS[yFormat];
  return (
    <div className={cn("relative text-muted-foreground", className)} style={{ width: "100%", height }}>
      <ChartWatermark text={watermark} />
      <ResponsiveContainer width="100%" height="100%">
        <RAreaChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
          <defs>
            <linearGradient id={`sol-stroke-${id}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="var(--sol-purple)" />
              <stop offset="100%" stopColor="var(--sol-green)" />
            </linearGradient>
            <linearGradient id={`sol-fill-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--sol-purple)" stopOpacity={0.22} />
              <stop offset="60%" stopColor="var(--sol-green)" stopOpacity={0.08} />
              <stop offset="100%" stopColor="var(--sol-green)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="currentColor" strokeOpacity={CHART_GRID_OPACITY} vertical={false} />
          <XAxis
            dataKey={xKey}
            tick={CHART_TICK_STYLE}
            tickFormatter={(v) => formatX(v as string | number, xFormat)}
            stroke="currentColor"
            strokeOpacity={CHART_AXIS_OPACITY}
            minTickGap={32}
            tickMargin={8}
          />
          <YAxis
            tick={CHART_TICK_STYLE}
            tickFormatter={(v) => fmt(v as number)}
            stroke="currentColor"
            strokeOpacity={CHART_AXIS_OPACITY}
            width={60}
            tickMargin={6}
            domain={["auto", "auto"]}
          />
          <Tooltip
            contentStyle={CHART_TOOLTIP_STYLE}
            itemStyle={CHART_TOOLTIP_ITEM_STYLE}
            labelStyle={{ color: "hsl(var(--muted-foreground))" }}
            labelFormatter={(v) => formatX(v as string | number, xFormat)}
            formatter={(v: number) => [fmt(v), label]}
          />
          <Area
            type="monotone"
            dataKey={yKey}
            name={label}
            stroke={`url(#sol-stroke-${id})`}
            strokeWidth={2}
            fill={`url(#sol-fill-${id})`}
            isAnimationActive={false}
          />
        </RAreaChart>
      </ResponsiveContainer>
    </div>
  );
}
