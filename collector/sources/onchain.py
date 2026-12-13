"""CoinGecko onchain data (pools, trades) and Solana RPC reads (Token-2022 mint state).

Pools and trades come from CoinGecko's onchain API (pro key) or its public GeckoTerminal API (keyless);
both return the same JSON:API shape, parsed here into flat rows.
"""
from __future__ import annotations

import datetime as dt
import os
from typing import Any

from common.coingecko import CoinGecko
from common.http import Http


def f(v: Any) -> float | None:
    try:
        x = float(v)
        return x if x == x else None
    except (TypeError, ValueError):
        return None


def _rel(item: dict, key: str) -> str | None:
    rid = (((item.get("relationships") or {}).get(key) or {}).get("data") or {}).get("id")
    return rid.split("_", 1)[1] if rid and "_" in rid else rid


def _ts(s: str | None) -> dt.datetime | None:
    if not s:
        return None
    return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))


POOL_COLS = ["pool", "mint", "dex", "name", "base_mint", "quote_mint", "base_price_usd", "quote_price_usd",
             "price_in_quote", "reserve_usd", "vol_h1", "vol_h24", "tx_h24", "fee_pct", "created_at", "raw"]


def parse_pool(item: dict, mint: str) -> dict:
    a = item.get("attributes") or {}
    tx = ((a.get("transactions") or {}).get("h24") or {})
    vol = a.get("volume_usd") or {}
    return {
        "pool": a.get("address"), "mint": mint, "dex": _rel(item, "dex"), "name": a.get("name"),
        "base_mint": _rel(item, "base_token"), "quote_mint": _rel(item, "quote_token"),
        "base_price_usd": f(a.get("base_token_price_usd")), "quote_price_usd": f(a.get("quote_token_price_usd")),
        "price_in_quote": f(a.get("base_token_price_quote_token")), "reserve_usd": f(a.get("reserve_in_usd")),
        "vol_h1": f(vol.get("h1")), "vol_h24": f(vol.get("h24")),
        "tx_h24": (tx.get("buys") or 0) + (tx.get("sells") or 0),
        "fee_pct": f(a.get("pool_fee_percentage")), "created_at": _ts(a.get("pool_created_at")),
        "raw": {k: a.get(k) for k in ("price_change_percentage", "locked_liquidity_percentage", "base_token_balance",
                                       "quote_token_balance", "base_token_liquidity_usd", "quote_token_liquidity_usd")
                if a.get(k) is not None},
    }


async def token_pools(cg: CoinGecko, mint: str) -> list[dict]:
    d = await cg.token_pools("solana", mint)
    return [parse_pool(p, mint) for p in (d.get("data") or []) if (p.get("attributes") or {}).get("address")]


async def pool_fees(cg: CoinGecko, pools: list[str]) -> dict[str, dict]:
    """pool_fee_percentage + composition via /pools/multi (pro/demo key only)."""
    out: dict[str, dict] = {}
    if not cg.has_onchain:
        return out
    for i in range(0, len(pools), 30):
        d = await cg.pools_multi("solana", pools[i:i + 30])
        for p in d.get("data") or []:
            a = p.get("attributes") or {}
            out[a.get("address")] = {"fee_pct": f(a.get("pool_fee_percentage")),
                                     "base_liq_usd": f(a.get("base_token_liquidity_usd")),
                                     "quote_liq_usd": f(a.get("quote_token_liquidity_usd"))}
    return out


TRADE_COLS = ["trade_id", "pool", "ts", "block", "tx_hash", "trader", "kind", "from_mint", "to_mint", "from_amount",
              "to_amount", "from_usd_px", "to_usd_px", "volume_usd", "anomalous"]


def parse_trade(item: dict, pool: str) -> dict:
    a = item.get("attributes") or {}
    return {
        "trade_id": item.get("id"), "pool": pool, "ts": _ts(a.get("block_timestamp")), "block": a.get("block_number"),
        "tx_hash": a.get("tx_hash"), "trader": a.get("tx_from_address"), "kind": a.get("kind"),
        "from_mint": a.get("from_token_address"), "to_mint": a.get("to_token_address"),
        "from_amount": f(a.get("from_token_amount")), "to_amount": f(a.get("to_token_amount")),
        "from_usd_px": f(a.get("price_from_in_usd")), "to_usd_px": f(a.get("price_to_in_usd")),
        "volume_usd": f(a.get("volume_in_usd")), "anomalous": a.get("is_anomalous"),
    }


async def pool_trades(cg: CoinGecko, pool: str) -> list[dict]:
    d = await cg.pool_trades("solana", pool)
    return [parse_trade(t, pool) for t in (d.get("data") or []) if t.get("id")]


TRADES_WINDOW = 300     # CoinGecko returns at most the latest 300 trades of a pool


