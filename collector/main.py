"""longtail-stock-desk collector.

Tasks (all append-only into Postgres):
  universe   daily     CoinGecko RWAs -> Solana tokens, tiers A (top N), B (next M), C (every other Solana token)
  mints      hourly    Solana RPC: Token-2022 decimals + scaled-UI multiplier in force (never assumed 1.0)
  pools      15 min    CoinGecko onchain pools per mint (tier A hourly, B 4-hourly, C daily)
  trades     60 s      CoinGecko onchain trades for active pools, adaptive cadence so no trade is missed
  manifest   10 min    Manifest top of book for every universe market + book walks for the best USDC market
  meta       5 min     Jupiter price v3: price, decimals, liquidity, underlying stock price, multiplier
  refs       60 s      perp DEX / oracle reference prices (Hyperliquid HIP-3, Lighter, Aster, Pacifica, Ostium, Pyth)
  quotes     10 min    Jupiter Metis + Ultra (JupiterZ RFQ) quote ladder for tier A
  quotes_b   60 min    same for tier B (3 sizes)
  quotes_c   30 min    tier C, the long tail (2 sizes): resumable sweep, each mint re-quoted every 11 h
  dart       10 min    Titan DART quotes for supported stock pairs
  titan      10 min    Titan Gateway quotes (only when TITAN_API_KEY is set; RFQ providers need enabling by Titan)
  cg_derivs  10 min    CoinGecko derivatives tickers linked to RWAs (only with a CoinGecko Pro key)
  fv         60 s      consensus fair value per underlying per minute (collector/fv.py)
  quote_costs 2 min    every quote priced against FV

Run: python -m collector.main          (needs DATABASE_URL)
     python -m collector.main --dry-run (no DB: hits each source once and prints counts)
"""
from __future__ import annotations

import argparse
import asyncio
import datetime as dt
import logging
import os
import pathlib
import time

from common.coingecko import CoinGecko, solana_tokens
from common.db import insert_many, j, migrate, open_pool
from common.http import Http
from common.jupiter_meta import token_meta
from common.runner import every
from collector import derive as D
from collector.sources import manifest as MF
from collector.sources import onchain as OC
from collector.sources import quotes as Q
from collector.sources import refs as R

log = logging.getLogger("collector")
ROOT = pathlib.Path(__file__).resolve().parents[1]

SIZES = [float(x) for x in os.getenv("QUOTE_SIZES", "1000,25000,100000,250000").split(",")]
TIER_A_N = int(os.getenv("TIER_A_UNDERLYINGS", "12"))
TIER_B_N = int(os.getenv("TIER_B_UNDERLYINGS", "40"))
QUOTE_PUBKEY = os.getenv("QUOTE_PUBKEY", "").strip()
DART_EXTRA = {s.strip().upper() for s in os.getenv("DART_EXTRA_SYMBOLS", "SPCX,MU").split(",") if s.strip()}

_extra_meta_mints: set[str] = set()   # DART pair mints outside the universe


def make_http() -> Http:
    http = Http(os.getenv("HTTP_USER_AGENT", "longtail-stock-desk/0.1 (hackathon research collector)"))
    http.limit("jupiter", float(os.getenv("JUP_RPS", "0.9")))
    http.limit("jupiter_ultra", float(os.getenv("JUP_ULTRA_RPS", os.getenv("JUP_RPS", "0.9"))))
    http.limit("manifest", float(os.getenv("MANIFEST_RPS", "2")))
    http.limit("rpc", float(os.getenv("RPC_RPS", "2")))
    http.limit("titan_dart", float(os.getenv("DART_RPS", "0.8")))
    http.limit("titan", float(os.getenv("TITAN_RPS", "0.9")))
    http.limit("meteora", float(os.getenv("METEORA_RPS", "2")))
    for k in ("hyperliquid", "lighter", "aster", "pacifica", "ostium", "pyth"):
        http.limit(k, float(os.getenv(f"{k.upper()}_RPS", "2")))
    return http


