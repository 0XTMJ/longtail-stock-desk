"""LP economics from trades: per-trade markouts against consensus FV, and pool-level verdicts.

For each swap against a pool, the LP is the counterparty. With dir = +1 when the trader bought the token:
    LP P&L marked at horizon h = dir x qty x (trade price - FV(t+h)) - notional x protocol fee share
The trade price already contains the swap fee the trader paid, so the h = 0 value ("edge") is spread + fee captured,
and the drift from h = 0 to h = 1 h is adverse selection. Fee income is reported separately as notional x LP fee.

Units: CoinGecko onchain trade amounts and token prices for Token-2022 scaled-UI tokens are per raw (pre-scaled)
unit; we convert to UI tokens (1 UI token = 1 share) with the onchain multiplier in force.
"""
from __future__ import annotations

import math
import random
from dataclasses import dataclass


@dataclass
class Trade:
    trade_id: str
    pool: str
    mint: str
    from_mint: str
    to_mint: str
    from_amount: float
    to_amount: float
    from_usd_px: float | None
    to_usd_px: float | None


def trade_leg(t: Trade, mult: float) -> tuple[int, float, float, float] | None:
    """(dir, qty_ui, notional_usd, px_ui) for the universe token side of a swap; None if the trade does not touch it."""
    if not mult or mult <= 0:
        return None
    if t.to_mint == t.mint and t.from_usd_px:
        d, qty_raw, usd = 1, t.to_amount, t.from_amount * t.from_usd_px
    elif t.from_mint == t.mint and t.to_usd_px:
        d, qty_raw, usd = -1, t.from_amount, t.to_amount * t.to_usd_px
    else:
        return None
    if not qty_raw or qty_raw <= 0 or not usd or usd <= 0:
        return None
    qty_ui = qty_raw * mult
    return d, qty_ui, usd, usd / qty_ui


def lp_pnl(d: int, qty_ui: float, px_ui: float, fv: float | None, notional: float, fee_total: float | None,
           fee_lp: float | None) -> float | None:
    """LP P&L in USD marked to fv; the protocol's share of the fee leaves the pool."""
    if fv is None:
        return None
    protocol = (fee_total - fee_lp) if (fee_total is not None and fee_lp is not None) else 0.0
    return d * qty_ui * (px_ui - fv) - notional * protocol


def bootstrap_ci(xs: list[float], n_boot: int = 400, alpha: float = 0.1, seed: int = 7) -> tuple[float, float] | None:
    """Percentile bootstrap CI of the sum (90% by default)."""
    if len(xs) < 2:
        return None
    rng = random.Random(seed)
    n = len(xs)
    sums = sorted(sum(xs[rng.randrange(n)] for _ in range(n)) for _ in range(n_boot))
    lo, hi = sums[int(alpha / 2 * n_boot)], sums[min(n_boot - 1, int((1 - alpha / 2) * n_boot))]
    return lo, hi


MIN_TRADES = 30


def verdict(n: int, net_ci: tuple[float, float] | None) -> str:
    if n < MIN_TRADES or net_ci is None:
        return "insufficient data"
    lo, hi = net_ci
    if lo > 0:
        return "rewarded"
    if hi < 0:
        return "not rewarded"
    return "break-even"


def annualised_bps(pnl_usd: float, liquidity_usd: float | None, hours: float) -> float | None:
    if not liquidity_usd or liquidity_usd <= 0 or hours <= 0:
        return None
    return pnl_usd / liquidity_usd * (24 * 365 / hours) * 1e4


def is_finite(x) -> bool:
    return x is not None and isinstance(x, (int, float)) and math.isfinite(x)
