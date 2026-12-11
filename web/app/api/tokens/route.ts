import { NextResponse } from "next/server";
import { searchTokens } from "@/lib/queries";

export async function GET(req: Request) {
  const qs = new URL(req.url).searchParams.get("q") ?? "";
  const rows = await searchTokens(qs.slice(0, 40), 30);
  return NextResponse.json(rows.map((r) => ({ mint: r.mint, symbol: r.token_symbol, underlying: r.underlying, name: r.name, issuer: r.issuer_name, tier: r.tier })));
}