# --------------------------------------------------------------------------------------------- universe
async def task_universe(pool, http: Http, cg: CoinGecko) -> tuple[int, dict]:
    """Every CoinGecko RWA with a Solana token, ranked by tokenized 24h volume: A = top N underlyings,
    B = next M, C = the rest (the long tail). Upserts as it goes so a slow keyless run is still useful."""
    markets = await cg.rwas_markets_all()
    by_vol = sorted(markets, key=lambda m: -((m.get("tokenized_market_data") or {}).get("total_volume") or 0))
    fresh_h = float(os.getenv("UNIVERSE_FRESH_H", "72"))
    async with pool.connection() as conn:
        seen = dict(await (await conn.execute(
            "select rwa_id, has_solana from rwa_seen where checked_at > now() - %s * interval '1 hour'", (fresh_h,))).fetchall())
        cur = await conn.execute("select rwa_id, mint, underlying, name, asset_type, token_id, token_symbol, issuer_id, issuer_name "
                                 "from universe")
        known: dict[str, list] = {}
        for r in await cur.fetchall():
            known.setdefault(r[0], []).append(r)
    n_a = n_b = n_c = calls = n_rows = 0
    rows: list = []
    for rank, m in enumerate(by_vol, 1):
        tier = "A" if n_a < TIER_A_N else ("B" if n_b < TIER_B_N else "C")
        tm = m.get("tokenized_market_data") or {}
        if m["id"] in seen:  # checked recently: re-tier from stored rows without another detail call
            if not seen[m["id"]] or m["id"] not in known:
                continue
            for r in known[m["id"]]:
                rows.append((r[1], r[0], r[2], r[3], r[4], r[5], r[6], r[7], r[8], tier, tm.get("market_cap"),
                             tm.get("total_volume"), None, None, rank, tm.get("current_price")))
            n_a, n_b, n_c = n_a + (tier == "A"), n_b + (tier == "B"), n_c + (tier == "C")
            if len(rows) >= 50:
                await _upsert_universe(pool, rows)
                n_rows += len(rows)
                rows = []
            continue
        try:
            detail = await cg.rwa(m["id"])
        except Exception as e:  # noqa: BLE001
            log.warning("universe: rwa %s failed: %s", m.get("id"), e)
            continue
        calls += 1
        toks = solana_tokens(detail, m)
        async with pool.connection() as conn:
            await conn.execute("insert into rwa_seen (rwa_id, has_solana) values (%s, %s) on conflict (rwa_id) do update "
                               "set has_solana = excluded.has_solana, checked_at = now()", (m["id"], bool(toks)))
        if not toks:
            continue
        pm = detail.get("perps_market_data") or {}
        for t in toks:
            rows.append((t["mint"], t["rwa_id"], t["underlying"], t["name"], t["asset_type"], t["token_id"],
                         t["token_symbol"], t["issuer_id"], t["issuer_name"], tier, tm.get("market_cap"),
                         tm.get("total_volume"), pm.get("volume_24h"), pm.get("open_interest_24h"), rank,
                         tm.get("current_price")))
        n_a, n_b, n_c = n_a + (tier == "A"), n_b + (tier == "B"), n_c + (tier == "C")
        if len(rows) >= 10 or (tier == "A" and n_a == TIER_A_N):
            await _upsert_universe(pool, rows)
            n_rows += len(rows)
            rows = []
    await _upsert_universe(pool, rows)
    n_rows += len(rows)
    return n_rows, {"markets": len(markets), "detail_calls": calls, "tier_a": n_a, "tier_b": n_b, "tier_c": n_c,
                    "cg_tier": cg.tier}


async def _upsert_universe(pool, rows) -> None:
    if not rows:
        return
    sql = """insert into universe (mint, rwa_id, underlying, name, asset_type, token_id, token_symbol, issuer_id,
                                   issuer_name, tier, tok_mcap, tok_vol, perp_vol, perp_oi, rank_vol, cg_price, updated_at)
             values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s, now())
             on conflict (mint) do update set rwa_id=excluded.rwa_id, underlying=excluded.underlying, name=excluded.name,
               asset_type=excluded.asset_type, token_id=excluded.token_id, token_symbol=excluded.token_symbol,
               issuer_id=excluded.issuer_id, issuer_name=excluded.issuer_name, tier=excluded.tier,
               tok_mcap=excluded.tok_mcap, tok_vol=excluded.tok_vol, perp_vol=coalesce(excluded.perp_vol, universe.perp_vol),
               perp_oi=coalesce(excluded.perp_oi, universe.perp_oi), rank_vol=excluded.rank_vol, cg_price=excluded.cg_price, updated_at=now()"""
    async with pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.executemany(sql, rows)


