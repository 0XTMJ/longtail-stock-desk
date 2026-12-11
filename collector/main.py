"""longtail-stock-desk collector.

Tasks (all append-only into Postgres):
  universe   daily     CoinGecko RWAs -> Solana tokens, tiers A/B (tier C added later)
  meta       5 min     Jupiter price v3: price, decimals, liquidity, underlying stock price, multiplier
  refs       60 s      perp DEX / oracle reference prices (Hyperliquid HIP-3, Lighter, Aster, Pacifica, Ostium, Pyth)
  quotes     10 min    Jupiter Metis + Ultra (JupiterZ RFQ) quote ladder for tier A
  dart       10 min    Titan DART quotes for supported stock pairs
  titan      10 min    Titan Gateway quotes (only when TITAN_API_KEY is set; RFQ providers need enabling by Titan)
  cg_derivs  10 min    CoinGecko derivatives tickers linked to RWAs (only with a CoinGecko Pro key)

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
    http.limit("titan_dart", float(os.getenv("DART_RPS", "0.8")))
    http.limit("titan", float(os.getenv("TITAN_RPS", "0.9")))
    for k in ("hyperliquid", "lighter", "aster", "pacifica", "ostium", "pyth"):
        http.limit(k, float(os.getenv(f"{k.upper()}_RPS", "2")))
    return http


# --------------------------------------------------------------------------------------------- universe
async def task_universe(pool, http: Http, cg: CoinGecko) -> tuple[int, dict]:
    markets = await cg.rwas_markets_all()
    by_vol = sorted(markets, key=lambda m: -((m.get("tokenized_market_data") or {}).get("total_volume") or 0))
    n_a = n_b = calls = 0
    rows = []
    for m in by_vol:
        if n_b >= TIER_B_N:
            break
        tier = "A" if n_a < TIER_A_N else "B"
        detail = await cg.rwa(m["id"])
        calls += 1
        toks = solana_tokens(detail, m)
        if not toks:
            continue
        tm, pm = m.get("tokenized_market_data") or {}, detail.get("perps_market_data") or {}
        for t in toks:
            rows.append((t["mint"], t["rwa_id"], t["underlying"], t["name"], t["asset_type"], t["token_id"],
                         t["token_symbol"], t["issuer_id"], t["issuer_name"], tier, tm.get("market_cap"),
                         tm.get("total_volume"), pm.get("volume_24h"), pm.get("open_interest_24h")))
        if tier == "A":
            n_a += 1
        else:
            n_b += 1
        if tier == "A" and n_a == TIER_A_N:
            await _upsert_universe(pool, rows)  # make tier A available to quoting quickly
    await _upsert_universe(pool, rows)
    return len(rows), {"markets": len(markets), "detail_calls": calls, "tier_a": n_a, "tier_b": n_b, "cg_tier": cg.tier}


async def _upsert_universe(pool, rows) -> None:
    if not rows:
        return
    sql = """insert into universe (mint, rwa_id, underlying, name, asset_type, token_id, token_symbol, issuer_id,
                                   issuer_name, tier, tok_mcap, tok_vol, perp_vol, perp_oi, updated_at)
             values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s, now())
             on conflict (mint) do update set rwa_id=excluded.rwa_id, underlying=excluded.underlying, name=excluded.name,
               asset_type=excluded.asset_type, token_id=excluded.token_id, token_symbol=excluded.token_symbol,
               issuer_id=excluded.issuer_id, issuer_name=excluded.issuer_name, tier=excluded.tier,
               tok_mcap=excluded.tok_mcap, tok_vol=excluded.tok_vol, perp_vol=excluded.perp_vol,
               perp_oi=excluded.perp_oi, updated_at=now()"""
    async with pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.executemany(sql, rows)


async def universe_rows(pool, tiers=("A",)) -> list[dict]:
    async with pool.connection() as conn:
        cur = await conn.execute("select mint, underlying, issuer_name, tier from universe where tier = any(%s)", (list(tiers),))
        return [dict(zip(("mint", "underlying", "issuer", "tier"), r)) for r in await cur.fetchall()]


async def latest_meta(pool, mints: list[str]) -> dict[str, dict]:
    async with pool.connection() as conn:
        cur = await conn.execute("""select distinct on (mint) mint, usd_price, decimals, multiplier from token_meta
                                    where mint = any(%s) and ts > now() - interval '1 hour' order by mint, ts desc""", (mints,))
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
    for name, res in zip(R.SOURCES, results):
        if isinstance(res, Exception):
            log.warning("ref source %s failed: %s", name, res)
            per[name] = f"ERR {type(res).__name__}"
            continue
        rows = [[r[c] if c != "extra" else j(r[c]) for c in R.COLS] for r in res]
        per[name] = await insert_many(pool, "ref_prices", R.COLS, rows)
        total += per[name]
    return total, per


# --------------------------------------------------------------------------------------------- quotes
def ladder(cycle_id: str, tok: dict, meta: dict | None) -> list[dict]:
    out = []
    for size in SIZES:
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


async def task_quotes(pool, http: Http) -> tuple[int, dict]:
    toks = await universe_rows(pool, ("A",))
    meta = await latest_meta(pool, [t["mint"] for t in toks])
    cycle = "jup-" + dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M")
    n, errs = 0, 0
    for tok in toks:
        batch = []
        for ctx in ladder(cycle, tok, meta.get(tok["mint"])):
            for fn in (Q.jupiter_metis, Q.jupiter_ultra):
                try:
                    batch.append(await fn(http, ctx))
                except Exception as e:  # noqa: BLE001
                    errs += 1
                    log.warning("quote %s %s failed: %s", fn.__name__, tok["mint"], e)
        n += await _store_quotes(pool, batch)
    return n, {"tokens": len(toks), "errors": errs, "cycle": cycle}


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


async def task_cg_derivs(pool, http: Http, cg: CoinGecko) -> tuple[int, dict]:
    if not cg.is_paid:
        return 0, {"skipped": "needs CoinGecko Pro/Analyst key"}
    ts = R.now()
    tickers = await cg.derivatives()
    rows = []
    for t in tickers:
        if not t.get("rwa_id"):
            continue
        rows.append(R.row(ts, source="coingecko_deriv", venue=t.get("market"), market=t.get("symbol"),
                          symbol=(t.get("index_id") or "").upper(), last=R.f(t.get("price")), index_px=R.f(t.get("index")),
                          funding=R.f(t.get("funding_rate")), open_interest=R.f(t.get("open_interest")),
                          volume_24h=R.f(t.get("volume_24h")),
                          extra={"rwa_id": t.get("rwa_id"), "basis": R.f(t.get("basis")), "spread": R.f(t.get("spread")),
                                 "contract_type": t.get("contract_type"), "last_traded_at": t.get("last_traded_at")}))
    n = await insert_many(pool, "ref_prices", R.COLS, [[r[c] if c != "extra" else j(r[c]) for c in R.COLS] for r in rows])
    return n, {"tickers_total": len(tickers), "rwa_linked": n}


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
        every(pool, "quotes", float(os.getenv("QUOTE_INTERVAL_S", "600")), lambda: task_quotes(pool, http), initial_delay_s=60),
        every(pool, "dart", float(os.getenv("QUOTE_INTERVAL_S", "600")), lambda: task_dart(pool, http), initial_delay_s=90),
        every(pool, "titan", float(os.getenv("QUOTE_INTERVAL_S", "600")), lambda: task_titan(pool, http), initial_delay_s=120),
        every(pool, "cg_derivs", 600, lambda: task_cg_derivs(pool, http, cg), initial_delay_s=30),
    )


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(name)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    asyncio.run(dry_run() if args.dry_run else main())
