"""CoinGecko API client (Pro / Demo / keyless), focused on RWA and onchain endpoints.

Shared between longtail-stock-desk and tokenized-stocks-atlas (keep the two copies in sync).

Tier is chosen from env:
  COINGECKO_PRO_API_KEY   -> https://pro-api.coingecko.com/api/v3 (hackathon Analyst key)
  COINGECKO_DEMO_API_KEY  -> https://api.coingecko.com/api/v3 with demo header
  neither                 -> keyless public API; onchain calls fall back to GeckoTerminal's public API
"""
from __future__ import annotations

import os
from typing import Any

from .http import Http

GT_BASE = "https://api.geckoterminal.com/api/v2"


class CoinGecko:
    def __init__(self, http: Http):
        self.http = http
        pro = os.getenv("COINGECKO_PRO_API_KEY", "").strip()
        demo = os.getenv("COINGECKO_DEMO_API_KEY", "").strip()
        if pro:
            self.tier, self.base, self.headers = "pro", "https://pro-api.coingecko.com/api/v3", {"x-cg-pro-api-key": pro}
            rps = float(os.getenv("COINGECKO_RPS", "6"))
        elif demo:
            self.tier, self.base, self.headers = "demo", "https://api.coingecko.com/api/v3", {"x-cg-demo-api-key": demo}
            rps = float(os.getenv("COINGECKO_RPS", "0.45"))
        else:
            self.tier, self.base, self.headers = "keyless", "https://api.coingecko.com/api/v3", {}
            rps = float(os.getenv("COINGECKO_RPS", "0.2"))
        http.limit("coingecko", rps)
        http.limit("geckoterminal", float(os.getenv("GECKOTERMINAL_RPS", "0.4")))

    @property
    def is_paid(self) -> bool:
        return self.tier == "pro"

    @property
    def has_onchain(self) -> bool:
        return self.tier in ("pro", "demo")

    async def get(self, path: str, **params: Any) -> Any:
        return await self.http.get_json(self.base + path, params=params, headers=self.headers, limiter="coingecko")

    # ---- RWA ---------------------------------------------------------------
    async def rwas_markets(self, page: int = 1, per_page: int = 250) -> list[dict]:
        return await self.get("/rwas/markets", per_page=per_page, page=page)

    async def rwas_markets_all(self, max_pages: int = 10) -> list[dict]:
        out: list[dict] = []
        for page in range(1, max_pages + 1):
            rows = await self.rwas_markets(page)
            if not rows:
                break
            out += rows
            if len(rows) < 250:
                break
        return out

    async def rwa(self, rwa_id: str) -> dict:
        return await self.get(f"/rwas/{rwa_id}", tokens="true", tokenized_market_data="true", perps_market_data="true")

    async def rwa_tickers(self, rwa_id: str, page: int = 1) -> dict:  # Basic plan and above
        return await self.get(f"/rwas/{rwa_id}/tickers", page=page, depth="true")

    async def rwa_market_chart(self, rwa_id: str, days: str = "max") -> dict:  # Basic plan and above
        return await self.get(f"/rwas/{rwa_id}/market_chart", days=days)

    async def rwa_issuers(self) -> list[dict]:
        return await self.get("/rwas/issuers/list")

    # ---- Derivatives -------------------------------------------------------
    async def derivatives(self, max_pages: int = 200) -> list[dict]:
        """All derivatives tickers (the endpoint pages at 100 per page)."""
        out: list[dict] = []
        for page in range(1, max_pages + 1):
            rows = await self.get("/derivatives", page=page)
            if not rows:
                break
            out += rows
            if len(rows) < 100:
                break
        return out

    # ---- Onchain -----------------------------------------------------------
    async def token_pools(self, network: str, address: str, page: int = 1) -> dict:
        if self.has_onchain:
            return await self.get(f"/onchain/networks/{network}/tokens/{address}/pools", page=page)
        return await self.http.get_json(f"{GT_BASE}/networks/{network}/tokens/{address}/pools",
                                        params={"page": page}, limiter="geckoterminal")

    async def pools_multi(self, network: str, addresses: list[str]) -> dict:
        """Up to 30 pools; with composition (base/quote liquidity) and pool_fee_percentage."""
        joined = ",".join(addresses)
        if self.has_onchain:
            return await self.get(f"/onchain/networks/{network}/pools/multi/{joined}", include_composition="true")
        return await self.http.get_json(f"{GT_BASE}/networks/{network}/pools/multi/{joined}", limiter="geckoterminal")

    async def pool_trades(self, network: str, pool: str, **params: Any) -> dict:
        if self.has_onchain:
            return await self.get(f"/onchain/networks/{network}/pools/{pool}/trades", **params)
        return await self.http.get_json(f"{GT_BASE}/networks/{network}/pools/{pool}/trades", params=params,
                                        limiter="geckoterminal")

    async def pool_ohlcv(self, network: str, pool: str, timeframe: str = "hour", **params: Any) -> dict:
        if self.has_onchain:
            return await self.get(f"/onchain/networks/{network}/pools/{pool}/ohlcv/{timeframe}", **params)
        return await self.http.get_json(f"{GT_BASE}/networks/{network}/pools/{pool}/ohlcv/{timeframe}",
                                        params=params, limiter="geckoterminal")

    async def holders_chart(self, network: str, address: str, days: str = "max") -> dict:  # Analyst
        return await self.get(f"/onchain/networks/{network}/tokens/{address}/holders_chart", days=days)

    async def top_holders(self, network: str, address: str, holders: int = 40) -> dict:  # Analyst
        return await self.get(f"/onchain/networks/{network}/tokens/{address}/top_holders", holders=holders)


def solana_tokens(detail: dict, market_row: dict | None = None) -> list[dict]:
    """Flatten an /rwas/{id} response into one row per Solana token."""
    out = []
    asset_type = (market_row or {}).get("asset_type") or detail.get("asset_type")
    for t in detail.get("tokens") or []:
        mint = (t.get("platforms") or {}).get("solana")
        if not mint:
            continue
        iss = t.get("issuer_details") or {}
        out.append({
            "rwa_id": detail.get("id"),
            "underlying": (detail.get("symbol") or "").upper(),
            "name": detail.get("name"),
            "asset_type": asset_type,
            "token_id": t.get("id"),
            "token_symbol": (t.get("symbol") or "").upper(),
            "issuer_id": iss.get("id"),
            "issuer_name": iss.get("name"),
            "mint": mint,
            "perps": t.get("perps_market_data"),
        })
    return out
