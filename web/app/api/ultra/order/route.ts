import { NextResponse } from "next/server";
import { JUP, USDC, mintCtx, price, sellAmountRaw } from "@/server/pricing";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** Live Jupiter Ultra order for the connected wallet, priced against the current FV. Nothing is signed here. */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const mint = sp.get("mint") ?? "";
  const side = sp.get("side") === "sell" ? "sell" : "buy";
  const size = Math.min(Math.max(Number(sp.get("size") ?? "0"), 1), 1_000_000);
  const taker = sp.get("taker") ?? "";
  if (!BASE58.test(mint) || (taker && !BASE58.test(taker))) return NextResponse.json({ error: "bad mint or taker" }, { status: 400 });
  const c = await mintCtx(mint);
  if (!c) return NextResponse.json({ error: "unknown token" }, { status: 404 });
  const inAmount = side === "buy" ? Math.floor(size * 1e6) : sellAmountRaw(c, size);
  if (!inAmount) return NextResponse.json({ error: "token decimals / multiplier unknown: refusing to size a sell" }, { status: 422 });
  const params = new URLSearchParams({
    inputMint: side === "buy" ? USDC : mint,
    outputMint: side === "buy" ? mint : USDC,
    amount: String(inAmount),
  });
  if (taker) params.set("taker", taker);
  const r = await fetch(`${JUP}/ultra/v1/order?${params}`, { cache: "no-store", headers: { accept: "application/json" } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.outAmount) return NextResponse.json({ error: d.error ?? d.errorMessage ?? `Jupiter ${r.status}` }, { status: 502 });
  const { px, cost_bps } = price(c, side, Number(d.inAmount), Number(d.outAmount));
  return NextResponse.json({
    mint, side, size, underlying: c.underlying, symbol: c.token_symbol,
    inAmount: d.inAmount, outAmount: d.outAmount, router: d.router, swapType: d.swapType, feeBps: d.feeBps,
    priceImpactPct: d.priceImpactPct, requestId: d.requestId, transaction: d.transaction ?? null,
    route: (d.routePlan ?? []).map((p: { swapInfo?: { label?: string }; percent?: number }) => ({ label: p.swapInfo?.label, pct: p.percent })),
    px, cost_bps, fv: c.fv, fv_conf: c.fv_conf, fv_ts: c.fv_ts, mult: c.effective_mult, decimals: c.decimals,
  });
}
