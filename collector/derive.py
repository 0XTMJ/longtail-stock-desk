"""Derived tables, computed incrementally from the raw collection tables.

  fv           one consensus fair value per underlying per minute (collector/fv.py)
  quote_costs  every quote priced against the FV at its timestamp
"""
from __future__ import annotations

import datetime as dt
import logging

from common.db import insert_many, j
from collector import fv as F

log = logging.getLogger("derive")
GRAM_PER_OZ = 31.1034768
# Venues with no outside LPs (bonding curves, order books, prop AMMs): left out of the screen and of trade polling.
# Keep in step with NON_LP_DEXES in web/src/lib/queries.ts.
NON_LP_DEXES = ("pump-fun", "manifest", "zerofi", "hadron", "humidifi", "raydium-launchlab", "meteora-dbc", "stonkfun",
                "letsbonk-fun")


async def _underlyings(pool) -> list[str]:
    async with pool.connection() as conn:
        return [r[0] for r in await (await conn.execute("select distinct underlying from universe where underlying is not null")).fetchall()]


async def _sym_map(pool) -> dict[str, list[str]]:
    sym2u: dict[str, list[str]] = {}
    for u in await _underlyings(pool):
        for s in F.venue_symbols(u):
            sym2u.setdefault(s, []).append(u)
    return sym2u


import asyncio as _asyncio  # noqa: E402

_fv_lock = _asyncio.Lock()


async def task_fv(pool, max_minutes: int = 240, include_current: bool = False) -> tuple[int, dict]:
    async with _fv_lock:  # the refs task and the standalone task must not compute the same minutes twice
        return await _task_fv(pool, max_minutes, include_current)


async def _task_fv(pool, max_minutes: int = 240, include_current: bool = False) -> tuple[int, dict]:
    """Compute FV for every minute of ref_prices not yet in fv (oldest first, capped per run). The refs task calls
    this with include_current=True right after its poll is stored, so the FV of the current minute is ready within
    seconds; the standalone task only ever touches completed minutes."""
    sym2u = await _sym_map(pool)
    async with pool.connection() as conn:
        mins = [r[0] for r in await (await conn.execute("""
            select r.m from ref_minutes r where not exists (select 1 from fv_done d where d.m = r.m)
              and (%s or r.m < date_trunc('minute', now()))
            order by case when %s then -extract(epoch from r.m) else extract(epoch from r.m) end limit %s""",
            (include_current, include_current, max_minutes))).fetchall()]
    # the refs task works newest-first (the live minute must never wait behind a backfill); the standalone task oldest-first
    n = 0
    for m in mins:
        n += await _fv_minute(pool, m, sym2u, upsert=False)
        async with pool.connection() as conn:
            await conn.execute("insert into fv_done (m) values (%s) on conflict do nothing", (m,))
    return n, {"minutes": len(mins), "from": str(mins[0]) if mins else None}


async def recompute_fv(pool, minutes: list) -> int:
    """Revise already-computed minutes once late data lands (CoinGecko derivatives snapshots arrive minutes late)."""
    sym2u = await _sym_map(pool)
    async with pool.connection() as conn:
        done = {r[0] for r in await (await conn.execute("select m from fv_done where m = any(%s)", (list(set(minutes)),))).fetchall()}
    n = 0
    for m in sorted(done):
        n += await _fv_minute(pool, m, sym2u, upsert=True)
    return n


