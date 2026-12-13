"use client";

import * as React from "react";
import {
  CartesianGrid,
  Label,
  LabelList,
  Line,
  LineChart as RLineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "../lib/cn";
import {
  CHART_AXIS_LABEL_STYLE,
  CHART_DIRECT_LABEL_STYLE,
  CHART_PALETTE as PALETTE,
  CHART_THEME,
  CHART_TICK_STYLE,
  CHART_TYPE,
  Y_FORMATTERS,
  formatX,
  type XFormat,
  type YFormat,
} from "../lib/chart-format";

export type { XFormat, YFormat };

export interface ChartSeries {
  key: string;
  /** Direct label / tooltip label (defaults to key). */
  label?: string;
  color?: string;
  /** Stroke width in px (default 1.5); raise it on the series that carries the point. */
  strokeWidth?: number;
  opacity?: number;
  /** Dashed context series. */
  dashed?: boolean;
}

export interface ReferenceLineSpec {
  value: number;
  color?: string;
  label?: string;
}

export type LinePoint = { x: string | number; y: number };

/**
 * The one line chart, themed by CHART_THEME: Plex Mono ticks, `rule` gridlines, no axis box, and a direct label at
 * the end of every line in place of a legend.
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
  referenceLines,
  directLabels,
  className,
}: {
  data: Array<Record<string, number | string | null>>;
  xKey?: string;
  series: ChartSeries[];
  height?: number;
  yFormat?: YFormat;
  xFormat?: XFormat;
  xLabel?: string;
  yLabel?: string;
  referenceLines?: ReferenceLineSpec[];
  /** Label each line at its last point (default: on when there is more than one series). */
  directLabels?: boolean;
  /** Accepted for compatibility; legends are replaced by direct labels. */
  showLegend?: boolean;
  watermark?: string;
  className?: string;
}) {
  if (data.length < 2 || series.length === 0) {
    return (
      <div className="ui flex items-center justify-center italic text-muted-foreground" style={{ height }}>
        Not enough data to chart yet
      </div>
    );
  }

  const yFmt = Y_FORMATTERS[yFormat];
  const labelsOn = directLabels ?? series.length > 1;
  const lastIdx = (key: string) => {
    for (let i = data.length - 1; i >= 0; i--) if (typeof data[i]![key] === "number") return i;
    return -1;
  };
  const longest = labelsOn ? Math.max(...series.map((s) => (s.label ?? s.key).length)) : 0;
  const right = labelsOn ? 14 + longest * 6.6 : 12;
  // Direct labels are drawn in series order within one render; nudge any that would collide with one already placed.
  const placed: number[] = [];
  const place = (y: number) => {
    let yy = y;
    for (let k = 0; k < 6 && placed.some((p) => Math.abs(p - yy) < 14); k++) yy += 14;
    placed.push(yy);
    return yy;
  };

  return (
    <div className={cn("relative", className)} style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <RLineChart data={data} margin={{ top: 10, right, bottom: xLabel ? 26 : 4, left: yLabel ? 14 : 0 }}>
          <CartesianGrid stroke={CHART_THEME.rule} strokeWidth={1} vertical={false} />
          <XAxis
            dataKey={xKey}
            tick={CHART_TICK_STYLE}
            tickFormatter={(v) => formatX(v as string | number, xFormat)}
            axisLine={{ stroke: CHART_THEME.ruleStrong }}
            tickLine={false}
            minTickGap={40}
            tickMargin={8}
          >
            {xLabel ? <Label value={xLabel} position="insideBottom" offset={-18} style={CHART_AXIS_LABEL_STYLE} /> : null}
          </XAxis>
          <YAxis
            tick={CHART_TICK_STYLE}
            tickFormatter={(v) => yFmt(v as number)}
            axisLine={false}
            tickLine={false}
            width={yLabel ? 84 : 60}
            tickMargin={6}
            domain={["auto", "auto"]}
          >
            {yLabel ? <Label value={yLabel} angle={-90} position="insideLeft" style={{ ...CHART_AXIS_LABEL_STYLE, textAnchor: "middle" }} /> : null}
          </YAxis>
          <Tooltip content={<LineTooltip yFmt={yFmt} xFormat={xFormat} />} cursor={{ stroke: CHART_THEME.ruleStrong, strokeWidth: 1 }} />
          {referenceLines?.map((r, i) => (
            <ReferenceLine key={`ref-${i}`} y={r.value} stroke={r.color ?? CHART_THEME.ink3} strokeWidth={1} ifOverflow="extendDomain" />
          ))}
          {series.map((s, i) => {
            const color = s.color ?? PALETTE[i % PALETTE.length]!;
            const li = lastIdx(s.key);
            return (
              <Line
                key={s.key}
                type="linear"
                dataKey={s.key}
                name={s.label ?? s.key}
                stroke={color}
                strokeWidth={s.strokeWidth ?? 1.5}
                strokeOpacity={s.opacity ?? 1}
                strokeDasharray={s.dashed ? "4 3" : undefined}
                dot={false}
                activeDot={{ r: 3, strokeWidth: 0, fill: color }}
                isAnimationActive={false}
                connectNulls
              >
                {labelsOn ? (
                  <LabelList
                    dataKey={s.key}
                    content={(p: { x?: number | string; y?: number | string; index?: number }) =>
                      p.index === li && p.x != null && p.y != null ? (
                        <text x={Number(p.x) + 6} y={place(Number(p.y))} dy={4} fill={color} {...CHART_DIRECT_LABEL_STYLE}>
                          {s.label ?? s.key}
                        </text>
                      ) : null
                    }
                  />
                ) : null}
              </Line>
            );
          })}
        </RLineChart>
      </ResponsiveContainer>
    </div>
  );
}

function LineTooltip({ active, label, payload, yFmt, xFormat }: {
  active?: boolean;
  label?: string | number;
  payload?: Array<{ dataKey?: string | number; name?: string; value?: number | string | null; color?: string }>;
  yFmt: (v: number) => string;
  xFormat: XFormat;
}) {
  if (!active || !payload?.length) return null;
  const rows = payload.filter((p) => typeof p.value === "number");
  if (rows.length === 0) return null;
  const head = typeof label === "string" && xFormat === "hour" ? new Date(label).toISOString().replace("T", " ").slice(0, 16) + " UTC" : label;
  return (
    <div className="rounded-sm border border-rule-strong bg-card px-2.5 py-2">
      {head == null ? null : <div className={`${CHART_TYPE.numClass} mb-1 text-faint`}>{String(head)}</div>}
      {rows.map((p, i) => (
        <div key={p.dataKey ?? i} className="flex items-center gap-1.5">
          <span className="h-0.5 w-3 shrink-0" style={{ background: p.color }} />
          <span className={`${CHART_TYPE.labelClass} text-muted-foreground`}>{p.name}</span>
          <span className={`${CHART_TYPE.numClass} ml-auto pl-3 text-foreground`}>{yFmt(p.value as number)}</span>
        </div>
      ))}
    </div>
  );
}