async def universe_rows(pool, tiers=("A",)) -> list[dict]:
    async with pool.connection() as conn:
        cur = await conn.execute("select mint, underlying, issuer_name, tier from universe where tier = any(%s)", (list(tiers),))
        return [dict(zip(("mint", "underlying", "issuer", "tier"), r)) for r in await cur.fetchall()]


async def latest_meta(pool, mints: list[str]) -> dict[str, dict]:
    """Jupiter price + decimals, with the onchain Token-2022 multiplier in force (mint_info) when known."""
    async with pool.connection() as conn:
        cur = await conn.execute("""select distinct on (t.mint) t.mint, t.usd_price, coalesce(mi.decimals, t.decimals),
                                           coalesce(mi.effective_mult, t.multiplier)
                                    from token_meta t left join mint_info mi on mi.mint = t.mint
                                    where t.mint = any(%s) and t.ts > now() - interval '1 hour' order by t.mint, t.ts desc""", (mints,))
        return {r[0]: {"usd_price": r[1], "decimals": r[2], "multiplier": r[3]} for r in await cur.fetchall()}


# --------------------------------------------------------------------------------------------- meta / refs
async def task_meta(pool, http: Http) -> int:
    mints = [r["mint"] for r in await universe_rows(pool, ("A", "B", "C"))] + sorted(_extra_meta_mints)
    meta = await token_meta(http, list(dict.fromkeys(mints)))
    rows = [(m, v["usd_price"], v["decimals"], v["liquidity"], v["stock_price"], v["stock_source"], v["multiplier"],
             v["new_multiplier"], j(v["raw"])) for m, v in meta.items()]
    return await insert_many(pool, "token_meta", ["mint", "usd_price", "decimals", "liquidity", "stock_price",
                                                  "stock_source", "multiplier", "new_multiplier", "raw"], rows)


async def task_refs(pool, http: Http) -> tuple[int, dict]:
    results = await asyncio.gather(*(fn(http) for fn in R.SOURCES.values()), return_exceptions=True)
    total, per = 0, {}
    minutes: set = set()
    for name, res in zip(R.SOURCES, results):
        if isinstance(res, Exception):
            log.warning("ref source %s failed: %s", name, res)
            per[name] = f"ERR {type(res).__name__}"
            continue
        rows = [[r[c] if c != "extra" else j(r[c]) for c in R.COLS] for r in res]
        per[name] = await insert_many(pool, "ref_prices", R.COLS, rows)
        total += per[name]
        minutes.update(r["ts"].replace(second=0, microsecond=0) for r in res)
    try:
        if minutes:
            await insert_many(pool, "ref_minutes", ["m"], [[m] for m in minutes], on_conflict="on conflict do nothing")
        per["fv"] = (await D.task_fv(pool, max_minutes=5, include_current=True))[0]
    except Exception as e:  # noqa: BLE001
        log.warning("fv after refs failed: %s", e)
    return total, per


# --------------------------------------------------------------------------------------------- quotes
def ladder(cycle_id: str, tok: dict, meta: dict | None, sizes: list[float] | None = None) -> list[dict]:
    """Buy USDC->token and sell token->USDC at each USD size. Sell amounts use price / onchain multiplier
    (UI amount = raw x multiplier / 10^decimals); they only set the size, costs are measured later against FV."""
    out = []
    for size in sizes or SIZES:
        out.append({"cycle_id": cycle_id, "mint": tok["mint"], "underlying": tok.get("underlying"), "issuer": tok.get("issuer"),
                    "side": "buy", "size_usd": size, "in_mint": Q.USDC, "out_mint": tok["mint"], "in_amount": int(size * 1e6)})
        if meta and meta.get("usd_price") and meta.get("decimals") is not None:
            raw = int(size / meta["usd_price"] / (meta.get("multiplier") or 1.0) * 10 ** int(meta["decimals"]))
            out.append({"cycle_id": cycle_id, "mint": tok["mint"], "underlying": tok.get("underlying"), "issuer": tok.get("issuer"),
                        "side": "sell", "size_usd": size, "in_mint": tok["mint"], "out_mint": Q.USDC, "in_amount": raw})
    return out