async def _fv_minute(pool, m, sym2u: dict[str, list[str]], upsert: bool) -> int:
    cols = ["ts", "underlying", "fv", "band_bps", "n_sources", "confidence", "session", "sources"]
    async with pool.connection() as conn:
        # Venue polls of this minute, plus CEX perp prints whose own trade time (last_traded_at) falls in it.
        cur = await conn.execute("""select source, venue, market, symbol, bid, ask, mid, mark, oracle, index_px, last,
                                           volume_24h, extra, ts from ref_prices
                                    where symbol = any(%s) and (
                                      (source <> 'coingecko_deriv' and ts >= %s and ts < %s + interval '1 minute')
                                      or (source = 'coingecko_deriv' and ts > %s - interval '2 minutes' and ts < %s + interval '20 minutes'
                                          and (extra->>'last_traded_at')::bigint >= extract(epoch from %s)::bigint - 90
                                          and (extra->>'last_traded_at')::bigint < extract(epoch from %s)::bigint + 60))""",
                                 (list(sym2u), m, m, m, m, m, m))
        names = [d.name for d in cur.description]
        latest: dict[tuple, dict] = {}
        for r in await cur.fetchall():
            d = dict(zip(names, r))
            k = (d["source"], d["venue"], d["market"])
            if k not in latest or d["ts"] > latest[k]["ts"]:
                latest[k] = d
        refs = list(latest.values())
        cur = await conn.execute("""select distinct on (t.mint) u.underlying, t.stock_price, t.stock_source
                                    from token_meta t join universe u on u.mint = t.mint
                                    where t.ts <= %s + interval '1 minute' and t.ts > %s - interval '10 minutes'
                                      and t.stock_price is not null
                                    order by t.mint, t.ts desc""", (m, m))
        metas = [dict(zip(("underlying", "stock_price", "stock_source"), r)) for r in await cur.fetchall()]
    by_u: dict[str, list[dict]] = {}
    for r in refs:
        for u in sym2u.get(r["symbol"], []):
            by_u.setdefault(u, []).append(r)
    meta_u: dict[str, list[dict]] = {}
    for x in metas:
        meta_u.setdefault(x["underlying"], []).append(x)
    sess = F.session(m)
    rows = []
    for u in set(by_u) | set(meta_u):
        srcs = F.sources_from_refs(by_u.get(u, []), m) + F.issuer_sources(meta_u.get(u, []), m)
        res = F.consensus(srcs)
        if res.fv is None and not res.sources:
            continue
        rows.append([m, u, res.fv, res.band_bps, res.n_sources, res.confidence, sess, j(res.sources)])
    conflict = ("on conflict (underlying, ts) do update set fv=excluded.fv, band_bps=excluded.band_bps, n_sources=excluded.n_sources, "
                "confidence=excluded.confidence, sources=excluded.sources") if upsert else "on conflict (underlying, ts) do nothing"
    return await insert_many(pool, "fv", cols, rows, on_conflict=conflict)


# Issuers whose Solana tokens are one share per UI token by design (after the Token-2022 scaled-UI multiplier).
SHARE_ISSUERS = {"xStocks", "Ondo Finance", "Backpack Securities"}


def unit_ratio(ui_price: float | None, fv: float | None, issuer: str | None = None) -> float | None:
    """UI tokens per share: verified against FV with Jupiter's price (1.0 for share tokens, 1/31.1 for gram-of-gold
    tokens); when Jupiter's price can't confirm it (a stale price from an empty pool), 1.0 for issuers whose tokens
    are 1:1 by design; else unknown."""
    if ui_price and fv:
        r = ui_price / fv
        if 0.85 <= r <= 1.15:
            return 1.0
        if 0.85 <= r * GRAM_PER_OZ <= 1.15:
            return 1 / GRAM_PER_OZ
    if fv and issuer in SHARE_ISSUERS:
        return 1.0
    return None


