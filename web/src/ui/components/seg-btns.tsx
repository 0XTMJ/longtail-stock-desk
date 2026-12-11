"use client";

/**
 * Compact segmented toggle used on the chart tiles — metric (OI / Volume),
 * chart type (Area / Bar) and time range (24H / 7D / 30D / ALL). Every perp
 * trend chart shows the same control, so it lives here rather than being
 * re-declared per dashboard.
 */
export function SegBtns<T extends string>({
  value,
  onChange,
  options,
  label,
  size = "sm",
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: readonly (readonly [T, string])[];
  /** Accessible group name (added in this repo). */
  label?: string;
  /** `md` is the top-bar size (added in this repo). */
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={["flex items-center gap-0.5 rounded-md border border-border bg-card p-0.5", className ?? ""].join(" ")}
    >
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          aria-pressed={value === v}
          className={[
            "rounded font-medium transition-colors",
            size === "md" ? "px-2.5 py-1 text-xs" : "px-2 py-0.5 text-[11px]",
            value === v ? "bg-accent/15 text-accent" : "text-muted-foreground hover:text-foreground",
          ].join(" ")}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