async def _store_quotes(pool, rows: list[dict]) -> int:
    cols = Q.COLS
    return await insert_many(pool, "quotes", cols, [[(j(r[c]) if c in ("route", "raw") else r[c]) for c in cols] for r in rows])


_metis_untradable: dict[str, float] = {}   # mint -> until (Metis says "not tradable": skip for 6 h)


async def task_quotes(pool, http: Http, tiers=("A",), sizes: list[float] | None = None, tag: str = "jup",
                      fresh_s: float = 0) -> tuple[int, dict]:
    """Quote ladder for the given tiers. With fresh_s, mints already quoted within fresh_s seconds are skipped, so a
    long sweep (tier C takes hours) resumes after a restart instead of starting over."""
    toks = await universe_rows(pool, tiers)
    if fresh_s:
        async with pool.connection() as conn:
            recent = {r[0] for r in await (await conn.execute(
                "select distinct mint from quotes where ts > now() - %s * interval '1 second' and venue = 'jupiter_ultra'",
                (fresh_s,))).fetchall()}
        toks = [t for t in toks if t["mint"] not in recent]
    meta = await latest_meta(pool, [t["mint"] for t in toks])
    cycle = f"{tag}-" + dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M")
    n, errs, skipped = 0, 0, 0
    for tok in toks:
        batch = []
        for ctx in ladder(cycle, tok, meta.get(tok["mint"]), sizes):
            for fn in (Q.jupiter_metis, Q.jupiter_ultra):
                if fn is Q.jupiter_metis and _metis_untradable.get(tok["mint"], 0) > time.time():
                    skipped += 1
                    continue
                try:
                    r = await fn(http, ctx)
                    batch.append(r)
                    if fn is Q.jupiter_metis and "not tradable" in (r.get("error") or ""):
                        _metis_untradable[tok["mint"]] = time.time() + 6 * 3600
                except Exception as e:  # noqa: BLE001
                    errs += 1
                    log.warning("quote %s %s failed: %s", fn.__name__, tok["mint"], e)
        n += await _store_quotes(pool, batch)
    return n, {"tokens": len(toks), "errors": errs, "metis_skipped": skipped, "cycle": cycle}


_dart_markets: list[dict] = []
_dart_loaded = 0.0


async def task_dart(pool, http: Http) -> tuple[int, dict]:
    global _dart_markets, _dart_loaded
    if not QUOTE_PUBKEY:
        return 0, {"skipped": "QUOTE_PUBKEY not set"}
    if not _dart_markets or time.time() - _dart_loaded > 6 * 3600:
        _dart_markets = (await http.get_json("https://api.titan.exchange/dart/markets", limiter="titan_dart")).get("markets", [])
        _dart_loaded = time.time()
    uni = {t["mint"]: t for t in await universe_rows(pool, ("A", "B", "C"))}
    pairs = []
    for m in _dart_markets:
        a, b, name = m.get("tokenA"), m.get("tokenB"), (m.get("name") or "")
        if b != Q.USDC:
            continue
        sym = name.split("/")[0].upper()
        if a in uni or sym in DART_EXTRA:
            pairs.append(uni.get(a) or {"mint": a, "underlying": sym, "issuer": None})
            _extra_meta_mints.add(a)
    meta = await latest_meta(pool, [p["mint"] for p in pairs])
    cycle = "dart-" + dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M")
    rows = []
    for tok in pairs:
        for ctx in ladder(cycle, tok, meta.get(tok["mint"])):
            try:
                rows.append(await Q.titan_dart(http, ctx, QUOTE_PUBKEY))
            except Exception as e:  # noqa: BLE001
                log.warning("dart %s failed: %s", tok["mint"], e)
    return await _store_quotes(pool, rows), {"pairs": [p["underlying"] for p in pairs]}


