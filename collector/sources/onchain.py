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


_B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def _b58encode(b: bytes) -> str:
    n = int.from_bytes(b, "big")
    s = ""
    while n:
        n, r = divmod(n, 58)
        s = _B58[r] + s
    return "1" * (len(b) - len(b.lstrip(b"\0"))) + s
