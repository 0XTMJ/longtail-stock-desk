"use client";

import * as React from "react";
import { Loader2, PenLine, RefreshCw } from "lucide-react";
import { useWallet } from "@/wallet/provider";
import { isUserRejection } from "@/wallet/standard";

type Quote = {
  inAmount: string; outAmount: string; router: string; swapType: string; feeBps: number; requestId: string;
  transaction: string | null; route: { label: string; pct: number }[]; px: number | null; cost_bps: number | null;
  fv: number | null; fv_conf: string | null; symbol: string; error?: string;
};

const b64ToBytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const bytesToB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));

/** Small test sizes for a real signed fill; the page's ladder size is offered too. Defaults to the smallest. */
const TEST_SIZES = [10, 100] as const;

export function LiveQuote({ mint, side, size: ladderSize, symbol }: { mint: string; side: "buy" | "sell"; size: number; symbol: string }) {
  const w = useWallet();
  const sizes = [...new Set<number>([...TEST_SIZES, ladderSize])].sort((a, b) => a - b);
  const [size, setSize] = React.useState<number>(TEST_SIZES[0]);
  const [q, setQ] = React.useState<Quote | null>(null);
  const [busy, setBusy] = React.useState<null | "quote" | "sign">(null);
  const [msg, setMsg] = React.useState<{ tone: "good" | "bad"; text: React.ReactNode } | null>(null);

  const fetchQuote = React.useCallback(async () => {
    setBusy("quote");
    setMsg(null);
    try {
      const p = new URLSearchParams({ mint, side, size: String(size) });
      if (w.address) p.set("taker", w.address);
      const r = await fetch(`/api/ultra/order?${p}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "quote failed");
      setQ(d);
    } catch (e) {
      setQ(null);
      setMsg({ tone: "bad", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }, [mint, side, size, w.address]);

  React.useEffect(() => {
    void fetchQuote();
  }, [fetchQuote]);

  const sign = async () => {
    if (!q?.transaction) return;
    setBusy("sign");
    setMsg(null);
    try {
      const signed = await w.signTx(b64ToBytes(q.transaction));
      const r = await fetch("/api/ultra/execute", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          signedTransaction: bytesToB64(signed), requestId: q.requestId, wallet: w.address, mint, side, size,
          inAmount: q.inAmount, outAmount: q.outAmount, router: q.router, feeBps: q.feeBps,
        }),
      });
      const d = await r.json();
      if (d.status === "Success" && d.signature) {
        setMsg({
          tone: "good",
          text: (
            <>
              Filled. Realised cost {d.actual?.cost_bps != null ? `${d.actual.cost_bps.toFixed(1)} bps` : "–"} vs FV (quoted{" "}
              {q.cost_bps != null ? `${q.cost_bps.toFixed(1)}` : "–"}).{" "}
              <a className="underline" href={`https://solscan.io/tx/${d.signature}`} target="_blank" rel="noreferrer">View transaction</a> · saved to{" "}
              <a className="underline" href="/receipts">receipts</a>
            </>
          ),
        });
      } else {
        throw new Error(d.error ?? d.status ?? "execution failed");
      }
    } catch (e) {
      setMsg({ tone: "bad", text: isUserRejection(e) ? "You declined in the wallet. Nothing was sent." : e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  };

  const fmtCost = (v: number | null) => (v == null ? "–" : `${v.toFixed(1)} bps`);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <div role="group" aria-label="Live quote size" className="inline-flex overflow-hidden rounded-sm border border-rule-strong text-xs">
          {sizes.map((s, i) => (
            <button
              key={s}
              type="button"
              onClick={() => setSize(s)}
              disabled={busy !== null}
              aria-pressed={s === size}
              className={`num px-2.5 py-1 ${i ? "border-l border-rule-strong" : ""} ${s === size ? "bg-foreground text-background" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}
            >
              ${s.toLocaleString()}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => void fetchQuote()} disabled={busy !== null} className="flex items-center gap-1.5 rounded-sm border border-rule-strong px-2.5 py-1 text-xs text-muted-foreground hover:border-foreground hover:text-foreground">
          {busy === "quote" ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} strokeWidth={1.5} />} Refresh live quote
        </button>
        {q ? (
          <span className="text-muted-foreground">
            Jupiter Ultra → <span className="font-medium text-foreground">{q.router}</span>
            {q.route.length ? ` (${q.route.map((r) => r.label).join(" + ")})` : ""} · all-in{" "}
            <span className="num font-medium text-foreground">{fmtCost(q.cost_bps)}</span> vs FV · includes {q.feeBps ?? 0} bps router fee
          </span>
        ) : null}
      </div>
      {w.address ? (
        <button
          type="button"
          onClick={() => void sign()}
          disabled={!q?.transaction || busy !== null}
          className="flex items-center gap-2 rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {busy === "sign" ? <Loader2 size={14} className="animate-spin" /> : <PenLine size={14} strokeWidth={1.5} />}
          Sign {side} {symbol} ${size.toLocaleString()} in your wallet
        </button>
      ) : (
        <p className="text-sm text-muted-foreground">Connect a wallet (top right) to get an executable quote and sign it. Your wallet signs; this app never holds keys.</p>
      )}
      {msg ? <p className={`text-xs ${msg.tone === "good" ? "text-green" : "text-red"}`}>{msg.text}</p> : null}
    </div>
  );
}