async def task_titan(pool, http: Http) -> tuple[int, dict]:
    if not os.getenv("TITAN_API_KEY") or not QUOTE_PUBKEY:
        return 0, {"skipped": "TITAN_API_KEY or QUOTE_PUBKEY not set"}
    toks = await universe_rows(pool, ("A",))
    meta = await latest_meta(pool, [t["mint"] for t in toks])
    cycle = "titan-" + dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M")
    n = 0
    for tok in toks:
        batch = []
        for ctx in ladder(cycle, tok, meta.get(tok["mint"])):
            try:
                batch += await Q.titan_gateway(http, ctx, QUOTE_PUBKEY)
            except Exception as e:  # noqa: BLE001
                log.warning("titan %s failed: %s", tok["mint"], e)
        n += await _store_quotes(pool, batch)
    return n, {"tokens": len(toks), "cycle": cycle}


_derivs_full_at = 0.0


async def task_cg_derivs(pool, http: Http, cg: CoinGecko) -> tuple[int, dict]:
    if not cg.is_paid:
        return 0, {"skipped": "needs CoinGecko Pro/Analyst key"}
    global _derivs_full_at
    ts = R.now()
    full = time.time() - _derivs_full_at > float(os.getenv("CG_DERIVS_FULL_EVERY_S", "21600"))
    # pages are roughly volume-sorted: the top pages every run, every page (~125) once an hour for long-tail coverage
    tickers = await cg.derivatives(max_pages=200 if full else int(os.getenv("CG_DERIVS_PAGES", "10")))
    if full:
        _derivs_full_at = time.time()
    async with pool.connection() as conn:
        rwa2u = dict(await (await conn.execute("select distinct rwa_id, underlying from universe")).fetchall())
    rows = []
    for t in tickers:
        if not t.get("rwa_id") or "hyperliquid" in (t.get("market") or "").lower():
            continue  # Hyperliquid is collected directly (refs), so it would be double counted
        sym = rwa2u.get(t["rwa_id"]) or (t.get("index_id") or "").upper()
        rows.append(R.row(ts, source="coingecko_deriv", venue=t.get("market"), market=t.get("symbol"),
                          symbol=sym, last=R.f(t.get("price")), index_px=R.f(t.get("index")),
                          funding=R.f(t.get("funding_rate")), open_interest=R.f(t.get("open_interest")),
                          volume_24h=R.f(t.get("volume_24h")),
                          extra={"rwa_id": t.get("rwa_id"), "basis": R.f(t.get("basis")), "spread": R.f(t.get("spread")),
                                 "contract_type": t.get("contract_type"), "last_traded_at": t.get("last_traded_at")}))
    n = await insert_many(pool, "ref_prices", R.COLS, [[r[c] if c != "extra" else j(r[c]) for c in R.COLS] for r in rows])
    # the snapshot is late: revise the FV of the minutes its prints traded in (only minutes already computed)
    mins = set()
    for r in rows:
        lt = (r["extra"] or {}).get("last_traded_at")
        if isinstance(lt, (int, float)):
            m = dt.datetime.fromtimestamp(lt - lt % 60, dt.timezone.utc)
            if ts - m < dt.timedelta(minutes=30):
                mins.add(m)
    revised = await D.recompute_fv(pool, sorted(mins)) if mins else 0
    return n, {"tickers_total": len(tickers), "rwa_linked": n, "full_sweep": full, "fv_minutes_revised": len(mins),
               "fv_rows": revised}


# --------------------------------------------------------------------------------------------- CEX spot
_cex_done: dict[str, float] = {}


