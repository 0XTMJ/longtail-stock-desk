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


async def _underlyings(pool) -> list[str]:
    async with pool.connection() as conn:
        return [r[0] for r in await (await conn.execute("select distinct underlying from universe where underlying is not null")).fetchall()]


async def task_fv(pool, max_minutes: int = 240, include_current: bool = False) -> tuple[int, dict]:
    """Compute FV for every minute of ref_prices not yet in fv (oldest first, capped per run). The refs task calls
    this with include_current=True right after its poll is stored, so the FV of the current minute is ready within
    seconds; the standalone task only ever touches completed minutes."""
    unders = await _underlyings(pool)
    sym2u: dict[str, list[str]] = {}
    for u in unders:
        for s in F.venue_symbols(u):
            sym2u.setdefault(s, []).append(u)
    async with pool.connection() as conn:
        last = (await (await conn.execute("select max(ts) from fv")).fetchone())[0]
        mins = [r[0] for r in await (await conn.execute("""
            select distinct date_trunc('minute', ts) m from ref_prices
            where ts > coalesce(%s, now() - interval '30 days') + interval '59 seconds'
              and (%s or ts < date_trunc('minute', now()))
            order by m limit %s""", (last, include_current, max_minutes))).fetchall()]
    n = 0
    cols = ["ts", "underlying", "fv", "band_bps", "n_sources", "confidence", "session", "sources"]
    for m in mins:
        async with pool.connection() as conn:
            cur = await conn.execute("""select source, venue, market, symbol, bid, ask, mid, mark, oracle, index_px, last,
                                               volume_24h, extra from ref_prices
                                        where ts >= %s and ts < %s + interval '1 minute' and symbol = any(%s)""",
                                     (m, m, list(sym2u)))
            names = [d.name for d in cur.description]
            refs = [dict(zip(names, r)) for r in await cur.fetchall()]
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
        n += await insert_many(pool, "fv", cols, rows, on_conflict="on conflict (underlying, ts) do nothing")
    return n, {"minutes": len(mins), "from": str(mins[0]) if mins else None}


def unit_ratio(ui_price: float | None, fv: float | None) -> float | None:
    """UI tokens per share, verified against FV: 1.0 for share tokens, 1/31.1 for gram-of-gold tokens, else unknown."""
    if not ui_price or not fv:
        return None
    r = ui_price / fv
    if 0.85 <= r <= 1.15:
        return 1.0
    if 0.85 <= r * GRAM_PER_OZ <= 1.15:
        return 1 / GRAM_PER_OZ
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
        ratio = unit_ratio(r["ui_price"], r["fv"])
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
    return n, {"pools": len(pools), "onchain": len(fees)}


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
