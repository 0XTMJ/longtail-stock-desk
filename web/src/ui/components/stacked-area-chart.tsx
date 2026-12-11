"use client";

import * as React from "react";
import {
  Area,
  AreaChart as RAreaChart,
  CartesianGrid,
  Legend,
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
  CHART_PALETTE,
  CHART_TICK_STYLE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_STYLE,
  Y_FORMATTERS,
  formatX,
  type XFormat,
  type YFormat,
} from "../lib/chart-format";
import type { ChartSeries } from "./line-chart";

/**
 * Stacked areas, one per series (venues stacked into a market total). `share`
 * normalises every timestamp to 100%, which is the market-share view. A series
 * missing at a timestamp stacks as nothing there; it is not drawn as zero
 * history before it existed, because recharts skips undefined points.
 *
 * Written for this repo (not vendored); styling follows the shared chart
 * furniture in lib/chart-format.
 */
export function StackedAreaChart({
  data,
  xKey = "ts",
  series,
  height = 260,
  yFormat = "usd",
  xFormat = "date",
  mode = "stacked",
  watermark = "basispoint.xyz",
  className,
}: {
  data: Array<Record<string, number | string | null>>;
  xKey?: string;
  series: ChartSeries[];
  height?: number;
  yFormat?: YFormat;
  xFormat?: XFormat;
  mode?: "stacked" | "share";
  watermark?: string;
  className?: string;
}) {
  if (data.length < 2 || series.length === 0) {
    return (
      <div className="flex items-center justify-center text-xs text-muted-foreground" style={{ height }}>
        Not enough data to chart
      </div>
    );
  }
  const share = mode === "share";
  const fmt = share ? (v: number) => `${(v * 100).toFixed(0)}%` : Y_FORMATTERS[yFormat];
  const legendHeight = Math.min(Math.ceil(series.length / 4) * 20, 120);
  return (
    <div className={cn("relative text-muted-foreground", className)} style={{ width: "100%", height: height + legendHeight }}>
      <ChartWatermark text={watermark} />
      <ResponsiveContainer width="100%" height="100%">
        <RAreaChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: 4 }} stackOffset={share ? "expand" : "none"}>
          <CartesianGrid stroke="currentColor" strokeOpacity={CHART_GRID_OPACITY} vertical={false} />
          <XAxis
            dataKey={xKey}
            tick={CHART_TICK_STYLE}
            tickFormatter={(v) => formatX(v as string, xFormat)}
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
            domain={share ? [0, 1] : [0, "auto"]}
          />
          <Tooltip
            contentStyle={CHART_TOOLTIP_STYLE}
            itemStyle={CHART_TOOLTIP_ITEM_STYLE}
            labelFormatter={(v) => formatX(v as string, xFormat === "date" ? "date" : xFormat)}
            formatter={(v: number, name) => [share ? Y_FORMATTERS[yFormat](v) : fmt(v), name]}
          />
          <Legend wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
          {series.map((s, i) => {
            const color = s.color ?? CHART_PALETTE[i % CHART_PALETTE.length];
            return (
              <Area
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label ?? s.key}
                stackId="1"
                stroke={color}
                fill={color}
                fillOpacity={0.35}
                strokeWidth={1.25}
                isAnimationActive={false}
              />
            );
          })}
        </RAreaChart>
      </ResponsiveContainer>
    </div>
  );
}
