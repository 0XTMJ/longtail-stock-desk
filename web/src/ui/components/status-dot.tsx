import * as React from "react";
import { cn } from "../lib/cn";

export type Freshness = "ok" | "stale" | "error" | "not_found" | "disabled" | "loading";

const DOT: Record<Freshness, string> = {
  ok: "bg-green",
  stale: "bg-warn",
  error: "bg-red",
  not_found: "border border-faint bg-transparent",
  disabled: "bg-border",
  loading: "skeleton",
};

export const FRESHNESS_LABEL: Record<Freshness, string> = {
  ok: "Live",
  stale: "Stale",
  error: "Error",
  not_found: "No account",
  disabled: "Disabled",
  loading: "Loading",
};

/** Small freshness dot. `pulse` adds a soft ring for live data. */
export function StatusDot({
  status,
  pulse = false,
  className,
  label,
}: {
  status: Freshness;
  pulse?: boolean;
  className?: string;
  /** Accessible label; defaults to the status name. */
  label?: string;
}) {
  return (
    <span
      role="img"
      aria-label={label ?? FRESHNESS_LABEL[status]}
      className={cn("relative inline-flex h-2 w-2 shrink-0 rounded-full", DOT[status], className)}
    >
      {pulse && status === "ok" ? (
        <span className="absolute inset-0 animate-ping rounded-full bg-green opacity-40 motion-reduce:hidden" />
      ) : null}
    </span>
  );
}