async def task_cex_tickers(pool, cg: CoinGecko) -> tuple[int, dict]:
    """Every venue a tokenized stock trades on (CoinGecko RWA tickers with depth): tier A/B hourly, C daily."""
    if not cg.is_paid:
        return 0, {"skipped": "needs CoinGecko Pro/Analyst key"}
    async with pool.connection() as conn:
        rwas = await (await conn.execute("select rwa_id, min(tier) from universe group by 1 order by 2, 1")).fetchall()
    now = time.time()
    due = [r for r in rwas if now - _cex_done.get(r[0], 0) > (3 * 3600 if r[1] in ("A", "B") else 72 * 3600) - 60]
    cols = ["rwa_id", "exchange", "exchange_id", "base", "target", "coin_id", "is_dex", "last_usd", "spread_pct", "depth_up_usd",
            "depth_down_usd", "volume_usd", "last_traded_at", "is_stale", "is_anomaly", "trade_url"]
    n, deadline = 0, time.monotonic() + 25 * 60
    for rwa_id, _tier in due:
        if time.monotonic() > deadline:
            break
        try:
            d = await cg.rwa_tickers(rwa_id)
        except Exception as e:  # noqa: BLE001
            log.warning("cex tickers %s failed: %s", rwa_id, e)
            continue
        _cex_done[rwa_id] = time.time()
        rows = []
        for t in (d.get("tickers") if isinstance(d, dict) else d) or []:
            mk = t.get("market") or {}
            base = t.get("base") or ""
            lt = t.get("last_traded_at")
            rows.append([rwa_id, mk.get("name"), mk.get("identifier"), base, t.get("target"), t.get("coin_id"), len(base) > 20,
                         ((t.get("converted_last") or {}).get("usd")), t.get("bid_ask_spread_percentage"),
                         t.get("cost_to_move_up_usd"), t.get("cost_to_move_down_usd"), ((t.get("converted_volume") or {}).get("usd")),
                         dt.datetime.fromisoformat(lt.replace("Z", "+00:00")) if lt else None, t.get("is_stale"), t.get("is_anomaly"),
                         t.get("trade_url")])
        n += await insert_many(pool, "cex_tickers", cols, rows)
    return n, {"due": len(due)}


# --------------------------------------------------------------------------------------------- onchain
async def task_mints(pool, http: Http) -> int:
    mints = list(dict.fromkeys([r["mint"] for r in await universe_rows(pool, ("A", "B", "C"))] + sorted(_extra_meta_mints)))
    infos = await OC.mint_infos(http, mints)
    cols = ["mint", "program", "decimals", "multiplier", "new_multiplier", "new_mult_at", "effective_mult", "has_scaled_ui",
            "paused", "symbol", "name", "supply_raw"]
    upd = ", ".join(f"{c}=excluded.{c}" for c in cols[1:]) + ", updated_at=now()"
    return await insert_many(pool, "mint_info", cols, [[r[c] for c in cols] for r in infos],
                             on_conflict=f"on conflict (mint) do update set {upd}")


POOL_EVERY = {"A": 3600, "B": 4 * 3600, "C": 72 * 3600}


async def task_pools(pool, cg: CoinGecko) -> tuple[int, dict]:
    toks = await universe_rows(pool, ("A", "B", "C"))
    async with pool.connection() as conn:
        last = dict(await (await conn.execute(
            "select mint, extract(epoch from now() - max(ts)) from pools where ts > now() - interval '2 days' group by mint")).fetchall())
    due = [t for t in toks if last.get(t["mint"]) is None or last[t["mint"]] >= POOL_EVERY.get(t["tier"], 86400) - 60]
    due.sort(key=lambda t: "ABC".index(t["tier"]) if t["tier"] in "ABC" else 3)
    rows, errs, deadline = [], 0, time.monotonic() + 13 * 60
    for t in due:
        if time.monotonic() > deadline:
            break
        try:
            rows += await OC.token_pools(cg, t["mint"])
        except Exception as e:  # noqa: BLE001
            errs += 1
            log.warning("pools %s failed: %s", t["mint"], e)
    fees = await OC.pool_fees(cg, sorted({r["pool"] for r in rows})) if rows else {}
    for r in rows:
        fx = fees.get(r["pool"]) or {}
        if r["fee_pct"] is None:
            r["fee_pct"] = fx.get("fee_pct")
        if fx:
            r["raw"] = {**(r["raw"] or {}), "base_liq_usd": fx.get("base_liq_usd"), "quote_liq_usd": fx.get("quote_liq_usd")}
    n = await insert_many(pool, "pools", OC.POOL_COLS, [[(j(r[c]) if c == "raw" else r[c]) for c in OC.POOL_COLS] for r in rows])
    return n, {"due": len(due), "errors": errs, "with_fee": sum(1 for r in rows if r["fee_pct"] is not None)}


_trade_due: dict[str, float] = {}
_trade_tx: dict[str, float] = {}     # pool -> its 24h trade count in the snapshot seen at the last poll


