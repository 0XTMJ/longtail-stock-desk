"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

type Hit = { mint: string; symbol: string; underlying: string; name: string; issuer: string; tier: string };

export function TokenSearch({ base = "/fill", placeholder = "Search any tokenized stock: NVDA, Credo, TSMon, SPY…" }: { base?: string; placeholder?: string }) {
  const [qs, setQs] = React.useState("");
  const [hits, setHits] = React.useState<Hit[]>([]);
  const [open, setOpen] = React.useState(false);
  const router = useRouter();
  React.useEffect(() => {
    if (!qs.trim()) {
      setHits([]);
      return;
    }
    const t = setTimeout(async () => {
      const r = await fetch(`/api/tokens?q=${encodeURIComponent(qs)}`);
      if (r.ok) setHits(await r.json());
    }, 150);
    return () => clearTimeout(t);
  }, [qs]);
  return (
    <div className="relative w-full max-w-xl">
      <div className="flex items-center gap-2 rounded-sm border border-rule-strong bg-card px-3 py-2 focus-within:border-foreground">
        <Search size={15} strokeWidth={1.5} className="text-faint" aria-hidden />
        <input
          value={qs}
          onChange={(e) => {
            setQs(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder={placeholder}
          aria-label="Search tokens"
          className="w-full bg-transparent text-sm outline-none placeholder:text-faint focus-visible:outline-none"
        />
      </div>
      {open && hits.length > 0 ? (
        <ul className="absolute z-40 mt-1 max-h-96 w-full overflow-auto rounded-sm border border-rule-strong bg-card py-1">
          {hits.map((h) => (
            <li key={h.mint}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-sm hover:bg-secondary"
                onClick={() => {
                  setOpen(false);
                  setQs("");
                  router.push(`${base}?mint=${h.mint}`);
                }}
              >
                <span>
                  <span className="font-medium">{h.symbol}</span> <span className="text-muted-foreground">{h.name}</span>
                </span>
                <span className="shrink-0 text-xs text-faint">
                  {h.issuer} · tier {h.tier}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
