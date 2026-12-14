"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { ConnectButton } from "@/wallet/connect-button";

export const LINKS = [
  ["/", "Overview"],
  ["/fill", "Fill"],
  ["/consistency", "Consistency"],
  ["/lp", "LP"],
  ["/screen", "Screen"],
  ["/receipts", "Receipts"],
  ["/method", "Method"],
] as const;

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

/**
 * Site header. From 768px: lockup + Connect, underlined text nav below.
 * Below 768px: lockup with the current page under it; Connect and a "Menu" button on the right that opens a
 * full-width panel of pages (closes on Escape, choosing a page, route change, or a tap outside; focus moves in
 * and back; page scroll locked while open).
 */
export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = React.useState(false);
  const btnRef = React.useRef<HTMLButtonElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const wasOpen = React.useRef(false);
  const current = LINKS.find(([href]) => isActive(path, href))?.[1] ?? null;

  // close on route change
  React.useEffect(() => setOpen(false), [path]);

  React.useEffect(() => {
    if (open) {
      wasOpen.current = true;
      panelRef.current?.querySelector<HTMLElement>("a")?.focus();
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") setOpen(false);
      };
      const onDown = (e: PointerEvent) => {
        const t = e.target as Node;
        if (!panelRef.current?.contains(t) && !btnRef.current?.contains(t)) setOpen(false);
      };
      const mq = window.matchMedia("(min-width: 768px)");
      const onMq = () => mq.matches && setOpen(false);
      document.addEventListener("keydown", onKey);
      document.addEventListener("pointerdown", onDown);
      mq.addEventListener("change", onMq);
      return () => {
        document.body.style.overflow = prev;
        document.removeEventListener("keydown", onKey);
        document.removeEventListener("pointerdown", onDown);
        mq.removeEventListener("change", onMq);
      };
    }
    if (wasOpen.current) {
      wasOpen.current = false;
      btnRef.current?.focus();
    }
  }, [open]);

  return (
    <header className="relative border-b border-rule">
      <div className="mx-auto max-w-page px-4 md:px-8">
        <div className="flex items-center justify-between gap-3 pb-3 pt-4 md:pt-5">
          <div className="min-w-0">
            <Link href="/" className="flex items-baseline gap-2.5" aria-label="Long-Tail Stock Desk, home">
              <span className="font-sans text-sm font-semibold tracking-tight text-foreground md:text-[0.9375rem]">BasisPoint</span>
              <span className="h-4 w-px shrink-0 self-center bg-rule-strong" aria-hidden />
              <span className="display whitespace-nowrap text-[1.125rem] leading-none text-foreground md:text-[1.375rem]">
                <span className="hidden min-[520px]:inline">Long-Tail </span>Stock Desk
              </span>
            </Link>
            {current ? <p className="mt-1 font-sans text-xs text-ink-2 md:hidden">{current}</p> : null}
          </div>
          <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
            <ConnectButton />
            <button
              ref={btnRef}
              type="button"
              className="-mr-1 flex items-center gap-1 rounded-sm px-1 py-1 font-sans text-sm text-foreground md:hidden"
              aria-expanded={open}
              aria-controls="site-menu"
              onClick={() => setOpen((o) => !o)}
            >
              {open ? "Close" : "Menu"}
              <ChevronDown size={14} strokeWidth={1.75} aria-hidden className={open ? "rotate-180" : undefined} />
            </button>
          </div>
        </div>
        <nav aria-label="Sections" className="hidden md:block">
          <ul className="flex gap-6 whitespace-nowrap text-sm">
            {LINKS.map(([href, label]) => {
              const active = isActive(path, href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-block border-b-2 pb-2.5 pt-1 transition-colors ${active ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                  >
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
      {open ? (
        <div
          aria-hidden
          onClick={() => setOpen(false)}
          className="menu-scrim absolute inset-x-0 top-[calc(100%+1px)] z-40 h-[100dvh] bg-[rgba(22,24,29,0.09)] md:hidden"
        />
      ) : null}
      {open ? (
        <div
          ref={panelRef}
          id="site-menu"
          className="menu-panel absolute inset-x-0 top-[calc(100%+1px)] z-50 border-b border-rule-strong bg-background md:hidden"
        >
          <nav aria-label="Sections">
            <ul>
              {LINKS.map(([href, label]) => {
                const active = isActive(path, href);
                return (
                  <li key={href} className="border-b border-rule last:border-b-0">
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setOpen(false)}
                      className={`flex min-h-12 items-center border-l-2 px-4 font-sans text-base ${active ? "border-[#1D3FBB] text-foreground" : "border-transparent text-ink-2 hover:text-foreground"}`}
                    >
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
