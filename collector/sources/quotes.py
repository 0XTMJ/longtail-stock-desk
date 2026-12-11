"""Fill-source quotes: Jupiter Metis (AMM), Jupiter Ultra (may route to JupiterZ RFQ), Titan Gateway, Titan DART.

Each function returns a normalised quote row dict (see migrations/001_init.sql: quotes).
Quotes are indicative: nothing is signed or sent here.
"""
from __future__ import annotations

import logging
import os
from typing import Any

from common.http import Http

log = logging.getLogger("quotes")

USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
JUP = "https://lite-api.jup.ag"

COLS = ["cycle_id", "venue", "provider", "mint", "underlying", "issuer", "side", "size_usd", "in_mint", "out_mint",
        "in_amount", "out_amount", "in_usd", "out_usd", "price_impact", "fee_bps", "swap_type", "route", "error", "raw"]


def base_row(ctx: dict, venue: str) -> dict:
    r = {c: None for c in COLS}
    r.update({k: ctx[k] for k in ("cycle_id", "mint", "underlying", "issuer", "side", "size_usd", "in_mint", "out_mint", "in_amount")})
    r["venue"] = venue
    return r


def _f(v: Any) -> float | None:
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _route_labels(plan: list | None) -> list:
    out = []
    for p in plan or []:
        si = p.get("swapInfo") or {}
        out.append({"label": si.get("label"), "amm": si.get("ammKey"), "pct": p.get("percent"), "bps": p.get("bps")})
    return out


async def jupiter_metis(http: Http, ctx: dict) -> dict:
    r = base_row(ctx, "jupiter_metis")
    resp = await http.request("GET", f"{JUP}/swap/v1/quote", limiter="jupiter", params={
        "inputMint": ctx["in_mint"], "outputMint": ctx["out_mint"], "amount": str(ctx["in_amount"]),
        "slippageBps": 50, "restrictIntermediateTokens": "true"})
    d = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {"error": resp.text[:300]}
    if resp.status_code >= 400 or "outAmount" not in d:
        r["error"] = str(d.get("error") or d.get("errorCode") or resp.status_code)[:300]
        r["raw"] = d
        return r
    r.update(provider="metis", out_amount=d.get("outAmount"), price_impact=_f(d.get("priceImpactPct")),
             in_usd=_f(d.get("swapUsdValue")), route=_route_labels(d.get("routePlan")), swap_type="aggregator",
             raw={k: v for k, v in d.items() if k not in ("routePlan",)})
    return r


async def jupiter_ultra(http: Http, ctx: dict) -> dict:
    r = base_row(ctx, "jupiter_ultra")
    resp = await http.request("GET", f"{JUP}/ultra/v1/order", limiter="jupiter_ultra", params={
        "inputMint": ctx["in_mint"], "outputMint": ctx["out_mint"], "amount": str(ctx["in_amount"])})
    try:
        d = resp.json()
    except Exception:  # noqa: BLE001
        d = {"error": resp.text[:300]}
    if resp.status_code >= 400 or not d.get("outAmount"):
        r["error"] = str(d.get("error") or d.get("errorMessage") or d.get("errorCode") or resp.status_code)[:300]
        r["raw"] = {k: v for k, v in d.items() if k != "transaction"}
        return r
    r.update(provider=d.get("router"), swap_type=d.get("swapType"), out_amount=d.get("outAmount"),
             in_usd=_f(d.get("inUsdValue")), out_usd=_f(d.get("outUsdValue")),
             price_impact=_f(d.get("priceImpactPct") or d.get("priceImpact")), fee_bps=_f(d.get("feeBps")),
             route=_route_labels(d.get("routePlan")),
             raw={k: v for k, v in d.items() if k not in ("transaction", "routePlan")})
    return r


async def titan_dart(http: Http, ctx: dict, user_pubkey: str) -> dict:
    r = base_row(ctx, "titan_dart")
    resp = await http.request("POST", "https://api.titan.exchange/dart/swap", limiter="titan_dart", json={
        "inputMint": ctx["in_mint"], "outputMint": ctx["out_mint"], "amount": str(ctx["in_amount"]),
        "userPublicKey": user_pubkey, "slippageBps": 50})
    try:
        d = resp.json()
    except Exception:  # noqa: BLE001
        d = {"error": resp.text[:300]}
    if resp.status_code >= 400 or not d.get("outputAmount"):
        r["error"] = str(d.get("error") or d.get("message") or resp.status_code)[:300]
        r["raw"] = d
        return r
    r.update(provider=d.get("provider"), out_amount=d.get("outputAmount"), swap_type="dart",
             raw={k: v for k, v in d.items() if k not in ("instructions", "addressLookupTables")})
    return r


async def titan_gateway(http: Http, ctx: dict, user_pubkey: str) -> list[dict]:
    """One row per provider in the Titan quotes map (Titan, Titan-DART, OndoRFQ, SunriseRFQ when enabled)."""
    key = os.getenv("TITAN_API_KEY", "").strip()
    base = os.getenv("TITAN_BASE_URL", "https://portal.api.titan.exchange").rstrip("/")
    resp = await http.request("GET", f"{base}/api/v1/quote/swap", limiter="titan", headers={
        "x-api-key": key, "Accept": "application/json"}, params={
        "inputMint": ctx["in_mint"], "outputMint": ctx["out_mint"], "amount": str(ctx["in_amount"]),
        "userPublicKey": user_pubkey, "numQuotes": 10, "slippageBps": 50})
    try:
        d = resp.json()
    except Exception:  # noqa: BLE001
        d = {"error": resp.text[:300]}
    if resp.status_code >= 400 or not isinstance(d, dict) or not d.get("quotes"):
        r = base_row(ctx, "titan")
        r["error"] = str((d or {}).get("error") or (d or {}).get("message") or resp.status_code)[:300]
        r["raw"] = d if isinstance(d, dict) else {"body": str(d)[:500]}
        return [r]
    winner = (d.get("metadata") or {}).get("ExpectedWinner")
    out = []
    for provider, q in d["quotes"].items():
        r = base_row(ctx, "titan")
        steps = [{"label": s.get("label"), "amm": s.get("ammKey"), "alloc": s.get("allocPpb")} for s in (q.get("steps") or [])]
        r.update(provider=provider, out_amount=q.get("outAmount"), swap_type="rfq" if "RFQ" in provider else "aggregator",
                 route=steps, raw={"slippageBps": q.get("slippageBps"), "winner": winner, "contextSlot": q.get("contextSlot"),
                                   "computeUnits": q.get("computeUnits"), "id": d.get("id")})
        out.append(r)
    return out