async def task_quote_costs(pool, batch: int = 20000) -> tuple[int, dict]:
    """Price new quotes against FV. Token amounts are converted with the onchain multiplier in force
    (UI = raw x multiplier / 10^decimals); quotes for mints whose multiplier or unit ratio is unknown keep
    a null cost rather than assuming 1.0."""
    async with pool.connection() as conn:
        last = (await (await conn.execute("select coalesce(max(quote_id), 0) from quote_costs")).fetchone())[0]
        cur = await conn.execute("""
            select q.id, q.ts, q.cycle_id, q.mint, q.underlying, q.issuer, q.venue, q.provider, q.swap_type, q.side,
                   q.size_usd, q.in_amount::float8, q.out_amount::float8, q.fee_bps, q.error,
                   mi.decimals, mi.effective_mult,
                   f.fv, f.ts as fv_ts, f.confidence, f.session,
                   (select usd_price from token_meta t where t.mint = q.mint and t.ts <= q.ts + interval '5 minutes'
                     order by t.ts desc limit 1) as ui_price
            from quotes q
            left join mint_info mi on mi.mint = q.mint
            left join lateral (select fv, ts, confidence, session from fv
                               where fv.underlying = q.underlying and fv.ts <= q.ts and fv.ts > q.ts - interval '3 minutes'
                               order by fv.ts desc limit 1) f on true
            where q.id > %s and q.ts < (select max(ts) from fv) + interval '1 minute'
            order by q.id limit %s""", (last, batch))
        names = [d.name for d in cur.description]
        rows = [dict(zip(names, r)) for r in await cur.fetchall()]
    out = []
    for r in rows:
        ok = r["error"] is None and r["out_amount"] is not None
        usd = qty = px = cost = cost_x = None
        ratio = unit_ratio(r["ui_price"], r["fv"], r["issuer"])
        if ok and r["decimals"] is not None and r["effective_mult"]:
            scale = r["effective_mult"] / 10 ** r["decimals"]
            if r["side"] == "buy":
                usd, qty = r["in_amount"] / 1e6, r["out_amount"] * scale
            else:
                usd, qty = r["out_amount"] / 1e6, r["in_amount"] * scale
            px = usd / qty if qty else None
            if px and r["fv"] and r["confidence"] == "high" and ratio:
                fv_ui = r["fv"] * ratio
                cost = (px / fv_ui - 1) * 1e4 if r["side"] == "buy" else (1 - px / fv_ui) * 1e4
                cost_x = cost - (r["fee_bps"] or 0)
        out.append([r["id"], r["ts"], r["cycle_id"], r["mint"], r["underlying"], r["issuer"], r["venue"], r["provider"],
                    r["swap_type"], r["side"], r["size_usd"], usd, qty, px, r["fee_bps"], r["fv"], r["fv_ts"],
                    r["confidence"], ratio, cost, cost_x, r["session"] or F.session(r["ts"]), ok,
                    (r["error"] or "")[:200] or None])
    cols = ["quote_id", "ts", "cycle_id", "mint", "underlying", "issuer", "venue", "provider", "swap_type", "side",
            "size_usd", "usd", "qty_ui", "px", "fee_bps", "fv", "fv_ts", "fv_conf", "unit_ratio", "cost_bps",
            "cost_ex_fee_bps", "session", "ok", "error"]
    n = await insert_many(pool, "quote_costs", cols, out, on_conflict="on conflict (quote_id) do nothing")
    return n, {"priced": sum(1 for o in out if o[19] is not None)}


# ------------------------------------------------------------------------------------------------ LP
from collector import lp as L  # noqa: E402
from collector.sources import onchain as OC  # noqa: E402

# Published defaults for constant-product AMMs whose fee is fixed by the program (labelled as such).
DEFAULT_FEES = {"raydium": (0.0025, 0.0022, "raydium amm v4 published fee"),
                "pumpswap": (0.0025, 0.0020, "pumpswap published fee")}


async def task_pool_fees(pool, http) -> tuple[int, dict]:
    async with pool.connection() as conn:
        rows = await (await conn.execute("""
            select distinct on (pool) pool, dex from pools where ts > now() - interval '26 hours'
              and coalesce(vol_h24, 0) > 0 order by pool, ts desc""")).fetchall()
    pools = [r[0] for r in rows]
    dex = dict(rows)
    fees = await OC.pool_fees_onchain(http, pools)
    # Meteora DLMM: the onchain base fee misses the variable fee. Meteora's own 24h stats say what LPs earned; keep them
    # (calibration on /method) and use the effective rate where the variable fee lifts it materially.
    met = [p for p, f in fees.items() if f["src"].startswith("meteora dlmm")]
    stats = await OC.meteora_dlmm_stats(http, met) if met else {}
    if stats:
        scols = ["pool", "source", "vol_24h", "fees_lp_24h", "fees_protocol_24h", "base_fee_pct", "protocol_fee_pct",
                 "dynamic_fee_pct", "tvl"]
        await insert_many(pool, "venue_pool_stats", scols, [[s["pool"], "meteora_dlmm", *[s[c] for c in scols[2:]]] for s in stats.values()],
                          on_conflict="on conflict (pool, source) do update set " +
                                      ", ".join(f"{c}=excluded.{c}" for c in scols[2:]) + ", updated_at=now()")
    lifted = 0
    for p in met:
        f2 = OC.effective_fee(fees[p], stats.get(p))
        lifted += f2 is not fees[p]
        fees[p] = f2
    out = []
    for p in pools:
        f = fees.get(p)
        if f:
            out.append([p, dex[p], f["total"], f["lp"], f["src"]])
        elif dex[p] in DEFAULT_FEES:
            t, l, src = DEFAULT_FEES[dex[p]]
            out.append([p, dex[p], t, l, src])
    n = await insert_many(pool, "pool_fees", ["pool", "dex", "fee_total", "fee_lp", "src"], out,
                          on_conflict="on conflict (pool) do update set fee_total=excluded.fee_total, fee_lp=excluded.fee_lp, "
                                      "src=excluded.src, dex=excluded.dex, updated_at=now()")
    return n, {"pools": len(pools), "onchain": len(fees), "meteora_stats": len(stats), "meteora_effective": lifted}


