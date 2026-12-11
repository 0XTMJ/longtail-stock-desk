"""Reference-price sources: perp DEXs, oracles. Each returns a list of normalised row dicts.

All endpoints are public and keyless. One or two calls per source covers every market.
"""
from __future__ import annotations

import datetime as dt
import logging
import re
from typing import Any

from common.http import Http

log = logging.getLogger("refs")

COLS = ["ts", "source", "venue", "market", "symbol", "bid", "ask", "mid", "mark", "oracle", "index_px", "last",
        "funding", "open_interest", "volume_24h", "extra"]


def f(v: Any) -> float | None:
    try:
        x = float(v)
        return x if x == x else None
    except (TypeError, ValueError):
        return None


def row(ts, **kw) -> dict:
    r = {c: None for c in COLS}
    r["ts"] = ts
    r.update(kw)
    return r


def now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


# --- Hyperliquid HIP-3 builder DEXs (xyz, para, io, cash, km, flx, mkts, ...) ---------------------
HL = "https://api.hyperliquid.xyz/info"


async def hyperliquid(http: Http) -> list[dict]:
    ts = now()
    dexs = await http.post_json(HL, {"type": "perpDexs"}, limiter="hyperliquid")
    rows = []
    for d in dexs:
        if not d:  # first entry is the main (crypto) dex
            continue
        name = d["name"]
        try:
            meta, ctxs = await http.post_json(HL, {"type": "metaAndAssetCtxs", "dex": name}, limiter="hyperliquid")
        except Exception as e:  # noqa: BLE001
            log.warning("hl dex %s failed: %s", name, e)
            continue
        for a, c in zip(meta.get("universe", []), ctxs):
            full = a["name"]
            mark = f(c.get("markPx"))
            oi = f(c.get("openInterest"))
            impact = c.get("impactPxs") or [None, None]
            rows.append(row(ts, source="hyperliquid", venue=f"hl:{name}", market=full, symbol=full.split(":")[-1].upper(),
                            mid=f(c.get("midPx")), mark=mark, oracle=f(c.get("oraclePx")), funding=f(c.get("funding")),
                            open_interest=(oi * mark) if (oi is not None and mark) else None,
                            volume_24h=f(c.get("dayNtlVlm")),
                            extra={"impact_bid": f(impact[0]), "impact_ask": f(impact[1]), "premium": f(c.get("premium")),
                                   "prev_day_px": f(c.get("prevDayPx")), "delisted": a.get("isDelisted")}))
    return rows


# --- Lighter -------------------------------------------------------------------------------------
async def lighter(http: Http) -> list[dict]:
    ts = now()
    d = await http.get_json("https://mainnet.zklighter.elliot.ai/api/v1/orderBookDetails", limiter="lighter")
    rows = []
    for kind in ("order_book_details", "spot_order_book_details"):
        for m in d.get(kind) or []:
            if m.get("status") != "active":
                continue
            sym = (m.get("symbol") or "").upper()
            rows.append(row(ts, source="lighter", venue="lighter" if kind.startswith("order") else "lighter_spot",
                            market=f"{m.get('market_id')}:{sym}", symbol=sym.split("/")[0],
                            mark=f(m.get("mark_price")), index_px=f(m.get("index_price")),
                            last=f(m.get("last_trade_price")) or None,
                            open_interest=f(m.get("open_interest")), volume_24h=f(m.get("daily_quote_token_volume")),
                            extra={k: m.get(k) for k in ("market_type", "is_frozen", "market_deployer",
                                                         "daily_price_change", "daily_base_token_volume")}))
    return rows


# --- Aster (Binance-style futures API) -----------------------------------------------------------
async def aster(http: Http) -> list[dict]:
    ts = now()
    base = "https://fapi.asterdex.com/fapi/v1"
    prem = await http.get_json(f"{base}/premiumIndex", limiter="aster")
    book = await http.get_json(f"{base}/ticker/bookTicker", limiter="aster")
    tick = await http.get_json(f"{base}/ticker/24hr", limiter="aster")
    bk = {b["symbol"]: b for b in book}
    tk = {t["symbol"]: t for t in tick}
    rows = []
    for p in prem:
        s = p["symbol"]
        b, t = bk.get(s, {}), tk.get(s, {})
        bid, ask = f(b.get("bidPrice")), f(b.get("askPrice"))
        base_sym = re.sub(r"(USDT|USDC|USD1|USD)$", "", s)
        rows.append(row(ts, source="aster", venue="aster", market=s, symbol=base_sym.upper(), bid=bid, ask=ask,
                        mid=(bid + ask) / 2 if bid and ask else None, mark=f(p.get("markPrice")),
                        index_px=f(p.get("indexPrice")), last=f(t.get("lastPrice")),
                        funding=f(p.get("lastFundingRate")), volume_24h=f(t.get("quoteVolume")),
                        extra={"bid_qty": f(b.get("bidQty")), "ask_qty": f(b.get("askQty")),
                               "next_funding": p.get("nextFundingTime")}))
    return rows