async def task_trades(pool, cg: CoinGecko) -> tuple[int, dict]:
    """Poll trades for pools with recent activity. CoinGecko returns only the latest 300 trades (24 h max), so
    each pool's next poll comes before 300 more can print: at 60% of the time a full window spanned, otherwise
    at the time for ~200 trades at the pool's latest 24h trade count (6 h at most). A pool whose newer snapshot
    shows 200+ more trades than at its last poll has turned busy and is polled at once. Venues with no LPs are
    skipped. Inserts are deduplicated on the trade id."""
    async with pool.connection() as conn:
        act = await (await conn.execute("""
            select distinct on (pool) pool, vol_h24, tx_h24, dex from pools where ts > now() - interval '26 hours'
            order by pool, ts desc""")).fetchall()
    act = [(p, v, tx) for p, v, tx, dex in act if dex not in D.NON_LP_DEXES]   # no LPs: their trades feed no result
    tx_of = {p: float(tx or 0) for p, _, tx in act}
    active = sorted([(p, v or 0) for p, v, tx in act if (v or 0) >= float(os.getenv("TRADES_MIN_VOL", "500")) or (tx or 0) >= 30],
                    key=lambda x: -x[1])
    now = time.time()
    burst = {p for p, _ in active if OC.trade_burst(tx_of[p], _trade_tx.get(p))}
    due = [p for p, _ in active if p in burst or _trade_due.get(p, 0) <= now]
    due = sorted(due, key=lambda p: p not in burst)[:int(os.getenv("TRADES_PER_TICK", "3"))]   # bursts first
    n = full = 0
    for p in due:
        try:
            trades = await OC.pool_trades(cg, p)
        except Exception as e:  # noqa: BLE001
            log.warning("trades %s failed: %s", p, e)
            _trade_due[p] = time.time() + 600
            continue
        tss = [t["ts"] for t in trades if t["ts"]]
        span = (max(tss) - min(tss)).total_seconds() if tss else 600
        full += len(trades) >= OC.TRADES_WINDOW
        _trade_due[p] = time.time() + OC.next_trade_poll_s(len(trades), span, tx_of[p])
        _trade_tx[p] = tx_of[p]
        n += await insert_many(pool, "pool_trades", OC.TRADE_COLS, [[t[c] for c in OC.TRADE_COLS] for t in trades],
                               on_conflict="on conflict (trade_id) do nothing")
    return n, {"active_pools": len(active), "polled": len(due), "saturated": full,
               "bursts": len(burst & set(due))}


_book_walked: dict[str, float] = {}


async def task_manifest(pool, http: Http) -> tuple[int, dict]:
    toks = {t["mint"]: t for t in await universe_rows(pool, ("A", "B", "C"))}
    ticks = [t for t in await MF.tickers(http) if t["base_mint"] in toks]
    by_mint: dict[str, list] = {}
    for t in ticks:
        by_mint.setdefault(t["base_mint"], []).append(t)
    walked = {}
    now = time.time()
    for mint, rows in by_mint.items():
        best = MF.best_market(rows)
        if not best or not (best["bid"] or best["ask"]):
            continue
        every_s = 600 if toks[mint]["tier"] == "A" else 3600
        if _book_walked.get(best["market"], 0) + every_s - 30 > now:
            continue
        try:
            walked[best["market"]] = await MF.orderbook(http, best["market"])
            _book_walked[best["market"]] = now
        except Exception as e:  # noqa: BLE001
            log.warning("manifest book %s failed: %s", best["market"], e)
    cols = ["market", "base_mint", "quote_mint", "bid", "ask", "last", "base_vol", "quote_vol", "bids", "asks"]
    rows = []
    for t in ticks:
        b, a = walked.get(t["market"], (None, None))
        rows.append([t["market"], t["base_mint"], t["quote_mint"], t["bid"], t["ask"], t["last"], t["base_vol"],
                     t["quote_vol"], j(b) if b is not None else None, j(a) if a is not None else None])
    n = await insert_many(pool, "manifest_books", cols, rows)
    return n, {"markets": len(ticks), "mints": len(by_mint), "walked": len(walked)}


