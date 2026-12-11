import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { JUP, mintCtx, price } from "@/server/pricing";

type Body = {
  signedTransaction: string;
  requestId: string;
  wallet: string;
  mint: string;
  side: "buy" | "sell";
  size: number;
  inAmount: string;
  outAmount: string;
  router?: string;
  feeBps?: number;
};

/** Submit the wallet-signed Ultra transaction and record a receipt: quote vs actual fill vs FV. */
export async function POST(req: Request) {
  const b = (await req.json()) as Body;
  if (!b?.signedTransaction || !b.requestId || !b.wallet || !b.mint) return NextResponse.json({ error: "missing fields" }, { status: 400 });
  const r = await fetch(`${JUP}/ultra/v1/execute`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ signedTransaction: b.signedTransaction, requestId: b.requestId }),
    cache: "no-store",
  });
  const d = await r.json().catch(() => ({}));
  const c = await mintCtx(b.mint);
  const quoted = c ? price(c, b.side, Number(b.inAmount), Number(b.outAmount)) : { px: null, cost_bps: null };
  const actIn = Number(d.inputAmountResult ?? d.totalInputAmount ?? 0);
  const actOut = Number(d.outputAmountResult ?? d.totalOutputAmount ?? 0);
  const actual = c && actIn && actOut ? price(c, b.side, actIn, actOut) : { px: null, cost_bps: null };
  const slip = quoted.px && actual.px ? (b.side === "buy" ? actual.px / quoted.px - 1 : 1 - actual.px / quoted.px) * 1e4 : null;
  try {
    await q(
      `insert into receipts (wallet, mint, underlying, side, size_usd, venue, router, request_id, in_amount, quoted_out, actual_in, actual_out,
         fee_bps, fv, fv_conf, quoted_px, actual_px, quoted_cost_bps, actual_cost_bps, slippage_bps, signature, status, error, raw)
       values ($1,$2,$3,$4,$5,'jupiter_ultra',$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)`,
      [b.wallet, b.mint, c?.underlying ?? null, b.side, b.size, b.router ?? null, b.requestId, b.inAmount, b.outAmount,
       actIn || null, actOut || null, b.feeBps ?? null, c?.fv ?? null, c?.fv_conf ?? null, quoted.px, actual.px, quoted.cost_bps,
       actual.cost_bps, slip, d.signature ?? null, d.status ?? `http ${r.status}`, d.error ?? null, d],
    );
  } catch (e) {
    console.error("receipt insert failed", e);
  }
  return NextResponse.json({ ...d, quoted, actual, slippage_bps: slip }, { status: r.ok ? 200 : 502 });
}