async def task_markouts(pool, batch: int = 20000) -> tuple[int, dict]:
    """Mark every trade older than 65 minutes (so FV(t+1h) exists) against FV at t, t+1m, t+5m, t+1h."""
    async with pool.connection() as conn:
        cur = await conn.execute("""
            with pm as (
              select distinct on (p.pool) p.pool,
                     case when ub.mint is not null then p.base_mint else p.mint end as mint
              from pools p left join universe ub on ub.mint = p.base_mint
              order by p.pool, p.ts desc)
            select t.trade_id, t.pool, pm.mint, u.underlying, t.ts, t.from_mint, t.to_mint, t.from_amount, t.to_amount,
                   t.from_usd_px, t.to_usd_px, mi.effective_mult, pf.fee_total, pf.fee_lp,
                   f0.fv fv0, f1.fv fv1, f5.fv fv5, f60.fv fv60, f0.session
            from pool_trades t
            join pm on pm.pool = t.pool
            join universe u on u.mint = pm.mint
            left join mint_info mi on mi.mint = pm.mint
            left join pool_fees pf on pf.pool = t.pool
            left join lateral (select fv, session from fv where fv.underlying = u.underlying and fv.confidence = 'high'
                               and fv.ts <= t.ts and fv.ts > t.ts - interval '3 minutes' order by fv.ts desc limit 1) f0 on true
            left join lateral (select fv from fv where fv.underlying = u.underlying and fv.confidence = 'high'
                               and fv.ts <= t.ts + interval '1 minute' and fv.ts > t.ts - interval '2 minutes' order by fv.ts desc limit 1) f1 on true
            left join lateral (select fv from fv where fv.underlying = u.underlying and fv.confidence = 'high'
                               and fv.ts <= t.ts + interval '5 minutes' and fv.ts > t.ts + interval '2 minutes' order by fv.ts desc limit 1) f5 on true
            left join lateral (select fv from fv where fv.underlying = u.underlying and fv.confidence = 'high'
                               and fv.ts <= t.ts + interval '60 minutes' and fv.ts > t.ts + interval '55 minutes' order by fv.ts desc limit 1) f60 on true
            where t.ts < now() - interval '65 minutes' and not coalesce(t.anomalous, false)
              and not exists (select 1 from trade_markouts m where m.trade_id = t.trade_id)
            order by t.ts limit %s""", (batch,))
        names = [d.name for d in cur.description]
        rows = [dict(zip(names, r)) for r in await cur.fetchall()]
    out, skipped = [], 0
    for r in rows:
        leg = L.trade_leg(L.Trade(r["trade_id"], r["pool"], r["mint"], r["from_mint"], r["to_mint"], r["from_amount"] or 0,
                                  r["to_amount"] or 0, r["from_usd_px"], r["to_usd_px"]), r["effective_mult"] or 0)
        if leg is None:
            skipped += 1
            leg = (0, 0.0, 0.0, 0.0)
        d, qty, usd, px = leg
        fv0 = r["fv0"]
        ok = d != 0 and fv0 and unit_ratio(px, fv0) == 1.0
        if not ok:
            fv0 = None
        fvs = [r["fv1"], r["fv5"], r["fv60"]] if ok else [None, None, None]
        pn = [L.lp_pnl(d, qty, px, x, usd, r["fee_total"], r["fee_lp"]) if ok else None for x in [fv0] + fvs]
        fee_usd = usd * r["fee_lp"] if (ok and r["fee_lp"] is not None) else None
        out.append([r["trade_id"], r["pool"], r["mint"], r["underlying"], r["ts"], r["session"] or F.session(r["ts"]), d, qty, usd,
                    px, fv0, *fvs, r["fee_lp"], fee_usd, *pn])
    cols = ["trade_id", "pool", "mint", "underlying", "ts", "session", "dir", "qty_ui", "notional_usd", "px_ui", "fv0", "fv_1m",
            "fv_5m", "fv_1h", "fee_lp", "fee_usd", "edge0_usd", "mo_1m_usd", "mo_5m_usd", "mo_1h_usd"]
    n = await insert_many(pool, "trade_markouts", cols, out, on_conflict="on conflict (trade_id) do nothing")
    return n, {"marked": sum(1 for o in out if o[10] is not None), "not_token_leg": skipped}


