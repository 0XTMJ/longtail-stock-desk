-- Cross-checks against a venue's own data, and a volume check for the screen.

-- Latest 24h stats a DEX reports for its own pool (Meteora DLMM data API): used to calibrate our fee model
-- (onchain base fee vs fees the venue says LPs earned) and as a third volume reference.
create table if not exists venue_pool_stats (
  pool              text not null,
  source            text not null,            -- 'meteora_dlmm'
  vol_24h           double precision,
  fees_lp_24h       double precision,         -- fees paid to LPs (protocol share excluded)
  fees_protocol_24h double precision,
  base_fee_pct      double precision,         -- % of notional, as the venue reports it
  protocol_fee_pct  double precision,         -- % of the fee taken by the protocol
  dynamic_fee_pct   double precision,         -- current variable fee, % of notional
  tvl               double precision,
  updated_at        timestamptz not null default now(),
  primary key (pool, source)
);

-- Volume check: CoinGecko's reported 24h volume vs the trades we collected for the same 24 hours.
alter table lp_screen add column if not exists vol_trades_24h double precision;
alter table lp_screen add column if not exists vol_ratio      double precision;   -- CoinGecko vol_h24 / collected
alter table lp_screen add column if not exists vol_flag       text;               -- 'cg_high' / 'cg_low' / null
