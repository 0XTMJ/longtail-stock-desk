import * as React from "react";

export function Tile({ title, right, children, className }: { title?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`tile ${className ?? ""}`}>
      {title || right ? (
        <div className="mb-3 flex items-center justify-between gap-3">
          {title ? <h2 className="tile-label">{title}</h2> : <span />}
          {right}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="tile">
      <div className="tile-label">{label}</div>
      <div className="num mt-1 text-2xl font-semibold">{value}</div>
      {sub ? <div className="mt-1 text-xs text-muted-foreground">{sub}</div> : null}
    </div>
  );
}

export function Pill({ tone = "neutral", children, title }: { tone?: "good" | "bad" | "warn" | "neutral" | "accent"; children: React.ReactNode; title?: string }) {
  const cls = {
    good: "bg-green-bg text-green",
    bad: "bg-red-bg text-red",
    warn: "bg-warn-bg text-warn",
    neutral: "bg-secondary text-muted-foreground",
    accent: "bg-accent-fade text-primary",
  }[tone];
  return (
    <span title={title} className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>
      {children}
    </span>
  );
}

/** Cost in bps against FV: green when better than FV, amber up to 50 bps, red beyond. Unknown is a dash, never 0. */
export function Cost({ v, d = 1 }: { v: number | null | undefined; d?: number }) {
  if (v == null || !isFinite(v)) return <span className="text-faint">–</span>;
  if (v > 9999) return <span className="num text-red" title={`${v.toFixed(0)} bps: the route exists but the pool is far too thin for this size`}>&gt;9,999</span>;
  const tone = v <= 0 ? "text-green" : v <= 25 ? "text-foreground" : v <= 75 ? "text-warn" : "text-red";
  return <span className={`num ${tone}`}>{v < 0 ? "−" : ""}{Math.abs(v).toFixed(d)}</span>;
}

export function PageHeader({ title, kicker, children }: { title: string; kicker?: string; children?: React.ReactNode }) {
  return (
    <header className="mb-6">
      {kicker ? <div className="tile-label mb-1">{kicker}</div> : null}
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {children ? <div className="mt-2 max-w-3xl text-sm text-muted-foreground">{children}</div> : null}
    </header>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{children}</div>;
}
