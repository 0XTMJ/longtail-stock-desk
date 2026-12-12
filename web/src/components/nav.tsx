"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/", "Overview"],
  ["/fill", "Fill"],
  ["/consistency", "Consistency"],
  ["/lp", "LP"],
  ["/screen", "Screen"],
  ["/receipts", "Receipts"],
  ["/method", "Method"],
] as const;

/** Plain text nav; the active page is underlined. */
export function Nav() {
  const path = usePathname();
  const ref = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    const nav = ref.current;
    const a = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && a && a.offsetLeft + a.offsetWidth > nav.clientWidth) nav.scrollLeft = a.offsetLeft - 16;
  }, [path]);
  return (
    <nav ref={ref} aria-label="Sections" className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ul className="flex gap-6 whitespace-nowrap text-sm">
        {LINKS.map(([href, label]) => {
          const active = href === "/" ? path === "/" : path.startsWith(href);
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
  );
}
