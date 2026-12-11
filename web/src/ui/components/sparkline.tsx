import * as React from "react";
import { cn } from "../lib/cn";

/**
 * Dependency-free SVG sparkline for compact series (e.g. an equity curve).
 * Stroke colour follows positive/negative of (last - first).
 */
export function Sparkline({
  data,
  width = 480,
  height = 80,
  className,
}: {
  data: number[];
  width?: number;
  height?: number;
  className?: string;
}) {
  const points = data.filter((n) => Number.isFinite(n));
  if (points.length < 2) {
    return (
      <div
        className={cn(
          "flex h-20 items-center justify-center text-xs text-muted-foreground",
          className,
        )}
      >
        Not enough data to chart
      </div>
    );
  }

  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const stepX = width / (points.length - 1);
  const pad = 4;
  const usableH = height - pad * 2;

  const path = points
    .map((value, i) => {
      const x = i * stepX;
      const y = pad + usableH - ((value - min) / range) * usableH;
      return `${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");

  const last = points[points.length - 1] ?? 0;
  const first = points[0] ?? 0;
  const up = last >= first;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={cn("h-20 w-full", className)}
      role="img"
      aria-label="Equity curve"
    >
      <path
        d={path}
        fill="none"
        stroke={up ? "hsl(var(--chart-positive))" : "hsl(var(--chart-negative))"}
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