# --- Pacifica (Solana perp DEX) ------------------------------------------------------------------
async def pacifica(http: Http) -> list[dict]:
    ts = now()
    d = await http.get_json("https://api.pacifica.fi/api/v1/info/prices", limiter="pacifica")
    rows = []
    for m in d.get("data") or []:
        mark = f(m.get("mark"))
        oi = f(m.get("open_interest"))
        rows.append(row(ts, source="pacifica", venue="pacifica", market=m.get("symbol"), symbol=(m.get("symbol") or "").upper(),
                        mid=f(m.get("mid")), mark=mark, oracle=f(m.get("oracle")), funding=f(m.get("funding")),
                        open_interest=(oi * mark) if (oi is not None and mark) else None,
                        volume_24h=f(m.get("volume_24h")),
                        extra={"next_funding": f(m.get("next_funding")), "yesterday_price": f(m.get("yesterday_price")),
                               "venue_ts": m.get("timestamp")}))
    return rows


# --- Ostium (oracle feed for its RWA perps) ------------------------------------------------------
async def ostium(http: Http) -> list[dict]:
    ts = now()
    d = await http.get_json("https://metadata-backend.ostium.io/PricePublish/latest-prices", limiter="ostium")
    rows = []
    for m in d or []:
        frm, to = m.get("from"), m.get("to")
        rows.append(row(ts, source="ostium", venue="ostium", market=f"{frm}/{to}", symbol=(frm or "").upper(),
                        bid=f(m.get("bid")), ask=f(m.get("ask")), mid=f(m.get("mid")),
                        extra={"quote": to, "is_market_open": m.get("isMarketOpen"),
                               "is_day_trading_closed": m.get("isDayTradingClosed"),
                               "venue_ts_ms": m.get("timestampMs")}))
    return rows


# --- Pyth (Hermes) US equity feeds ---------------------------------------------------------------
HERMES = "https://hermes.pyth.network"
_pyth_feeds: dict[str, str] = {}   # id -> symbol
_pyth_loaded: float = 0.0


async def _pyth_discover(http: Http) -> None:
    global _pyth_feeds, _pyth_loaded
    import time
    if _pyth_feeds and time.time() - _pyth_loaded < 6 * 3600:
        return
    feeds = await http.get_json(f"{HERMES}/v2/price_feeds", params={"asset_type": "equity"}, limiter="pyth")
    _pyth_feeds = {x["id"]: x["attributes"].get("symbol", "") for x in feeds
                   if x.get("attributes", {}).get("symbol", "").startswith("Equity.US.")}
    _pyth_loaded = time.time()
    log.info("pyth: %d US equity feeds", len(_pyth_feeds))


_pyth_disabled_until: float = 0.0


async def pyth(http: Http) -> list[dict]:
    """Hermes public endpoint returned 401 for US equity feeds on 2026-12-12 (equity data appears to need a key).
    Optional source: set PYTH_HERMES_URL / PYTH_API_KEY if we get access; on 401 we back off for 6 h."""
    global _pyth_disabled_until
    import os
    import time
    if time.time() < _pyth_disabled_until:
        return []
    await _pyth_discover(http)
    ts = now()
    ids = list(_pyth_feeds)
    base = os.getenv("PYTH_HERMES_URL", HERMES).rstrip("/")
    headers = {"x-api-key": os.environ["PYTH_API_KEY"]} if os.getenv("PYTH_API_KEY") else {}
    rows = []
    for i in range(0, len(ids), 80):
        chunk = ids[i:i + 80]
        params = [("ids[]", x) for x in chunk] + [("parsed", "true")]
        resp = await http.request("GET", f"{base}/v2/updates/price/latest", params=params, headers=headers, limiter="pyth")
        if resp.status_code in (401, 403):
            _pyth_disabled_until = time.time() + 6 * 3600
            log.warning("pyth: %s for equity feeds; disabled for 6h (needs key)", resp.status_code)
            return rows
        resp.raise_for_status()
        d = resp.json()
        for p in d.get("parsed") or []:
            fid = "0x" + p["id"] if not p["id"].startswith("0x") else p["id"]
            sym_full = _pyth_feeds.get(p["id"]) or _pyth_feeds.get(fid) or ""
            px = p.get("price") or {}
            expo = int(px.get("expo", 0))
            price = f(px.get("price"))
            conf = f(px.get("conf"))
            scale = 10 ** expo
            base = sym_full.replace("Equity.US.", "").split("/")[0]
            session = sym_full.split("/USD")[-1].lstrip(".") or "REG"
            rows.append(row(ts, source="pyth", venue="pyth", market=sym_full, symbol=base.upper(),
                            mid=price * scale if price is not None else None,
                            extra={"conf": conf * scale if conf is not None else None,
                                   "publish_time": px.get("publish_time"), "session": session}))
    return rows


SOURCES = {
    "hyperliquid": hyperliquid,
    "lighter": lighter,
    "aster": aster,
    "pacifica": pacifica,
    "ostium": ostium,
    "pyth": pyth,
}