def next_trade_poll_s(n: int, span_s: float, tx_h24: float | None, cap_s: float = 6 * 3600) -> float:
    """Seconds until a pool's next trades poll. A full window (300 trades) is re-polled at 60% of the time those
    trades spanned. Otherwise the gap is the time the pool takes to print about 200 trades at its latest 24h
    trade count, so a pool that turns busy is polled before trades fall out of the window; at most cap_s."""
    if n >= TRADES_WINDOW:
        return min(3600.0, max(90.0, 0.6 * span_s))
    if tx_h24 and tx_h24 > 0:
        return min(cap_s, max(90.0, 200 * 86400 / tx_h24))
    return cap_s


def trade_burst(tx_now: float | None, tx_at_poll: float | None, jump: float = 200) -> bool:
    """True when a newer pool snapshot counts at least `jump` more 24h trades than the one seen at the last poll:
    the pool has turned busy since, so poll it now rather than at its scheduled time."""
    return tx_at_poll is not None and (tx_now or 0) - tx_at_poll >= jump


# ---------------------------------------------------------------------------------------- Solana RPC
def rpc_url() -> str:
    return os.getenv("SOLANA_RPC_URL", "").strip() or "https://api.mainnet-beta.solana.com"


def parse_mint(mint: str, acct: dict | None, now: dt.datetime) -> dict | None:
    if not acct:
        return None
    data = acct.get("data") or {}
    parsed = data.get("parsed") if isinstance(data, dict) else None
    if not parsed:
        return None
    info = parsed.get("info") or {}
    ext = {e.get("extension"): (e.get("state") or {}) for e in info.get("extensions") or []}
    sc = ext.get("scaledUiAmountConfig")
    meta = ext.get("tokenMetadata") or {}
    mult = newm = None
    new_at = None
    if sc is not None:
        mult, newm = f(sc.get("multiplier")), f(sc.get("newMultiplier"))
        ts = sc.get("newMultiplierEffectiveTimestamp")
        new_at = dt.datetime.fromtimestamp(int(ts), dt.timezone.utc) if ts else None
        eff = newm if (newm is not None and new_at is not None and new_at <= now) else mult
    else:
        eff = 1.0  # no scaled-UI extension: raw units are UI units
    return {"mint": mint, "program": acct.get("owner"), "decimals": info.get("decimals"), "multiplier": mult,
            "new_multiplier": newm, "new_mult_at": new_at, "effective_mult": eff, "has_scaled_ui": sc is not None,
            "paused": (ext.get("pausableConfig") or {}).get("paused"), "symbol": meta.get("symbol"),
            "name": meta.get("name"), "supply_raw": info.get("supply")}


async def mint_infos(http: Http, mints: list[str]) -> list[dict]:
    now = dt.datetime.now(dt.timezone.utc)
    out = []
    for i in range(0, len(mints), 100):
        chunk = mints[i:i + 100]
        d = await http.post_json(rpc_url(), {"jsonrpc": "2.0", "id": 1, "method": "getMultipleAccounts",
                                             "params": [chunk, {"encoding": "jsonParsed"}]}, limiter="rpc")
        for m, acct in zip(chunk, (d.get("result") or {}).get("value") or []):
            r = parse_mint(m, acct, now)
            if r:
                out.append(r)
    return out


# ---------------------------------------------------------------------------------------- pool fees onchain
# Public account layouts (Anchor, 8-byte discriminator). Fee rates are returned as a fraction of notional:
# total = what the trader pays, lp = the share that goes to liquidity providers.
import base64 as _b64
import struct as _st

ORCA_WHIRLPOOL = "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc"
RAYDIUM_CLMM = "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK"
METEORA_DLMM = "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo"


def _acct_bytes(acct: dict | None) -> bytes | None:
    if not acct:
        return None
    data = acct.get("data")
    if isinstance(data, list) and data and data[1] == "base64":
        return _b64.b64decode(data[0])
    return None


def decode_orca(b: bytes) -> dict:
    fee_rate, protocol_fee_rate = _st.unpack_from("<HH", b, 45)   # fee in 1e-6, protocol share in 1e-4 of the fee
    total = fee_rate / 1e6
    return {"total": total, "lp": total * (1 - protocol_fee_rate / 1e4), "src": "orca whirlpool fee_rate"}


def decode_raydium_clmm_config(b: bytes) -> dict:
    protocol, trade = _st.unpack_from("<II", b, 43)
    fund = _st.unpack_from("<I", b, 53)[0]
    total = trade / 1e6
    return {"total": total, "lp": total * (1 - (protocol + fund) / 1e6), "src": "raydium clmm amm_config trade_fee_rate"}


