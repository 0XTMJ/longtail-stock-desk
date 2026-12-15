"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * Table of contents down the left edge of every page, the same rail as the Atlas. It reads the page's own sections
 * (each numbered Section's data-toc, otherwise each <h2> in <main>, cut to its first two words), so pages need no wiring. At rest it is a
 * column of short ticks that fades back while you read; hovering or tabbing into it opens the labels.
 * Hidden below the lg breakpoint, where the margin is too narrow, and on pages with fewer than three sections.
 */

type Item = { id: string; label: string };

function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "section"
  );
}

function collect(): Item[] {
  const main = document.querySelector("main");
  if (!main) return [];
  const seen = new Set<Element>();
  const used = new Set<string>();
  const items: Item[] = [];
  main.querySelectorAll("section[data-toc], h2").forEach((h) => {
    if (h.closest("[role=region], [data-toc-skip], dialog, figure")) return;
    // A numbered Section stands for every titled block inside it: use the outermost labelled section.
    let target: Element | null = null;
    for (let el: Element | null = h; el && el !== main; el = el.parentElement) if (el.matches("section[data-toc]")) target = el;
    target = target ?? h.closest("section") ?? h;
    if (seen.has(target)) return;
    seen.add(target);
    // A section's data-toc is its short label; a bare heading is cut to its first two words.
    const own = target.getAttribute("data-toc");
    const text = (own || h.textContent || "").replace(/\s+/g, " ").trim();
    const label = (own || text.split(" ").length <= 2 ? text : text.split(" ").slice(0, 2).join(" ")).replace(/[,:;.]$/, "");
    if (!label) return;
    let id = target.id;
    if (!id) {
      const base = `s-${slug(label)}`;
      id = base;
      for (let k = 2; used.has(id) || (document.getElementById(id) && document.getElementById(id) !== target); k++) id = `${base}-${k}`;
      target.id = id;
    }
    used.add(id);
    items.push({ id, label });
  });
  return items;
}

export default function PageToc() {
  const path = usePathname();
  const [items, setItems] = useState<Item[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [awake, setAwake] = useState(true);
  const [open, setOpen] = useState(false);
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);

  // (re)read the sections on navigation and whenever the page's content changes
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const scan = () => {
      const next = collect();
      setItems((prev) => (prev.length === next.length && prev.every((p, i) => p.id === next[i]!.id && p.label === next[i]!.label) ? prev : next));
    };
    scan();
    const main = document.querySelector("main");
    const mo = new MutationObserver(() => {
      if (t) clearTimeout(t);
      t = setTimeout(scan, 200);
    });
    if (main) mo.observe(main, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      if (t) clearTimeout(t);
    };
  }, [path]);

  // which section is being read, and fade the rail back once scrolling stops
  useEffect(() => {
    if (!items.length) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const line = Math.min(160, window.innerHeight * 0.3);
      let cur: string | null = null;
      for (const it of items) {
        const el = document.getElementById(it.id);
        if (el && el.getBoundingClientRect().top <= line) cur = it.id;
      }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) cur = items[items.length - 1]!.id;
      setActive(cur);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
      setAwake(true);
      if (idle.current) clearTimeout(idle.current);
      idle.current = setTimeout(() => setAwake(false), 1600);
    };
    update();
    idle.current = setTimeout(() => setAwake(false), 2400);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
      if (idle.current) clearTimeout(idle.current);
    };
  }, [items]);

  if (items.length < 3) return null;

  const go = (e: React.MouseEvent, id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    e.preventDefault();
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    history.replaceState(null, "", `#${id}`);
    setActive(id);
  };

  return (
    <nav
      aria-label="On this page"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
      }}
      className={`toc-rail fixed left-0 top-1/2 z-30 hidden -translate-y-1/2 lg:block ${open ? "is-open" : ""} ${awake || open ? "is-awake" : ""}`}
    >
      <div className="toc-panel py-5 pl-4 pr-6">
        <div className="toc-title kicker mb-3 !text-ink-2">On this page</div>
        <ol className="space-y-1">
          {items.map((it) => {
            const on = it.id === active;
            return (
              <li key={it.id}>
                <a
                  href={`#${it.id}`}
                  onClick={(e) => go(e, it.id)}
                  aria-current={on ? "location" : undefined}
                  title={it.label}
                  className={`toc-link group flex items-center gap-2.5 py-[3px] text-[14px] leading-snug focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${on ? "font-semibold text-primary" : "text-foreground hover:text-primary"}`}
                >
                  <span aria-hidden className={`toc-tick block h-[3px] shrink-0 rounded-full transition-all duration-200 ${on ? "w-6 bg-primary" : "w-4 bg-ink-3 group-hover:w-5 group-hover:bg-primary"}`} />
                  <span className="toc-label">{it.label}</span>
                </a>
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
}
