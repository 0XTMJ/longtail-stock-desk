import * as React from "react";
import { cn } from "../lib/cn";

/**
 * Themed text input. Native inputs already get a legible baseline from the
 * global `@layer base` rules; this component layers on consistent sizing and
 * the `cn` className merge so callers can compose without fighting specificity.
 */
export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      "h-9 w-full rounded-md border border-border bg-card px-2.5 text-sm text-foreground placeholder:text-muted-foreground",
      "focus-visible:outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35",
      "disabled:opacity-50 disabled:pointer-events-none",
      className,
    )}
    {...props}
  />
));
Input.displayName = "Input";

/** Themed native select, matching `Input` metrics. */
export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      "h-9 w-full rounded-md border border-border bg-card px-2.5 text-sm text-foreground",
      "focus-visible:outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35",
      "disabled:opacity-50 disabled:pointer-events-none",
      className,
    )}
    {...props}
  />
));
Select.displayName = "Select";

/**
 * Labelled form field: an uppercase caption stacked above a control. Replaces
 * the per-page `Field` helpers so every form reads the same.
 */
export function Field({
  label,
  htmlFor,
  className,
  children,
}: {
  label: React.ReactNode;
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className={cn(
        "flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-muted-foreground",
        className,
      )}
    >
      {label}
      {children}
    </label>
  );
}