SIZE_BUCKETS = [(0, 1000, "<$1k"), (1000, 10000, "$1k-10k"), (10000, 1e18, ">=$10k")]


async def task_lp_stats(pool) -> tuple[int, dict]:
    async with pool.connection() as conn:
        cur = await conn.execute("""
            select m.pool, m.ts, m.session, m.notional_usd, m.fee_usd, m.edge0_usd, m.mo_1m_usd, m.mo_5m_usd, m.mo_1h_usd, m.fv0
            from trade_markouts m order by m.pool, m.ts""")
        trades = await cur.fetchall()
        meta = {r[0]: r[1:] for r in await (await conn.execute("""
            select distinct on (p.pool) p.pool, p.mint, u.underlying, u.token_symbol, u.issuer_name, p.dex, p.name,
                   pf.fee_lp, pf.src
            from pools p left join universe u on u.mint = p.mint left join pool_fees pf on pf.pool = p.pool
            order by p.pool, p.ts desc""")).fetchall()}
        liq = dict(await (await conn.execute("""
            select pool, avg(reserve_usd) from pools where ts > now() - interval '8 days' group by pool""")).fetchall())
    by_pool: dict[str, list] = {}
    for t in trades:
        by_pool.setdefault(t[0], []).append(t)
    out = []
    for p, ts in by_pool.items():
        marked = [t for t in ts if t[9] is not None and t[8] is not None]
        m = meta.get(p) or (None,) * 8
        first, last = ts[0][1], ts[-1][1]
        hours = max(1.0, (last - first).total_seconds() / 3600)
        s = lambda xs, i: sum(x[i] for x in xs if x[i] is not None)  # noqa: E731
        fee_known = m[6] is not None
        # Fees at the pool's current LP rate (so a corrected rate, e.g. Meteora's variable fee, applies to past trades too).
        fee_of = (lambda t: t[3] * m[6]) if fee_known else (lambda t: t[4] or 0.0)  # noqa: E731
        mo1h = [t[8] for t in marked]
        ci = L.bootstrap_ci(mo1h) if len(mo1h) >= 2 else None
        sess, size, day = {}, {}, {}
        for t in marked:
            for key, dct in ((t[2], sess), (next(b[2] for b in SIZE_BUCKETS if b[0] <= t[3] < b[1]), size),
                             (t[1].astimezone(dt.timezone.utc).date().isoformat(), day)):
                a = dct.setdefault(key, {"n": 0, "volume": 0.0, "fee": 0.0, "edge0": 0.0, "mo_5m": 0.0, "mo_1h": 0.0})
                a["n"] += 1
                a["volume"] += t[3]
                a["fee"] += fee_of(t)
                a["edge0"] += t[5] or 0.0
                a["mo_5m"] += t[7] or 0.0
                a["mo_1h"] += t[8] or 0.0
        net = sum(mo1h)
        fee_usd = sum(fee_of(t) for t in marked) if fee_known else None
        al = liq.get(p)
        out.append([p, m[0], m[1], m[2], m[3], m[4], m[5], len(ts), len(marked), s(ts, 3), m[6], m[7], fee_usd, s(marked, 5),
                    s(marked, 6), s(marked, 7), net, ci[0] if ci else None, ci[1] if ci else None, al, hours,
                    L.annualised_bps(fee_usd, al, hours) if fee_usd is not None else None,
                    L.annualised_bps(net, al, hours) if marked else None,
                    L.verdict(len(marked), ci), j(sess), j(size), j(day), first, last])
    cols = ["pool", "mint", "underlying", "token_symbol", "issuer", "dex", "name", "n_trades", "n_marked", "volume_usd", "fee_lp",
            "fee_src", "fee_usd", "edge0_usd", "mo_1m_usd", "mo_5m_usd", "mo_1h_usd", "ci_lo", "ci_hi", "avg_liq", "hours",
            "fee_apr_bps", "net_apr_bps", "verdict", "by_session", "by_size", "by_day", "first_ts", "last_ts"]
    upd = ", ".join(f"{c}=excluded.{c}" for c in cols[1:]) + ", updated_at=now()"
    n = await insert_many(pool, "lp_stats", cols, out, on_conflict=f"on conflict (pool) do update set {upd}")
    n2 = await _screen(pool)
    return n, {"screen": n2}


