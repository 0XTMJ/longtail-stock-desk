import pytest

from collector.lp import Trade, annualised_bps, bootstrap_ci, lp_pnl, trade_leg, verdict

USDC = "USDC"
TOK = "NVDAx"


def test_trade_leg_buy_applies_multiplier():
    # trader pays 1001 USDC for 7.9 raw-based tokens; UI = 7.9 x 1.0028
    t = Trade("1", "p", TOK, USDC, TOK, 1001.0, 7.9, 1.0, 126.0)
    d, qty, usd, px = trade_leg(t, 1.0028)
    assert d == 1 and qty == pytest.approx(7.9 * 1.0028) and usd == pytest.approx(1001.0)
    assert px == pytest.approx(1001.0 / (7.9 * 1.0028))


def test_trade_leg_sell_and_unrelated():
    t = Trade("2", "p", TOK, TOK, USDC, 2.0, 250.0, 126.0, 1.0)
    d, qty, usd, px = trade_leg(t, 1.0)
    assert d == -1 and qty == 2.0 and px == pytest.approx(125.0)
    assert trade_leg(Trade("3", "p", TOK, "SOL", USDC, 1, 100, 100, 1), 1.0) is None
    assert trade_leg(t, 0.0) is None


def test_lp_pnl_signs():
    # trader buys 10 at 101 when FV is 100: LP sold above FV, +10; if FV later rises to 103 the LP is -20
    assert lp_pnl(1, 10, 101.0, 100.0, 1010.0, None, None) == pytest.approx(10.0)
    assert lp_pnl(1, 10, 101.0, 103.0, 1010.0, None, None) == pytest.approx(-20.0)
    # trader sells 10 at 99 with FV 100: LP bought below FV, +10
    assert lp_pnl(-1, 10, 99.0, 100.0, 990.0, None, None) == pytest.approx(10.0)
    # protocol share of a 0.25% fee (0.05%) leaves the pool
    assert lp_pnl(1, 10, 101.0, 100.0, 1010.0, 0.0025, 0.002) == pytest.approx(10.0 - 1010.0 * 0.0005)
    assert lp_pnl(1, 10, 101.0, None, 1010.0, None, None) is None


def test_verdicts_need_sample_and_ci():
    assert verdict(10, (1, 2)) == "insufficient data"
    assert verdict(100, (1, 2)) == "rewarded"
    assert verdict(100, (-2, -1)) == "not rewarded"
    assert verdict(100, (-1, 1)) == "break-even"


def test_bootstrap_ci_contains_sum():
    xs = [1.0, 2.0, -0.5, 0.7, 1.2] * 20
    lo, hi = bootstrap_ci(xs)
    assert lo < sum(xs) < hi


def test_annualised():
    assert annualised_bps(10.0, 10000.0, 24.0) == pytest.approx(10 / 10000 * 365 * 1e4)
    assert annualised_bps(10.0, None, 24.0) is None
