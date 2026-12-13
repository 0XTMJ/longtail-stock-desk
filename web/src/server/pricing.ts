import "server-only";
import { q1 } from "@/lib/db";

export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const JUP = process.env.JUPITER_BASE_URL ?? "https://lite-api.jup.ag";

export type MintCtx = {
  mint: string;
  underlying: string;
  token_symbol: string;
  decimals: number | null;
  effective_mult: number | null;
  usd_price: number | null;
  issuer_name: string | null;
  fv: number | null;
  fv_conf: string | null;
  fv_ts: string | null;
};

export async function mintCtx(mint: string): Promise<MintCtx | null> {
  return q1<MintCtx>(
    `select u.mint, u.underlying, u.token_symbol, u.issuer_name, mi.decimals, mi.effective_mult,
            (select usd_price from token_meta t where t.mint = u.mint order by ts desc limit 1) usd_price,
            f.fv, f.confidence fv_conf, f.ts fv_ts
     from universe u left join mint_info mi on mi.mint = u.mint
     left join lateral (select fv, confidence, ts from fv where fv.underlying = u.underlying order by ts desc limit 1) f on true
     where u.mint = $1`,
    [mint],
  );
}

/** UI amount = raw x multiplier / 10^decimals (Token-2022 scaled UI amount). Null when the mint state is unknown. */
export function uiScale(c: MintCtx): number | null {
  if (c.decimals == null || !c.effective_mult) return null;
  return c.effective_mult / 10 ** c.decimals;
}

/** Effective USD per UI token and cost vs FV (positive = worse than FV). */
export function price(c: MintCtx, side: "buy" | "sell", inAmount: number, outAmount: number) {
  const scale = uiScale(c);
  if (!scale || !inAmount || !outAmount) return { px: null, cost_bps: null };
  const usd = side === "buy" ? inAmount / 1e6 : outAmount / 1e6;
  const qty = side === "buy" ? outAmount * scale : inAmount * scale;
  const px = usd / qty;
  const ur = unitRatio(c.usd_price, c.fv, c.issuer_name);
  const fvUi = c.fv && ur ? c.fv * ur : null;
  const cost_bps =
    fvUi && c.fv_conf === "high" ? (side === "buy" ? (px / fvUi - 1) * 1e4 : (1 - px / fvUi) * 1e4) : null;
  return { px, cost_bps };
}

export const GRAM_PER_OZ = 31.1034768;

/** Issuers whose tokens are one share per UI token by design (after the scaled-UI multiplier). */
export const SHARE_ISSUERS = new Set(["xStocks", "Ondo Finance", "Backpack Securities"]);

/** UI tokens per underlying unit (same rule as collector/derive.py unit_ratio): verified against FV with Jupiter's
 *  price (1 for share tokens, 1/31.1 for gram-of-gold tokens); otherwise 1 for 1:1-by-design issuers; else null. */
export function unitRatio(uiPrice: number | null, fv: number | null, issuer?: string | null): number | null {
  if (uiPrice && fv) {
    const r = uiPrice / fv;
    if (r >= 0.85 && r <= 1.15) return 1;
    if (r * GRAM_PER_OZ >= 0.85 && r * GRAM_PER_OZ <= 1.15) return 1 / GRAM_PER_OZ;
  }
  if (fv && issuer && SHARE_ISSUERS.has(issuer)) return 1;
  return null;
}

export function sellAmountRaw(c: MintCtx, sizeUsd: number): number | null {
  const scale = uiScale(c);
  const p = c.fv ?? c.usd_price;
  if (!scale || !p) return null;
  return Math.floor(sizeUsd / p / scale);
}
