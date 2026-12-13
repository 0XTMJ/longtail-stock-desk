"""Consensus fair value (FV) for each underlying from independent reference sources.

Public, simplified method (documented on /method):
  1. One price per independent source (venue). Perp DEX mids, issuer reference prices, CEX perps.
     A source without a live two-sided book, or whose venue timestamp is stale, is dropped.
  2. Collision filter: drop prices more than REF_ANCHOR_X away from the underlying's stock price (the Jupiter
     stockData reference, which never votes) -- a perp listing a crypto coin with the same ticker (F, C, ON, LIT,
     SUI...) -- then prices more than COLLISION_X away from the raw median of the rest (another asset sharing the
     ticker, or a dead market quoting an old price). The reference check catches the case where every voting
     source is the same wrong asset, which a median alone cannot.
  3. MAD filter: drop prices further than max(MAD_K x 1.4826 x MAD, MAD_FLOOR_BPS) from the median of survivors.
  4. Liquidity-weighted median of survivors (weight = log10(1 + 24h notional volume), at least 1).
  5. Confidence: "high" with >= MIN_SOURCES survivors, "low" with 1-2, "none" with 0.
     Costs in bps are only ever shown against a high-confidence FV.
Band = interquartile range of survivors in bps of FV (full range when fewer than 4 survivors).
"""
from __future__ import annotations

import datetime as dt
import math
from dataclasses import dataclass, field
from typing import Iterable
from zoneinfo import ZoneInfo

COLLISION_X = 1.5          # price outside [median / 1.5, median x 1.5] -> collision / dead market
REF_ANCHOR_X = 3.0         # price outside [stock ref / 3, stock ref x 3] -> different asset (wide: refs lag, pre-IPO marks are loose)
MAD_K = 5.0
MAD_FLOOR_BPS = 50.0
MIN_SOURCES = 3
STALE_S = 600              # venue timestamp older than this -> stale
ET = ZoneInfo("America/New_York")

# Venue tickers that differ from CoinGecko's RWA symbol (CoinGecko symbol -> extra venue tickers).
ALIASES: dict[str, set[str]] = {
    "ANT": {"ANTHROPIC"},
    "XAU": {"GOLD", "XAUT"},
    "XAG": {"SILVER"},
    "BRK.B": {"BRKB", "BRK-B", "BRK_B"},
    "OPENAI": {"OPENAI"},
}


# Stock tickers that every perp venue uses for a commodity (CL = WTI crude, BZ = Brent, NG = natural gas, HG = copper,
# SI = silver, GC = gold, PL = platinum, PA = palladium). A venue market with the bare ticker is never the stock
# (Colgate-Palmolive, Kanzhun, Planet Labs...), so these underlyings take no venue sources and get no FV.
COMMODITY_TICKERS = {"CL", "BZ", "NG", "HG", "SI", "GC", "PL", "PA"}


def venue_symbols(underlying: str) -> set[str]:
    u = (underlying or "").upper()
    if u in COMMODITY_TICKERS:
        return set(ALIASES.get(u, set()))
    return {u, u.replace(".", ""), u.replace(".", "-")} | ALIASES.get(u, set())


@dataclass
class SourcePx:
    source: str                 # independent source id, e.g. hl:xyz, aster, lighter, issuer:xstocks
    price: float
    weight: float = 1.0
    kind: str = "perp"          # perp / issuer / cex_perp / oracle
    detail: dict = field(default_factory=dict)


@dataclass
class FV:
    fv: float | None
    band_bps: float | None
    n_sources: int
    confidence: str
    sources: list[dict]


def session(ts: dt.datetime) -> str:
    """US equity session for a UTC timestamp: regular / extended / overnight / weekend (holidays not modelled)."""
    t = ts.astimezone(ET)
    wd, hm = t.weekday(), t.hour * 60 + t.minute
    if wd == 5 or (wd == 6 and hm < 20 * 60) or (wd == 4 and hm >= 20 * 60):
        return "weekend"
    if 9 * 60 + 30 <= hm < 16 * 60:
        return "regular"
    if 4 * 60 <= hm < 9 * 60 + 30 or 16 * 60 <= hm < 20 * 60:
        return "extended"
    return "overnight"


