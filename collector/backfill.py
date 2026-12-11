"""Backfill reference prices from 1-minute perp candles, so FV (and LP markouts) exist before live collection began.

    python -m collector.backfill --start 2026-12-10T17:00:00Z --end 2026-12-11T16:04:00Z

Writes candle closes into ref_prices (extra.backfill = "candle_close") for Hyperliquid HIP-3 builder-dex markets and
Aster perps whose symbol maps to a universe underlying, registers the minutes in ref_minutes, and lets the fv task
compute those minutes like any other. Candles carry no book, so a backfilled minute uses closes, not mids: this is
stated on /method.
"""
from __future__ import annotations

import argparse
import asyncio
import datetime as dt
import logging
import re

from common.db import insert_many, j, open_pool
from collector import fv as F
from collector.main import make_http
from collector.sources import refs as R

log = logging.getLogger("backfill")
HL = "https://api.hyperliquid.xyz/info"


def _ts(ms: int) -> dt.datetime:
    return dt.datetime.fromtimestamp(ms / 1000, dt.timezone.utc).replace(second=0, microsecond=0)


async def run(start: dt.datetime, end: dt.datetime, sources: set[str], revise: bool) -> None:
    http = make_http()
    pool = await open_pool()
    async with pool.connection() as conn:
        unders = [r[0] for r in await (await conn.execute("select distinct underlying from universe")).fetchall()]
    wanted = set()
    for u in unders:
        wanted |= F.venue_symbols(u)
    s_ms, e_ms = int(start.timestamp() * 1000), int(end.timestamp() * 1000)
    rows: list[dict] = []

    # Hyperliquid HIP-3 builder dexes: markets that currently have a book (dead markets would only add collisions)
    dexs = [d["name"] for d in await http.post_json(HL, {"type": "perpDexs"}, limiter="hyperliquid") if d] \
        if "hyperliquid" in sources else []
    for dex in dexs:
        meta, ctxs = await http.post_json(HL, {"type": "metaAndAssetCtxs", "dex": dex}, limiter="hyperliquid")
        for a, c in zip(meta.get("universe", []), ctxs):
            sym = a["name"].split(":")[-1].upper()
            if sym not in wanted or a.get("isDelisted") or c.get("midPx") is None:
                continue
            try:
                candles = await http.post_json(HL, {"type": "candleSnapshot", "req": {"coin": a["name"], "interval": "1m",
                                                                                      "startTime": s_ms, "endTime": e_ms}},
                                               limiter="hyperliquid")
            except Exception as e:  # noqa: BLE001
                log.warning("hl candles %s failed: %s", a["name"], e)
                continue
            vol = R.f(c.get("dayNtlVlm"))
            for k in candles or []:
                rows.append(R.row(_ts(k["t"]), source="hyperliquid", venue=f"hl:{dex}", market=a["name"], symbol=sym,
                                  mid=R.f(k["c"]), volume_24h=vol, extra={"backfill": "candle_close"}))
    log.info("hyperliquid: %d candle rows", len(rows))

    # Aster (Binance-style klines), USDT and USD1 books
    n0 = len(rows)
    tick = {t["symbol"]: t for t in await http.get_json("https://fapi.asterdex.com/fapi/v1/ticker/24hr", limiter="aster")} \
        if "aster" in sources else {}
    for sym_full, t in tick.items():
        base = re.sub(r"(USDT|USD1)$", "", sym_full)
        if base == sym_full or base.upper() not in wanted:
            continue
        cur = s_ms
        while cur < e_ms:
            kl = await http.get_json("https://fapi.asterdex.com/fapi/v1/klines", limiter="aster",
                                     params={"symbol": sym_full, "interval": "1m", "startTime": cur, "endTime": e_ms, "limit": 1500})
            if not kl:
                break
            for k in kl:
                close = R.f(k[4])
                rows.append(R.row(_ts(k[0]), source="aster", venue="aster", market=sym_full, symbol=base.upper(),
                                  bid=close, ask=close, mid=close, volume_24h=R.f(t.get("quoteVolume")), extra={"backfill": "candle_close"}))
            cur = int(kl[-1][0]) + 60_000
            if len(kl) < 1500:
                break
    log.info("aster: %d candle rows", len(rows) - n0)

    # Pacifica (Solana perp DEX) klines
    n0 = len(rows)
    if "pacifica" in sources:
        prices = (await http.get_json("https://api.pacifica.fi/api/v1/info/prices", limiter="pacifica")).get("data") or []
        for m in prices:
            sym = (m.get("symbol") or "").upper()
            if sym not in wanted:
                continue
            cur = s_ms
            while cur < e_ms:
                nxt = min(e_ms, cur + 12 * 3600_000)
                d = await http.get_json("https://api.pacifica.fi/api/v1/kline", limiter="pacifica",
                                        params={"symbol": m["symbol"], "interval": "1m", "start_time": cur, "end_time": nxt})
                for k in d.get("data") or []:
                    rows.append(R.row(_ts(k["t"]), source="pacifica", venue="pacifica", market=m["symbol"], symbol=sym,
                                      mid=R.f(k["c"]), volume_24h=R.f(m.get("volume_24h")),
                                      extra={"backfill": "candle_close", "venue_ts": k["T"]}))
                cur = nxt
        log.info("pacifica: %d candle rows", len(rows) - n0)

    rows = [r for r in rows if start <= r["ts"] < end]
    await insert_many(pool, "ref_prices", R.COLS, [[r[c] if c != "extra" else j(r[c]) for c in R.COLS] for r in rows])
    minutes = sorted({r["ts"] for r in rows})
    await insert_many(pool, "ref_minutes", ["m"], [[m] for m in minutes], on_conflict="on conflict do nothing")
    log.info("inserted %d rows over %d minutes; the fv task will compute them", len(rows), len(minutes))
    if revise:  # minutes already computed: recompute them with the new rows
        from collector.derive import recompute_fv
        log.info("revised %d fv rows", await recompute_fv(pool, minutes))
    await http.aclose()


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--start", required=True)
    ap.add_argument("--end", required=True)
    ap.add_argument("--sources", default="hyperliquid,aster,pacifica")
    ap.add_argument("--revise", action="store_true", help="recompute already-computed FV minutes")
    a = ap.parse_args()
    logging.basicConfig(level="INFO", format="%(asctime)s %(levelname)s %(name)s %(message)s")
    p = lambda s: dt.datetime.fromisoformat(s.replace("Z", "+00:00"))  # noqa: E731
    asyncio.run(run(p(a.start), p(a.end), set(a.sources.split(",")), a.revise))
