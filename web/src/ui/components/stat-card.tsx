import * as React from "react";
import { cn } from "../lib/cn";
import { Tip } from "./tip";

/**
 * Redesign STAT CARD — a labelled value tile with the accent radial wash
 * (`.hero-grad`), value-forward mono number, optional sub-line, and an
 * optional first-card glow. Matches the Perps/Tokens stat rows in the
 * "BasisPoint App Redesign" canvas. `tone` colours the value
 * (positive/negative/accent); `tooltip` shows on hovering the label.
 */
export function StatCard({
  label,
  value,
  sub,
  tone = "default",
  glow = false,
  tooltip,
  className,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: "default" | "positive" | "negative" | "accent";
  glow?: boolean;
  tooltip?: string;
  className?: string;
}) {
  const toneClass =
    tone === "positive"
      ? "text-chart-positive"
      : tone === "negative"
        ? "text-chart-negative"
        : tone === "accent"
          ? "text-accent"
          : "text-foreground";

  const labelEl = tooltip ? (
    <Tip text={tooltip}>
      <span className="cursor-help border-b border-dotted border-border/60 text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
        {label}
      </span>
    </Tip>
  ) : (
    <span className="text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
      {label}
    </span>
  );

  return (
    <section
      className={cn(
        "hero-grad tile-in relative overflow-hidden rounded-[14px] border border-border bg-card px-[18px] py-[15px]",
        glow && "shadow-[0_0_40px_-30px_hsl(var(--accent))]",
        className,
      )}
    >
      <div className="relative">
        {labelEl}
        <div
          className={cn(
            "mt-1.5 truncate font-mono text-[22px] font-medium leading-tight tabular-nums",
            toneClass,
          )}
        >
          {value}
        </div>
        {sub ? (
          <div className="mt-1 font-mono text-[11px] text-muted-foreground">{sub}</div>
        ) : null}
      </div>
    </section>
  );
}
