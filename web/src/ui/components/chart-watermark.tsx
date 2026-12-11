import * as React from "react";
import { cn } from "../lib/cn";

/**
 * Brand watermark overlay — the single definition of the `basispoint.xyz` mark
 * every chart in the app carries. Wrap the chart in a `relative` container and
 * drop this in as a sibling of the plot (ResponsiveContainer, canvas, …).
 *
 * Tune the opacity via `--chart-watermark-opacity` in the theme globals: it is
 * set per theme (a near-white mark on the dark background needs more of it than
 * a near-black one on paper), and every chart in the app renders this component,
 * so the mark stays consistent everywhere.
 */
export function ChartWatermark({
  text = "basispoint.xyz",
  className,
}: {
  text?: string;
  className?: string;
}) {
  if (!text) return null;
  return (
    <span
      aria-hidden
      style={{ opacity: "var(--chart-watermark-opacity, 0.2)" }}
      className={cn(
        "pointer-events-none absolute inset-0 z-10 flex select-none items-center justify-center text-xl font-medium tracking-[0.3em] text-foreground",
        className,
      )}
    >
      {text}
    </span>
  );
}
