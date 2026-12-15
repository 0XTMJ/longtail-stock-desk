import * as React from "react";
import Link from "next/link";
import { VENUES, venueKey } from "@/lib/venues";

/** A titled block: a hairline above and a Newsreader heading, no box. */
export function Tile({ title, right, children, className, id, toc }: { title?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; className?: string; id?: string; toc?: string }) {
  return (
    <section id={id} data-toc={toc} className={`tile min-w-0 ${className ?? ""}`}>
      {title || right ? (
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          {title ? <h2 className="display text-[1.3125rem] leading-snug text-foreground">{title}</h2> : <span />}
          {right ? <div className="text-sm">{right}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** Numbered editorial section: full-width rule, "01 · Question" kicker, a lead finding, then the evidence. `toc` is its label in the page rail. */
export function Section({ n, kicker, lead, children, right, id, toc }: {
  n: string; kicker: string; lead: React.ReactNode; children?: React.ReactNode; right?: React.ReactNode; id?: string; toc?: string;
}) {
  return (
    <section id={id} data-toc={toc ?? kicker} className="scroll-mt-6 border-t border-foreground/80 pt-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="kicker"><span className="num text-foreground">{n}</span> · {kicker}</div>
        {right ? <div className="text-sm">{right}</div> : null}
      </div>
      <div className="mt-3">{lead}</div>
      {children ? <div className="mt-5 space-y-8">{children}</div> : null}
    </section>
  );
}

/** The lead finding: a display-size figure and the sentence it belongs to. */
export function Lead({ value, children, unit }: { value: React.ReactNode; unit?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid items-end gap-x-6 gap-y-2 md:grid-cols-[auto_1fr]">
      <div className="display whitespace-nowrap text-[3.25rem] leading-none text-foreground md:text-[4.25rem]">
        {value}
        {unit ? <span className="ml-1 text-[1.75rem] text-muted-foreground md:text-[2rem]">{unit}</span> : null}
      </div>
      <p className="display max-w-[46ch] pb-1 text-[1.25rem] leading-snug text-foreground md:text-[1.375rem]">{children}</p>
    </div>
  );
}

/** A quiet row of supporting figures, separated by hairlines. */
export function StatRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={`grid grid-cols-2 gap-y-4 border-y border-rule py-4 md:flex md:flex-wrap md:gap-y-3 ${className ?? ""}`}>{children}</div>;
}

export function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="min-w-0 pr-6 md:border-l md:border-rule md:px-6 md:first:border-l-0 md:first:pl-0">
      <div className="tile-label">{label}</div>
      <div className="num mt-0.5 text-xl text-foreground">{value}</div>
      {sub ? <div className="mt-0.5 text-xs leading-snug text-faint">{sub}</div> : null}
    </div>
  );
}

const TONE: Record<string, string> = {
  good: "var(--green)",
  bad: "var(--red)",
  warn: "var(--warn)",
  neutral: "var(--ink-3)",
  accent: "hsl(var(--primary))",
};

/** Status as a small dot and text, never a coloured chip. */
export function Pill({ tone = "neutral", children, title }: { tone?: "good" | "bad" | "warn" | "neutral" | "accent"; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className="inline-flex items-center gap-1.5 whitespace-nowrap font-sans text-xs text-muted-foreground">
      <span className="dot" style={{ background: TONE[tone] }} aria-hidden />
      {children}
    </span>
  );
}

/** Venue name with its fixed colour swatch (same colour on every page and chart). */
export function Venue({ route, provider, label }: { route: string | null | undefined; provider?: string | null; label?: React.ReactNode }) {
  const k = venueKey(route, provider);
  return (
    <span className="inline-flex items-center gap-2">
      <span className="swatch" style={{ background: VENUES[k].color }} aria-hidden />
      <span>{label ?? VENUES[k].label}</span>
    </span>
  );
}

/** Cost in bps against FV. Colour only means something: green = better than FV, red = materially worse (> 75 bps). */
export function Cost({ v, d = 1 }: { v: number | null | undefined; d?: number }) {
  if (v == null || !isFinite(v)) return <span className="num text-faint">–</span>;
  if (v > 9999) return <span className="num text-red" title={`${v.toFixed(0)} bps: the route exists but the pool is far too thin for this size`}>&gt;9,999</span>;
  const tone = v < 0 ? "text-green" : v > 75 ? "text-red" : "text-foreground";
  return <span className={`num ${tone}`}>{v < 0 ? "−" : ""}{Math.abs(v).toFixed(d)}</span>;
}

export function PageHeader({ title, kicker, children }: { title: React.ReactNode; kicker?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="min-w-0">
      {kicker ? <div className="kicker mb-2.5">{kicker}</div> : null}
      <h1 className="display max-w-[26ch] text-[2.25rem] leading-[1.05] text-foreground md:text-[2.75rem]">{title}</h1>
      {children ? <div className="display mt-2.5 max-w-[60ch] text-[1.125rem] leading-normal text-muted-foreground md:text-[1.25rem]">{children}</div> : null}
    </header>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="border-y border-rule py-5 text-sm italic text-muted-foreground">{children}</p>;
}

/** Plain segmented control (links). */
export function Seg({ items, label }: { items: { href: string; label: React.ReactNode; active: boolean; title?: string }[]; label?: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap overflow-hidden rounded-sm border border-rule-strong text-xs">
      {items.map((it, i) => (
        <Link
          key={i}
          href={it.href}
          prefetch={false}
          scroll={false}
          title={it.title}
          aria-current={it.active ? "true" : undefined}
          className={`px-2.5 py-1 ${i ? "border-l border-rule-strong" : ""} ${it.active ? "bg-foreground text-background" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}
        >
          {it.label}
        </Link>
      ))}
    </div>
  );
}