# --------------------------------------------------------------------------------------------- entry
async def dry_run() -> None:
    http = make_http()
    for name, fn in R.SOURCES.items():
        try:
            rows = await fn(http)
            sample = next((r for r in rows if r["symbol"] in ("NVDA", "TSLA")), rows[0] if rows else None)
            print(f"refs {name:12} rows={len(rows):5} sample={ {k: sample[k] for k in ('market','symbol','mid','mark','oracle','bid','ask')} if sample else None}")
        except Exception as e:  # noqa: BLE001
            print(f"refs {name:12} ERROR {type(e).__name__}: {e}")
    nvdax = "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh"
    meta = await token_meta(http, [nvdax])
    print("meta", {k: v for k, v in meta[nvdax].items() if k != "raw"})
    tok = {"mint": nvdax, "underlying": "NVDA", "issuer": "xStocks"}
    for ctx in ladder("dry", tok, meta[nvdax])[:4]:
        for fn in (Q.jupiter_metis, Q.jupiter_ultra):
            r = await fn(http, ctx)
            print(f"quote {fn.__name__:14} {ctx['side']:4} ${ctx['size_usd']:>8,.0f} provider={r['provider']} out={r['out_amount']} err={r['error']}")
    if QUOTE_PUBKEY:
        spcx = "SPCXxcqXj6e5dJDVNovHN8744zkbhM2bYudU45BimGb"
        m2 = await token_meta(http, [spcx])
        ctx = ladder("dry", {"mint": spcx, "underlying": "SPCX", "issuer": None}, m2.get(spcx))[0]
        r = await Q.titan_dart(http, ctx, QUOTE_PUBKEY)
        print(f"quote titan_dart buy ${ctx['size_usd']:,.0f} SPCX out={r['out_amount']} err={r['error']}")
    await http.aclose()


async def main() -> None:
    http = make_http()
    cg = CoinGecko(http)
    pool = await open_pool()
    await migrate(pool, ROOT / "migrations")
    log.info("collector starting: coingecko tier=%s sizes=%s", cg.tier, SIZES)
    await asyncio.gather(
        every(pool, "universe", 24 * 3600, lambda: task_universe(pool, http, cg)),
        every(pool, "meta", 300, lambda: task_meta(pool, http), initial_delay_s=20),
        every(pool, "refs", 60, lambda: task_refs(pool, http)),
        every(pool, "mints", 3600, lambda: task_mints(pool, http), initial_delay_s=40),
        every(pool, "pools", 900, lambda: task_pools(pool, cg), initial_delay_s=50),
        every(pool, "trades", 60, lambda: task_trades(pool, cg), initial_delay_s=110),
        every(pool, "manifest", 600, lambda: task_manifest(pool, http), initial_delay_s=70),
        every(pool, "quotes", float(os.getenv("QUOTE_INTERVAL_S", "600")), lambda: task_quotes(pool, http), initial_delay_s=60),
        every(pool, "quotes_b", float(os.getenv("QUOTE_B_INTERVAL_S", "3600")),
              lambda: task_quotes(pool, http, ("B",), [1000.0, 25000.0, 100000.0], "jupB", fresh_s=3000), initial_delay_s=300),
        every(pool, "quotes_c", float(os.getenv("QUOTE_C_INTERVAL_S", "1800")),
              lambda: task_quotes(pool, http, ("C",), [1000.0, 25000.0], "jupC", fresh_s=11 * 3600), initial_delay_s=420),
        every(pool, "dart", float(os.getenv("QUOTE_INTERVAL_S", "600")), lambda: task_dart(pool, http), initial_delay_s=90),
        every(pool, "titan", float(os.getenv("QUOTE_INTERVAL_S", "600")), lambda: task_titan(pool, http), initial_delay_s=120),
        every(pool, "fv", 60, lambda: D.task_fv(pool), initial_delay_s=45),
        every(pool, "cex_tickers", 900, lambda: task_cex_tickers(pool, cg), initial_delay_s=240),
        every(pool, "quote_costs", 120, lambda: D.task_quote_costs(pool), initial_delay_s=100),
        every(pool, "pool_fees", 3600, lambda: D.task_pool_fees(pool, http), initial_delay_s=150),
        every(pool, "markouts", 300, lambda: D.task_markouts(pool), initial_delay_s=200),
        every(pool, "lp_stats", 1800, lambda: D.task_lp_stats(pool), initial_delay_s=400),
        every(pool, "cg_derivs", float(os.getenv("CG_DERIVS_INTERVAL_S", "600")), lambda: task_cg_derivs(pool, http, cg), initial_delay_s=30),
    )


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(name)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    asyncio.run(dry_run() if args.dry_run else main())
