import datetime as dt

import pytest

from collector.fv import FV, SourcePx, consensus, session, sources_from_refs, issuer_sources, venue_symbols

UTC = dt.timezone.utc


def sp(src, px, w=1.0):
    return SourcePx(src, px, w)


def test_consensus_basic_median_and_band():
    r = consensus([sp("a", 100.0), sp("b", 100.2), sp("c", 99.9), sp("d", 100.1)])
    assert r.confidence == "high" and r.n_sources == 4
    assert r.fv == pytest.approx(100.05)            # even count, equal weights: midpoint of the middle two
    assert 0 < r.band_bps < 30


def test_collision_rejects_other_asset_with_same_ticker():
    # e.g. a dead HIP-3 market still marked at an old price, or a crypto token sharing the ticker
    r = consensus([sp("hl:xyz", 126.0), sp("lighter", 126.1), sp("aster", 126.2), sp("hl:km", 211.0), sp("x", 0.5)])
    rej = {s["source"]: s["reason"] for s in r.sources if not s["kept"]}
    assert rej == {"hl:km": "collision", "x": "collision"}
    assert r.n_sources == 3 and r.fv == pytest.approx(126.1)


def test_mad_rejects_outlier_but_floor_keeps_tight_cluster():
    # all within 5 bps: MAD is tiny but the 50 bps floor keeps everyone
    r = consensus([sp("a", 100.00), sp("b", 100.03), sp("c", 100.05), sp("d", 99.98)])
    assert r.n_sources == 4
    # one source 3% away (inside the collision band) is a MAD outlier
    r = consensus([sp("a", 100.0), sp("b", 100.1), sp("c", 99.9), sp("d", 100.05), sp("e", 103.0)])
    assert [s["source"] for s in r.sources if not s["kept"]] == ["e"]
    assert r.fv == pytest.approx(100.025)


def test_weighted_median_follows_liquidity():
    r = consensus([sp("deep", 100.0, 9.0), sp("thin1", 100.4, 1.0), sp("thin2", 100.45, 1.0)])
    assert r.fv == pytest.approx(100.0)


def test_low_confidence_and_none():
    assert consensus([sp("a", 10.0), sp("b", 10.01)]).confidence == "low"
    assert consensus([]).confidence == "none" and consensus([]).fv is None
    assert consensus([sp("a", 0.0), sp("b", float("nan"))]).fv is None


def test_sessions_in_new_york_time():
    assert session(dt.datetime(2026, 12, 11, 15, 0, tzinfo=UTC)) == "regular"     # Fri 10:00 ET
    assert session(dt.datetime(2026, 12, 11, 22, 0, tzinfo=UTC)) == "extended"    # Fri 17:00 ET
    assert session(dt.datetime(2026, 12, 12, 2, 0, tzinfo=UTC)) == "weekend"      # Fri 21:00 ET
    assert session(dt.datetime(2026, 12, 13, 12, 0, tzinfo=UTC)) == "weekend"     # Sun 07:00 ET
    assert session(dt.datetime(2026, 12, 14, 3, 0, tzinfo=UTC)) == "overnight"    # Sun 22:00 ET
    assert session(dt.datetime(2026, 12, 14, 14, 30, tzinfo=UTC)) == "regular"    # Mon open
    assert session(dt.datetime(2026, 12, 15, 7, 0, tzinfo=UTC)) == "overnight"    # Tue 02:00 ET


def test_sources_from_refs_rules():
    ts = dt.datetime(2026, 12, 11, 16, 0, tzinfo=UTC)
    ms = int(ts.timestamp() * 1000)
    rows = [
        {"source": "hyperliquid", "venue": "hl:xyz", "market": "xyz:NVDA", "mid": 126.0, "volume_24h": 1e8, "extra": {}},
        {"source": "hyperliquid", "venue": "hl:km", "market": "km:NVDA", "mid": None, "mark": 211.0, "extra": {}},  # no book
        {"source": "aster", "venue": "aster", "market": "NVDAUSDT", "bid": 126.0, "ask": 126.2, "volume_24h": 5e6, "extra": {}},
        {"source": "aster", "venue": "aster", "market": "NVDAUSD1", "bid": 126.2, "ask": 126.4, "volume_24h": 1e6, "extra": {}},
        {"source": "aster", "venue": "aster", "market": "NVDAUSD", "mark": 125.98, "extra": {}},                   # index only
        {"source": "lighter", "venue": "lighter", "market": "110:NVDA", "mark": 126.1, "extra": {}},
        {"source": "ostium", "venue": "ostium", "market": "NVDA/USD", "mid": 126.0, "extra": {"is_market_open": False}},
        {"source": "pacifica", "venue": "pacifica", "market": "NVDA", "mid": 126.05, "extra": {"venue_ts": ms - 3600_000}},  # stale
    ]
    srcs = {s.source: s for s in sources_from_refs(rows, ts)}
    assert set(srcs) == {"hl:xyz", "aster", "lighter"}
    assert srcs["aster"].price == pytest.approx(126.2)      # median of the two book mids
    assert srcs["hl:xyz"].weight > srcs["lighter"].weight


def test_jupiter_stock_price_is_one_reference_that_never_votes():
    meta = [{"stock_price": 125.8, "stock_source": "xstocks"}, {"stock_price": 125.8, "stock_source": "ondo"}]
    srcs = issuer_sources(meta, dt.datetime(2026, 12, 11, 16, 0, tzinfo=UTC))
    assert len(srcs) == 1 and srcs[0].kind == "reference"
    r = consensus([sp("a", 126.7), sp("b", 126.8), sp("c", 126.75)] + srcs)
    assert r.n_sources == 3 and r.fv == pytest.approx(126.75)
    ref = [s for s in r.sources if s["source"] == "ref:jupiter_stock"][0]
    assert ref["kept"] is False and ref["reason"] == "reference_only" and ref["dev_bps"] == pytest.approx(-74.95, abs=0.1)
    # a reference alone never produces an FV
    assert consensus(srcs).fv is None


def test_aliases():
    assert "ANTHROPIC" in venue_symbols("ANT")
    assert "BRKB" in venue_symbols("BRK.B")


def test_cex_perps_fold_into_one_source_and_must_trade_in_the_minute():
    ts = dt.datetime(2026, 12, 11, 16, 0, tzinfo=UTC)
    now_s = int(ts.timestamp())
    rows = [
        {"source": "coingecko_deriv", "venue": "Binance (Futures)", "market": "NVDAUSDT", "last": 126.8, "volume_24h": 1.6e9,
         "extra": {"last_traded_at": now_s + 20}},
        {"source": "coingecko_deriv", "venue": "Bybit (Futures)", "market": "NVDAUSDT", "last": 126.9, "volume_24h": 4e8,
         "extra": {"last_traded_at": now_s - 30}},
        {"source": "coingecko_deriv", "venue": "XT.COM (Derivatives)", "market": "NVDA_USDT", "last": 125.0, "volume_24h": 4e8,
         "extra": {"last_traded_at": now_s - 300}},   # a 5-minute-old snapshot: not this minute
    ]
    srcs = sources_from_refs(rows, ts)
    assert len(srcs) == 1 and srcs[0].source == "cex_perps" and srcs[0].kind == "cex_perp"
    assert srcs[0].price == pytest.approx(126.8)       # volume-weighted median: Binance dominates
    assert srcs[0].detail["exchanges"] == 2