def _wmedian(vals: list[tuple[float, float]]) -> float:
    vals = sorted(vals)
    total = sum(w for _, w in vals)
    acc = 0.0
    for i, (v, w) in enumerate(vals):
        acc += w
        if acc > total / 2:
            return v
        if acc == total / 2:  # exactly half: average with the next value
            return (v + vals[i + 1][0]) / 2
    return vals[-1][0]


def _median(xs: list[float]) -> float:
    return _wmedian([(x, 1.0) for x in xs])


def _quantile(xs: list[float], q: float) -> float:
    s = sorted(xs)
    pos = (len(s) - 1) * q
    lo, hi = math.floor(pos), math.ceil(pos)
    return s[lo] + (s[hi] - s[lo]) * (pos - lo)


def consensus(prices: Iterable[SourcePx]) -> FV:
    """Sources of kind "reference" are reported (deviation from FV) but never vote."""
    prices = [p for p in prices if p.price and p.price > 0 and math.isfinite(p.price)]
    refs = [p for p in prices if p.kind == "reference"]
    prices = [p for p in prices if p.kind != "reference"]
    report = []
    anchor = _median([p.price for p in refs]) if refs else None
    if anchor:
        same = []
        for p in prices:
            r = p.price / anchor
            if r > REF_ANCHOR_X or r < 1 / REF_ANCHOR_X:
                report.append({"source": p.source, "price": p.price, "kind": p.kind, "kept": False, "reason": "collision",
                               "vs": "reference", "dev_bps": (r - 1) * 1e4})
            else:
                same.append(p)
        prices = same
    if not prices:
        for p in refs:
            report.append({"source": p.source, "price": p.price, "kind": p.kind, "kept": False, "reason": "reference_only"})
        return FV(None, None, 0, "none", report)
    med0 = _median([p.price for p in prices])
    kept = []
    for p in prices:
        r = p.price / med0
        if r > COLLISION_X or r < 1 / COLLISION_X:
            report.append({"source": p.source, "price": p.price, "kind": p.kind, "kept": False, "reason": "collision",
                           "dev_bps": (r - 1) * 1e4})
        else:
            kept.append(p)
    if kept:
        med1 = _median([p.price for p in kept])
        mad = _median([abs(p.price - med1) for p in kept])
        thr = max(MAD_K * 1.4826 * mad, med1 * MAD_FLOOR_BPS / 1e4)
        survivors = []
        for p in kept:
            if abs(p.price - med1) > thr:
                report.append({"source": p.source, "price": p.price, "kind": p.kind, "kept": False, "reason": "mad_outlier",
                               "dev_bps": (p.price / med1 - 1) * 1e4})
            else:
                survivors.append(p)
        kept = survivors
    if not kept:
        for p in refs:
            report.append({"source": p.source, "price": p.price, "kind": p.kind, "kept": False, "reason": "reference_only"})
        return FV(None, None, 0, "none", report)
    fv = _wmedian([(p.price, max(p.weight, 1e-9)) for p in kept])
    xs = [p.price for p in kept]
    band = ((_quantile(xs, 0.75) - _quantile(xs, 0.25)) if len(xs) >= 4 else (max(xs) - min(xs))) / fv * 1e4
    for p in kept:
        report.append({"source": p.source, "price": p.price, "kind": p.kind, "kept": True, "weight": p.weight,
                       "dev_bps": (p.price / fv - 1) * 1e4, **({"detail": p.detail} if p.detail else {})})
    for p in refs:
        report.append({"source": p.source, "price": p.price, "kind": p.kind, "kept": False, "reason": "reference_only",
                       "dev_bps": (p.price / fv - 1) * 1e4})
    n = len(kept)
    return FV(fv, band, n, "high" if n >= MIN_SOURCES else "low", report)


def _w(vol: float | None) -> float:
    return max(1.0, math.log10(1 + (vol or 0)))


def _fresh(venue_ts: dt.datetime | None, ts: dt.datetime) -> bool:
    return venue_ts is None or abs((ts - venue_ts).total_seconds()) <= STALE_S


