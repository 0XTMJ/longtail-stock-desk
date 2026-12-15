import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { JUP, mintCtx, price } from "@/server/pricing";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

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

/** Check a request before anything is sent or stored; returns an error message or null. */
function invalid(b: Partial<Body> | null): string | null {
  if (!b || typeof b !== "object") return "bad request body";
  if (typeof b.signedTransaction !== "string" || b.signedTransaction.length > 8000 || !B64.test(b.signedTransaction)) return "bad signed transaction";
  if (typeof b.requestId !== "string" || !b.requestId || b.requestId.length > 200) return "bad request id";
  if (typeof b.wallet !== "string" || !BASE58.test(b.wallet)) return "bad wallet";
  if (typeof b.mint !== "string" || !BASE58.test(b.mint)) return "bad mint";
  if (b.side !== "buy" && b.side !== "sell") return "bad side";
  if (typeof b.size !== "number" || !Number.isFinite(b.size) || b.size < 1 || b.size > 1_000_000) return "bad size";
  if (!/^\d{1,30}$/.test(String(b.inAmount)) || !/^\d{1,30}$/.test(String(b.outAmount))) return "bad amounts";
  return null;
}

/** Submit the wallet-signed Ultra transaction and record a receipt: quote vs actual fill vs FV.
 * Only transactions Jupiter actually submitted (it returns a signature) are recorded; rejected requests are not. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as Body | null;
  const bad = invalid(b);
  if (bad || !b) return NextResponse.json({ error: bad }, { status: 400 });
  const c = await mintCtx(b.mint);
  if (!c) return NextResponse.json({ error: "unknown token" }, { status: 404 });
  const r = await fetch(`${JUP}/ultra/v1/execute`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ signedTransaction: b.signedTransaction, requestId: b.requestId }),
    cache: "no-store",
  });
  const d = await r.json().catch(() => ({}));
  const quoted = price(c, b.side, Number(b.inAmount), Number(b.outAmount));
  const actIn = Number(d.inputAmountResult ?? d.totalInputAmount ?? 0);
  const actOut = Number(d.outputAmountResult ?? d.totalOutputAmount ?? 0);
  const actual = actIn && actOut ? price(c, b.side, actIn, actOut) : { px: null, cost_bps: null };
  const slip = quoted.px && actual.px ? (b.side === "buy" ? actual.px / quoted.px - 1 : 1 - actual.px / quoted.px) * 1e4 : null;
  if (!d.signature) {
    console.warn("ultra execute: not submitted", r.status, d.error ?? d.status);
    return NextResponse.json({ ...d, error: d.error ?? `Jupiter ${r.status}`, quoted }, { status: 502 });
  }
  try {
    await q(
      `insert into receipts (wallet, mint, underlying, side, size_usd, venue, router, request_id, in_amount, quoted_out, actual_in, actual_out,
         fee_bps, fv, fv_conf, quoted_px, actual_px, quoted_cost_bps, actual_cost_bps, slippage_bps, signature, status, error, raw)
       values ($1,$2,$3,$4,$5,'jupiter_ultra',$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)`,
      [b.wallet, b.mint, c.underlying ?? null, b.side, b.size, typeof b.router === "string" ? b.router.slice(0, 40) : null, b.requestId, b.inAmount, b.outAmount,
       actIn || null, actOut || null, typeof b.feeBps === "number" && Number.isFinite(b.feeBps) ? b.feeBps : null, c.fv ?? null, c.fv_conf ?? null, quoted.px, actual.px, quoted.cost_bps,
       actual.cost_bps, slip, d.signature ?? null, d.status ?? `http ${r.status}`, d.error ?? null, d],
    );
  } catch (e) {
    console.error("receipt insert failed", e);
  }
  return NextResponse.json({ ...d, quoted, actual, slippage_bps: slip }, { status: r.ok ? 200 : 502 });
}
