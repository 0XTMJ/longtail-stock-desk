import datetime as dt
import struct

import pytest

from collector.derive import unit_ratio
from collector.sources.onchain import (_b58encode, decode_meteora_dlmm, decode_orca, decode_raydium_clmm_config, parse_mint,
                                       parse_trade)

UTC = dt.timezone.utc


def test_orca_whirlpool_fee_layout():
    b = bytearray(200)
    struct.pack_into("<HH", b, 45, 3000, 1300)          # 0.30% fee, 13% of it to the protocol
    f = decode_orca(bytes(b))
    assert f["total"] == pytest.approx(0.003) and f["lp"] == pytest.approx(0.003 * 0.87)


def test_raydium_clmm_amm_config_layout():
    b = bytearray(120)
    struct.pack_into("<II", b, 43, 120000, 1000)        # protocol 12%, trade fee 0.10%
    struct.pack_into("<I", b, 53, 40000)                # fund 4%
    f = decode_raydium_clmm_config(bytes(b))
    assert f["total"] == pytest.approx(0.001) and f["lp"] == pytest.approx(0.00084)


def test_meteora_dlmm_base_fee():
    b = bytearray(200)
    struct.pack_into("<H", b, 8, 10000)                 # base_factor
    struct.pack_into("<H", b, 32, 500)                  # protocol share 5% (bps of fee)
    b[34] = 0                                           # base_fee_power_factor
    struct.pack_into("<H", b, 80, 10)                   # bin_step 10 -> base fee 0.1%
    f = decode_meteora_dlmm(bytes(b))
    assert f["total"] == pytest.approx(0.001) and f["lp"] == pytest.approx(0.00095)


def test_mint_multiplier_switches_at_effective_time():
    acct = {"owner": "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb", "data": {"parsed": {"info": {"decimals": 8, "supply": "1", "extensions": [
        {"extension": "scaledUiAmountConfig", "state": {"multiplier": "1.0017", "newMultiplier": "1.0028",
                                                         "newMultiplierEffectiveTimestamp": 1796175000}}]}}}}
    before = parse_mint("m", acct, dt.datetime(2026, 12, 1, tzinfo=UTC))
    after = parse_mint("m", acct, dt.datetime(2026, 12, 11, tzinfo=UTC))
    assert before["effective_mult"] == pytest.approx(1.0017) and after["effective_mult"] == pytest.approx(1.0028)
    plain = parse_mint("u", {"owner": "Tokenkeg", "data": {"parsed": {"info": {"decimals": 6, "supply": "1"}}}}, after)
    assert plain["effective_mult"] == 1.0 and plain["has_scaled_ui"] is False
    assert parse_mint("x", None, after) is None


def test_unit_ratio_refuses_unknown_units():
    assert unit_ratio(126.0, 125.5) == 1.0
    assert unit_ratio(3700 / 31.1034768, 3700.0) == pytest.approx(1 / 31.1034768)   # gram-of-gold token
    assert unit_ratio(0.5, 126.0) is None
    assert unit_ratio(None, 126.0) is None


def test_trade_parse_and_base58():
    t = parse_trade({"id": "solana_1_x_0_1", "attributes": {"block_timestamp": "2026-12-11T16:11:22Z", "kind": "buy",
                     "from_token_address": "A", "to_token_address": "B", "from_token_amount": "49.0", "to_token_amount": "0.388",
                     "price_from_in_usd": "1", "price_to_in_usd": "126", "volume_in_usd": "49"}}, "pool")
    assert t["ts"] == dt.datetime(2026, 12, 11, 16, 11, 22, tzinfo=UTC) and t["from_amount"] == 49.0
    assert _b58encode(b"\x00" * 32) == "1" * 32
