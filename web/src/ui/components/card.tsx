import * as React from "react";
import { cn } from "../lib/cn";
import { Tip } from "./tip";

export function Card({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card text-card-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-4 pb-2", className)} {...props} />;
}

export function CardTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn(
        "text-xs font-medium uppercase tracking-wide text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function CardContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-4 pt-2", className)} {...props} />;
}

/** A labelled metric (value-forward, mono). `tooltip` shows on hovering the
 *  label (dotted underline + help cursor), matching the standalone apps. */
export function Metric({
  label,
  value,
  hint,
  tooltip,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tooltip?: string;
  className?: string;
}) {
  const labelEl = tooltip ? (
    <Tip text={tooltip}>
      <span className="cursor-help border-b border-dotted border-border/60 text-xs uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
    </Tip>
  ) : (
    <span className="text-xs uppercase tracking-wide text-muted-foreground">
      {label}
    </span>
  );
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      {labelEl}
      <span className="font-mono text-xl tabular-nums text-foreground">{value}</span>
      {hint ? (
        <span className="text-xs text-muted-foreground">{hint}</span>
      ) : null}
    </div>
  );
}
