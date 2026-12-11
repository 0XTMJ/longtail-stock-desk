import * as React from "react";
import { cn } from "../lib/cn";

const TONES = {
  neutral: "border-border bg-card text-muted-foreground",
  valid: "border-border bg-card text-foreground",
  error: "border-transparent bg-red-bg text-red",
  pending: "border-dashed border-border bg-card text-faint",
  accent: "border-accent-line bg-accent-fade text-accent",
} as const;

/** Pill-shaped token: wallet chips, filters, error chips. */
export function Chip({
  tone = "neutral",
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: keyof typeof TONES }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs",
        TONES[tone],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}
