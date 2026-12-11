"""Token metadata from Jupiter Price API v3: USD price, decimals, liquidity, the issuer's
underlying stock price (stockData) and the Token-2022 scaled-UI multiplier (scaledUiConfig).

Shared between longtail-stock-desk and tokenized-stocks-atlas (keep the two copies in sync).
"""
from __future__ import annotations

from typing import Any

from .http import Http

PRICE_URL = "https://lite-api.jup.ag/price/v3"


async def token_meta(http: Http, mints: list[str], batch: int = 50) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    for i in range(0, len(mints), batch):
        chunk = mints[i:i + batch]
        data = await http.get_json(PRICE_URL, params={"ids": ",".join(chunk)}, limiter="jupiter")
        for mint, v in (data or {}).items():
            if not isinstance(v, dict):
                continue
            stock = v.get("stockData") or {}
            scaled = v.get("scaledUiConfig") or {}
            out[mint] = {
                "usd_price": v.get("usdPrice"),
                "decimals": v.get("decimals"),
                "liquidity": v.get("liquidity"),
                "stock_price": stock.get("price"),
                "stock_source": stock.get("id"),
                "multiplier": scaled.get("multiplier"),
                "new_multiplier": scaled.get("newMultiplier"),
                "raw": v,
            }
    return out
