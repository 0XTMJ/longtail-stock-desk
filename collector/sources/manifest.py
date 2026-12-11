"""Manifest (Solana CLOB) order books via Manifest's public stats server (CoinGecko-format tickers / orderbook).

Manifest markets are permissionless, so one token can have several markets; we keep top of book for every
market whose base is a universe mint, and walk the book of the best USDC market per mint.
"""
from __future__ import annotations

from typing import Any

from common.http import Http

BASE = "https://mfx-stats-mainnet.fly.dev"
USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"


def f(v: Any) -> float | None:
    try:
        x = float(v)
        return x if x == x else None
    except (TypeError, ValueError):
        return None


async def tickers(http: Http) -> list[dict]:
    d = await http.get_json(f"{BASE}/tickers", limiter="manifest")
    out = []
    for t in d or []:
        out.append({"market": t.get("ticker_id"), "base_mint": t.get("base_currency"), "quote_mint": t.get("target_currency"),
                    "bid": f(t.get("bid")) or None, "ask": f(t.get("ask")) or None, "last": f(t.get("last_price")),
                    "base_vol": f(t.get("base_volume")), "quote_vol": f(t.get("target_volume"))})
    return out


def best_market(rows: list[dict]) -> dict | None:
    """Best USDC market for one base mint: two-sided and narrowest spread, then quote volume."""
    cands = [r for r in rows if r["quote_mint"] == USDC]
    if not cands:
        return None

    def key(r):
        two = bool(r["bid"] and r["ask"] and r["ask"] > r["bid"])
        spread = (r["ask"] - r["bid"]) / ((r["ask"] + r["bid"]) / 2) if two else 9e9
        return (0 if two else 1, spread, -(r["quote_vol"] or 0))
    return sorted(cands, key=key)[0]


async def orderbook(http: Http, market: str, depth: int = 50) -> tuple[list, list]:
    d = await http.get_json(f"{BASE}/orderbook", params={"ticker_id": market, "depth": depth}, limiter="manifest")
    bids = sorted(([f(p), f(q)] for p, q in d.get("bids") or [] if f(p) and f(q)), key=lambda x: -x[0])
    asks = sorted(([f(p), f(q)] for p, q in d.get("asks") or [] if f(p) and f(q)), key=lambda x: x[0])
    return bids, asks


def walk(levels: list, size_usd: float) -> dict:
    """Walk one side of a book for a USD notional. Returns average price, filled USD and levels used."""
    filled_usd = filled_qty = 0.0
    used = 0
    for px, qty in levels:
        if filled_usd >= size_usd:
            break
        take_usd = min(px * qty, size_usd - filled_usd)
        filled_usd += take_usd
        filled_qty += take_usd / px
        used += 1
    return {"avg_px": filled_usd / filled_qty if filled_qty else None, "filled_usd": filled_usd,
            "complete": filled_usd >= size_usd * 0.999, "levels": used}
