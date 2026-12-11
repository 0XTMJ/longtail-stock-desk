import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { Tip } from "./tip";

/**
 * Bento-grid primitives from the redesign canvas (first used on the token
 * detail hero, now shared by every bento page). Pure presentational — pair
 * with a 12-col grid: `grid grid-cols-1 gap-4 lg:grid-cols-12` and
 * `lg:col-span-8` / `lg:col-span-4` tiles.
 */

export function BentoTile({
  children,
  className = "",
  hero = false,
  glow = false,
  delay,
  id,
}: {
  children: ReactNode;
  className?: string;
  /** Hero gradient background (one per page, on the headline tile). */
  hero?: boolean;
  /** Accent glow shadow (pairs with `hero`). */
  glow?: boolean;
  /** Stagger the tile-in animation, e.g. "0.05s". */
  delay?: string;
  /** Anchor id for in-page section navs (pair with a scroll-mt-* className). */
  id?: string;
}) {
  return (
    <section
      id={id}
      className={cn(
        "tile-in relative overflow-hidden rounded-tile border border-border bg-card p-5",
        hero && "hero-grad",
        glow && "shadow-[0_0_40px_-28px_hsl(var(--accent))]",
        className,
      )}
      style={delay ? { animationDelay: delay } : undefined}
    >
      <div className="relative flex h-full flex-col">{children}</div>
    </section>
  );
}

/**
 * Small uppercase tile heading ("Key stats", "Market Info").
 *
 * Drawn in --muted-foreground, NOT --faint: this is the heading that tells you
 * what a tile is, and at 11px uppercase with letter-spacing it needs the
 * stronger of the two secondary inks to hold up against the card. --faint is
 * for footnotes and annotations *under* content, a step below this.
 */
export function TileLabel({ children }: { children: ReactNode }) {
  return (
    <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
      {children}
    </span>
  );
}

/** Borderless label/value pair used inside hero + stat tiles. */
export function BentoStat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <div className="text-[11px] text-faint">{label}</div>
      <div className="mt-0.5 font-mono text-[16px] font-bold text-foreground">{value}</div>
    </div>
  );
}

/**
 * Bordered mini stat-card used to give the data sections the same bento "panel"
 * feel as the hero, instead of a bare table. Rendered in a `<StatStrip>` grid.
 */
export function SectionStat({
  label,
  value,
  tone,
  tooltip,
}: {
  label: string;
  value: ReactNode;
  tone?: string;
  tooltip?: string;
}) {
  const labelEl = tooltip ? (
    <Tip text={tooltip}>
      <span className="cursor-help border-b border-dotted border-border/60 text-[10px] font-semibold uppercase tracking-[0.06em] text-faint">
        {label}
      </span>
    </Tip>
  ) : (
    <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-faint">{label}</span>
  );
  return (
    <div className="rounded-lg border border-border bg-secondary/20 px-3 py-2.5">
      {labelEl}
      <div className={cn("mt-1 font-mono text-[17px] font-bold tabular-nums text-foreground", tone)}>
        {value}
      </div>
    </div>
  );
}

/** Responsive grid of `SectionStat` cards. */
export function StatStrip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4", className)}>
      {children}
    </div>
  );
}