def decode_meteora_dlmm(b: bytes) -> dict:
    base_factor = _st.unpack_from("<H", b, 8)[0]
    protocol_share = _st.unpack_from("<H", b, 8 + 24)[0]
    power = b[8 + 26]
    bin_step = _st.unpack_from("<H", b, 80)[0]
    total = base_factor * bin_step * 10 * (10 ** power) / 1e9       # base fee only; the variable fee adds to it
    return {"total": total, "lp": total * (1 - protocol_share / 1e4), "src": "meteora dlmm base fee (variable fee excluded)",
            "bin_step": bin_step}


async def _multi(http: Http, keys: list[str]) -> list[dict | None]:
    out: list[dict | None] = []
    for i in range(0, len(keys), 100):
        d = await http.post_json(rpc_url(), {"jsonrpc": "2.0", "id": 1, "method": "getMultipleAccounts",
                                             "params": [keys[i:i + 100], {"encoding": "base64"}]}, limiter="rpc")
        out += (d.get("result") or {}).get("value") or [None] * len(keys[i:i + 100])
    return out


async def pool_fees_onchain(http: Http, pools: list[str]) -> dict[str, dict]:
    """Read fee config for Orca Whirlpool, Raydium CLMM and Meteora DLMM pools straight from their accounts."""
    accts = await _multi(http, pools)
    out: dict[str, dict] = {}
    clmm_cfg: dict[str, list[str]] = {}
    for p, a in zip(pools, accts):
        b = _acct_bytes(a)
        if b is None:
            continue
        owner = a.get("owner")
        try:
            if owner == ORCA_WHIRLPOOL and len(b) >= 49:
                out[p] = decode_orca(b)
            elif owner == METEORA_DLMM and len(b) >= 82:
                out[p] = decode_meteora_dlmm(b)
        except _st.error:
            continue
        if owner == RAYDIUM_CLMM and len(b) >= 41:
            cfg = _b58encode(b[9:41])
            clmm_cfg.setdefault(cfg, []).append(p)
    if clmm_cfg:
        cfgs = list(clmm_cfg)
        for cfg, a in zip(cfgs, await _multi(http, cfgs)):
            b = _acct_bytes(a)
            if b is not None and len(b) >= 57:
                fee = decode_raydium_clmm_config(b)
                for p in clmm_cfg[cfg]:
                    out[p] = fee
    return out


# ---------------------------------------------------------------------------------------- Meteora's own pool stats
# Meteora's public DLMM data API reports 24h volume and the fees LPs actually earned (base + variable fee), which the
# onchain base fee cannot see. One GET per pool; unknown pools return 404.
METEORA_DLMM_API = os.getenv("METEORA_DLMM_API", "https://dlmm.datapi.meteora.ag")


def parse_meteora_dlmm_pool(d: dict) -> dict | None:
    if not isinstance(d, dict) or not d.get("address"):
        return None
    cfg = d.get("pool_config") or {}
    w = lambda k: f((d.get(k) or {}).get("24h"))  # noqa: E731
    return {"pool": d["address"], "vol_24h": w("volume"), "fees_lp_24h": w("fees"), "fees_protocol_24h": w("protocol_fees"),
            "base_fee_pct": f(cfg.get("base_fee_pct")), "protocol_fee_pct": f(cfg.get("protocol_fee_pct")),
            "dynamic_fee_pct": f(d.get("dynamic_fee_pct")), "tvl": f(d.get("tvl"))}


async def meteora_dlmm_stats(http: Http, pools: list[str]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for p in pools:
        try:
            s = parse_meteora_dlmm_pool(await http.get_json(f"{METEORA_DLMM_API}/pools/{p}", limiter="meteora", retries=2))
        except Exception:  # noqa: BLE001  (404 for pools Meteora does not index; never fatal)
            continue
        if s:
            out[p] = s
    return out


def effective_fee(base: dict, s: dict | None, min_vol: float = 5000.0, min_lift: float = 1.02) -> dict:
    """The fee rate to use for a Meteora DLMM pool: Meteora's reported 24h LP fees / volume when the variable fee lifts it
    more than 2% above the onchain base fee on at least $5k of volume; otherwise the base fee unchanged."""
    if not s or not s.get("vol_24h") or s["vol_24h"] < min_vol or s.get("fees_lp_24h") is None:
        return base
    lp = s["fees_lp_24h"] / s["vol_24h"]
    if base.get("lp") is None or lp <= base["lp"] * min_lift:
        return base
    total = (s["fees_lp_24h"] + (s.get("fees_protocol_24h") or 0.0)) / s["vol_24h"]
    return {"total": total, "lp": lp, "src": "meteora dlmm effective 24h rate, base + variable fee (Meteora data API)"}


_B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def _b58encode(b: bytes) -> str:
    n = int.from_bytes(b, "big")
    s = ""
    while n:
        n, r = divmod(n, 58)
        s = _B58[r] + s
    return "1" * (len(b) - len(b.lstrip(b"\0"))) + s
