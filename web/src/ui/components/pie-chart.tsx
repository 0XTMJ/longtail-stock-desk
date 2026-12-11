"use client";

import * as React from "react";
import {
  Cell,
  Pie,
  PieChart as RPieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { cn } from "../lib/cn";
import { ChartWatermark } from "./chart-watermark";
import { CHART_PALETTE, CHART_TOOLTIP_ITEM_STYLE, CHART_TOOLTIP_STYLE } from "../lib/chart-format";

export interface PieDatum {
  name: string;
  value: number;
  /** Explicit slice colour (e.g. a venue colour); falls back to the palette. */
  color?: string;
}

// Slice colours come from the shared CSS-variable palette (was hard-coded hex).
const PALETTE = CHART_PALETTE;

function compactUsd(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `$${(value / 1e3).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

/**
 * Shared themed donut/pie — used for OI-by-exchange and spot-volume-by-venue
 * breakdowns (as in the standalone Token app). Carries the basispoint.xyz
 * watermark like every other chart.
 */
export function PieChart({
  data,
  height = 240,
  valueFormat = "usd",
  watermark = "basispoint.xyz",
  className,
  legend = false,
  legendLimit = 4,
  centerLabel,
}: {
  data: PieDatum[];
  height?: number;
  valueFormat?: "usd" | "num";
  watermark?: string;
  className?: string;
  /** Render a labelled legend (swatch · name · value · %) below the donut. */
  legend?: boolean;
  /** Max legend rows to show; the rest collapse into a "+N more" line. Hover
   *  the donut to see every slice. */
  legendLimit?: number;
  /** Optional label shown in the donut hole (e.g. "Total"). */
  centerLabel?: string;
}) {
  const rows = data.filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
  if (rows.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-muted-foreground"
        style={{ height }}
      >
        No data to chart
      </div>
    );
  }
  const total = rows.reduce((s, d) => s + d.value, 0);
  // Fixed locale so number grouping matches between SSR and the client (the
  // runtime-default locale differs server↔browser → hydration mismatch).
  const fmt = (v: number) =>
    valueFormat === "usd" ? compactUsd(v) : v.toLocaleString("en-US");

  const donut = (
    <div className="relative text-muted-foreground" style={{ width: "100%", height }}>
      <ChartWatermark text={watermark} />
      {centerLabel ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 z-20 flex select-none flex-col items-center justify-center"
        >
          <span className="font-mono text-sm font-semibold text-foreground">{fmt(total)}</span>
          <span className="text-[10px] uppercase tracking-wide text-faint">{centerLabel}</span>
        </span>
      ) : null}
      <ResponsiveContainer width="100%" height="100%">
        <RPieChart>
          <Pie
            data={rows}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius="55%"
            outerRadius="80%"
            paddingAngle={1}
            isAnimationActive={false}
            stroke="hsl(var(--card))"
          >
            {rows.map((d, i) => (
              // recharts draws each slice as an SVG path with role="img": give it a text alternative.
              <Cell
                key={i}
                fill={d.color ?? PALETTE[i % PALETTE.length]}
                aria-label={`${d.name}: ${fmt(d.value)} (${((d.value / total) * 100).toFixed(1)}%)`}
              />
            ))}
          </Pie>
          <Tooltip
            contentStyle={CHART_TOOLTIP_STYLE}
            itemStyle={CHART_TOOLTIP_ITEM_STYLE}
            labelStyle={{ color: "hsl(var(--foreground))" }}
            formatter={(value: number, name: string) => [
              `${fmt(value)} (${((value / total) * 100).toFixed(1)}%)`,
              name,
            ]}
          />
        </RPieChart>
      </ResponsiveContainer>
    </div>
  );

  if (!legend) {
    return (
      <div className={cn(className)} style={{ width: "100%", height }}>
        {donut}
      </div>
    );
  }

  const shown = rows.slice(0, legendLimit);
  const hidden = rows.length - shown.length;
  const hiddenValue = rows.slice(legendLimit).reduce((s, d) => s + d.value, 0);

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {donut}
      <ul className="flex flex-col gap-1.5">
        {shown.map((d, i) => (
          <li key={d.name} className="flex items-center gap-2 text-[12px]">
            <span
              aria-hidden
              className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
              style={{ background: d.color ?? PALETTE[i % PALETTE.length] }}
            />
            <span className="min-w-0 flex-1 truncate text-foreground">{d.name}</span>
            <span className="font-mono tabular-nums text-muted-foreground">{fmt(d.value)}</span>
            <span className="w-12 shrink-0 text-right font-mono tabular-nums text-faint">
              {((d.value / total) * 100).toFixed(1)}%
            </span>
          </li>
        ))}
        {hidden > 0 ? (
          <li className="flex items-center gap-2 text-[12px] text-faint">
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-[3px] bg-muted-foreground/40" />
            <span className="min-w-0 flex-1 truncate" title="Hover the donut to see every slice">
              +{hidden} more
            </span>
            <span className="font-mono tabular-nums">{fmt(hiddenValue)}</span>
            <span className="w-12 shrink-0 text-right font-mono tabular-nums">
              {((hiddenValue / total) * 100).toFixed(1)}%
            </span>
          </li>
        ) : null}
      </ul>
    </div>
  );
}