def volume_check(cg_vol: float | None, collected: float | None, floor: float = 1000.0, x: float = 2.0) -> tuple[float | None, str | None]:
    """CoinGecko 24h volume / collected trade volume, and a flag when they differ by more than x (either side >= floor).
    We store every trade the feed returns. A gap means a burst passed between polls (the feed holds only the latest 300) or, on steady pools, the feed holds fewer trades than the venue reports."""
    if cg_vol is None or collected is None or max(cg_vol, collected) < floor:
        return None, None
    if collected <= 0:
        return None, "cg_high"
    r = cg_vol / collected
    return r, ("cg_high" if r > x else "cg_low" if r < 1 / x else None)


async def _screen(pool) -> int:
    """Q4: where does LP make sense? One row per active pool with a category and a one-line reason."""
    async with pool.connection() as conn:
        cur = await conn.execute("""
            with lp as (select distinct on (pool) pool, mint, dex, name, reserve_usd, vol_h24 from pools
                        where ts > now() - interval '26 hours' order by pool, ts desc),
                 fvq as (select underlying, avg(n_sources) n, avg(band_bps) band,
                                stddev_samp(r) * sqrt(365 * 24 * 60) sigma
                         from (select underlying, n_sources, band_bps,
                                      ln(fv / lag(fv) over (partition by underlying order by ts)) r
                               from fv where ts > now() - interval '3 days' and confidence = 'high') x
                         group by underlying),
                 hedge as (select distinct on (u) u, venue, vol from (
                             select coalesce(ux.underlying, rp.symbol) u, rp.venue, max(rp.volume_24h) vol
                             from ref_prices rp left join (select distinct underlying from universe) ux on ux.underlying = rp.symbol
                             where rp.ts > now() - interval '15 minutes' and rp.source <> 'ostium'
                               and (rp.mid is not null or rp.bid is not null or rp.source in ('lighter', 'coingecko_deriv'))
                             group by 1, 2) h order by u, vol desc nulls last),
                 xo as (select mint, min(size_usd) filter (where provider = 'jupiterz' and cost_bps < amm) crossover
                        from (select q.mint, q.size_usd, q.provider, q.cost_bps,
                                     (select min(cost_bps) from quote_costs a where a.mint = q.mint and a.size_usd = q.size_usd
                                        and a.side = q.side and a.venue = 'jupiter_metis' and a.ts > now() - interval '3 hours') amm
                              from quote_costs q where q.ts > now() - interval '3 hours' and q.side = 'buy') z group by mint),
                 -- Volume check: CoinGecko's 24h volume at the latest pool snapshot taken before our last trade poll, vs the
                 -- trades we collected in the same 24 hours (so trades after the last poll cannot make the window look short).
                 vc as (select lp.pool, s.vol_h24 s_vol,
                               (select coalesce(sum(t.volume_usd), 0) from pool_trades t
                                where t.pool = lp.pool and t.ts > s.ts - interval '24 hours' and t.ts <= s.ts) vol_tr
                        from lp
                        join lateral (select max(inserted_at) l from pool_trades t
                                      where t.pool = lp.pool and t.ts > now() - interval '2 days') li on li.l is not null
                        join lateral (select ts, vol_h24 from pools p where p.pool = lp.pool and p.ts <= li.l
                                        and p.ts > now() - interval '26 hours' order by p.ts desc limit 1) s on true)
            select lp.pool, lp.mint, u.underlying, u.token_symbol, u.issuer_name, lp.dex, lp.name, lp.reserve_usd, lp.vol_h24,
                   pf.fee_lp, s.net_apr_bps, s.verdict, fvq.n, fvq.band, fvq.sigma, hedge.venue, hedge.vol, xo.crossover, s.n_marked,
                   vc.s_vol, vc.vol_tr
            from lp join universe u on u.mint = lp.mint
            left join pool_fees pf on pf.pool = lp.pool
            left join lp_stats s on s.pool = lp.pool
            left join fvq on fvq.underlying = u.underlying
            left join hedge on hedge.u = u.underlying
            left join xo on xo.mint = lp.mint
            left join vc on vc.pool = lp.pool
            where coalesce(lp.reserve_usd, 0) >= 1000 and lp.dex <> all(%s)""", (list(NON_LP_DEXES),))
        rows = await cur.fetchall()
    out = []
    for (p, mint, und, sym, iss, dex, name, liq, vol, fee_lp, net_apr, verd, nsrc, band, sigma, hv, hvol, xo, nmk, s_vol, vol_tr) in rows:
        turnover = (vol or 0) / liq if liq else None
        lvr = (sigma ** 2 / 8) * 1e4 if sigma else None            # CPMM LVR, annualised, bps of pool value
        fee_apr = (vol or 0) * 365 * fee_lp / liq * 1e4 if (fee_lp is not None and liq) else None
        hurdle = 1000.0                                             # 10% APR hurdle for capacity
        capacity = max(0.0, (vol or 0) * 365 * fee_lp / (hurdle / 1e4) - liq) if (fee_lp is not None and liq) else None
        hedgeable = bool(hv and (hvol or 0) >= 1e6)
        if (vol or 0) < 1000:
            cat, why = "no_flow", f"${(liq or 0):,.0f} of liquidity but under $1k of 24h volume: fees cannot pay for the risk"
        elif verd in ("not rewarded",):
            cat, why = "avoid", f"trade-level markouts: LPs lose after fees ({net_apr:,.0f} bps APR net)" if net_apr is not None else "markouts negative"
        elif verd == "rewarded":
            cat = "lp_hedged" if hedgeable else "lp_unhedged"
            why = f"net {net_apr:,.0f} bps APR after markouts" + (f"; hedge on {hv}" if hedgeable else "; no liquid perp to hedge")
        elif fee_apr is not None and lvr is not None and fee_apr < lvr:
            cat, why = "avoid", f"fee APR {fee_apr:,.0f} bps < expected LVR {lvr:,.0f} bps from perp-implied volatility"
        elif verd == "break-even":
            cat, why = "lp_hedged" if hedgeable else "avoid", "break-even after markouts (CI spans zero)" + (f"; hedge on {hv}" if hedgeable else "")
        else:
            cat, why = "insufficient", f"fewer than {L.MIN_TRADES} marked trades" + (f"; fee APR {fee_apr:,.0f} vs LVR {lvr:,.0f} bps" if fee_apr is not None and lvr is not None else "")
        if band is not None and band > 50 and cat in ("lp_hedged", "lp_unhedged"):
            why += f"; FV band wide ({band:.0f} bps)"
        if xo:
            why += f"; RFQ wins from ${xo:,.0f}, pool sees the flow below"
        vratio, vflag = volume_check(s_vol, vol_tr)
        if vflag:
            why += (f"; volume check: CoinGecko reports ${s_vol or 0:,.0f} in 24h, we collected ${vol_tr or 0:,.0f} of its trades"
                    + (" (markouts cover only part of this pool's flow)" if vflag == "cg_high" else " (reported volume looks low)"))
        out.append([p, mint, und, sym, iss, dex, name, liq, vol, turnover, fee_lp, net_apr, verd, nsrc, band, sigma, lvr, hv, hvol, xo,
                    capacity, cat, why, vol_tr, vratio, vflag])
    cols = ["pool", "mint", "underlying", "token_symbol", "issuer", "dex", "name", "liquidity", "vol_h24", "turnover", "fee_lp",
            "net_apr_bps", "verdict", "fv_sources", "fv_band_bps", "sigma_ann", "lvr_apr_bps", "hedge_venue", "hedge_vol_24h",
            "rfq_crossover", "capacity_usd", "category", "reason", "vol_trades_24h", "vol_ratio", "vol_flag"]
    async with pool.connection() as conn:
        await conn.execute("delete from lp_screen")
    return await insert_many(pool, "lp_screen", cols, out)