def sources_from_refs(rows: list[dict], ts: dt.datetime) -> list[SourcePx]:
    """Turn the ref_prices rows of one poll (for one underlying) into one price per independent source.

    Per venue: Hyperliquid HIP-3 dex -> book mid (dropped when the market has no book);
    Aster -> mid of bid/ask (median across its USDT/USD1 books); Lighter -> mark; Pacifica -> mid;
    Ostium -> mid only while its market is open; CoinGecko CEX perps -> last price per exchange.
    """
    by_src: dict[str, list[tuple[float, float, dict]]] = {}
    for r in rows:
        src, venue, extra = r["source"], r["venue"], r.get("extra") or {}
        px = None
        if src == "hyperliquid":
            if extra.get("delisted"):
                continue
            px = r.get("mid")
            key = venue
        elif src == "aster":
            if r.get("bid") and r.get("ask"):
                px = (r["bid"] + r["ask"]) / 2
            key = "aster"
        elif src == "lighter":
            if venue != "lighter":
                continue
            px = r.get("mark") or r.get("last")
            key = "lighter"
        elif src == "pacifica":
            vts = extra.get("venue_ts")
            vdt = dt.datetime.fromtimestamp(vts / 1000, dt.timezone.utc) if isinstance(vts, (int, float)) else None
            if not _fresh(vdt, ts):
                continue
            px = r.get("mid") or r.get("mark")
            key = "pacifica"
        elif src == "ostium":
            if extra.get("is_market_open") is False:
                continue
            vts = extra.get("venue_ts_ms")
            vdt = dt.datetime.fromtimestamp(int(vts) / 1000, dt.timezone.utc) if vts else None
            if not _fresh(vdt, ts):
                continue
            px = r.get("mid")
            key = "ostium"
        elif src == "coingecko_deriv":
            # CoinGecko derivatives tickers are 5-minute snapshots: only a print traded within this minute counts.
            lt = extra.get("last_traded_at")
            if not isinstance(lt, (int, float)) or not (-90 <= lt - ts.timestamp() < 60):
                continue
            px = r.get("last")
            key = "cex_perps"
        elif src == "pyth":
            px = r.get("mid")
            key = "pyth"
        else:
            continue
        if px and px > 0:
            by_src.setdefault(key, []).append((px, r.get("volume_24h") or 0, {"market": r.get("market"), "venue": r.get("venue")}))
    out = []
    for key, vals in by_src.items():
        vol = sum(v[1] for v in vals)
        if key == "cex_perps":
            # every CEX perp listing the RWA (CoinGecko derivatives) folded into one source: they share index
            # providers and arbitrage desks, so they are not independent of each other. Volume-weighted median.
            px = _wmedian([(v[0], max(v[1], 1.0)) for v in vals])
            venues = sorted(vals, key=lambda v: -v[1])
            out.append(SourcePx("cex_perps", px, _w(vol), "cex_perp",
                                {"exchanges": len(vals), "vol_24h": vol,
                                 "top": [{"venue": v[2]["venue"], "price": v[0], "vol": v[1]} for v in venues[:8]]}))
            continue
        px = _median([v[0] for v in vals])
        kind = "oracle" if key in ("pyth", "ostium") else "perp"
        out.append(SourcePx(key, px, _w(vol), kind, {"markets": [v[2]["market"] for v in vals], "vol_24h": vol}))
    return out


def issuer_sources(meta_rows: list[dict], ts: dt.datetime) -> list[SourcePx]:
    """The underlying stock price Jupiter attaches to tokenized stocks (stockData). It is one feed shared by every
    issuer's token (xStocks, Ondo and Backpack tokens all carry the same number), and it lags the perp consensus,
    so it is reported as a reference (deviation shown) but never votes in the FV."""
    px = [float(m["stock_price"]) for m in meta_rows if m.get("stock_price")]
    if not px:
        return []
    return [SourcePx("ref:jupiter_stock", _median(px), 0.0, "reference",
                     {"issuers": sorted({m.get("stock_source") for m in meta_rows if m.get("stock_source")})})]
