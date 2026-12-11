-- longtail-stock-desk: raw collection tables (append-only).

create table if not exists collector_runs (
  ts      timestamptz not null default now(),
  task    text not null,
  ok      boolean not null,
  n       integer,
  ms      integer,
  error   text,
  detail  jsonb
);
create index if not exists collector_runs_task_ts on collector_runs (task, ts desc);

-- Universe of Solana tokens for tokenized stocks / ETFs (from CoinGecko RWA endpoints).
create table if not exists universe (
  mint         text primary key,
  rwa_id       text not null,
  underlying   text,
  name         text,
  asset_type   text,
  token_id     text,
  token_symbol text,
  issuer_id    text,
  issuer_name  text,
  tier         text,            -- A / B / C
  tok_mcap     double precision,
  tok_vol      double precision,
  perp_vol     double precision,
  perp_oi      double precision,
  updated_at   timestamptz not null default now()
);

-- Token metadata snapshots (Jupiter price v3): price, decimals, liquidity, underlying stock price, multiplier.
create table if not exists token_meta (
  ts             timestamptz not null default now(),
  mint           text not null,
  usd_price      double precision,
  decimals       integer,
  liquidity      double precision,
  stock_price    double precision,
  stock_source   text,
  multiplier     double precision,
  new_multiplier double precision,
  raw            jsonb
);
create index if not exists token_meta_mint_ts on token_meta (mint, ts desc);

-- Reference prices from perp DEXs, oracles and CEX perps (one row per market per poll).
create table if not exists ref_prices (
  ts            timestamptz not null,
  source        text not null,   -- hyperliquid / lighter / aster / pacifica / ostium / pyth / coingecko_deriv
  venue         text not null,   -- e.g. hl:xyz, lighter, aster, pacifica, ostium, pyth
  market        text not null,   -- venue-native market id / symbol
  symbol        text,            -- normalised underlying ticker guess (e.g. NVDA); mapping refined later
  bid           double precision,
  ask           double precision,
  mid           double precision,
  mark          double precision,
  oracle        double precision,
  index_px      double precision,
  last          double precision,
  funding       double precision,
  open_interest double precision,
  volume_24h    double precision,
  extra         jsonb
);
create index if not exists ref_prices_symbol_ts on ref_prices (symbol, ts desc);
create index if not exists ref_prices_ts on ref_prices (ts desc);

-- Executable / indicative quotes from fill sources (Jupiter Metis, Jupiter Ultra/JupiterZ, Titan, DART, ...).
create table if not exists quotes (
  ts            timestamptz not null default now(),
  cycle_id      text not null,
  venue         text not null,   -- jupiter_metis / jupiter_ultra / titan / titan_dart
  provider      text,            -- router or provider id (metis, jupiterz, Titan, OndoRFQ, ...)
  mint          text not null,
  underlying    text,
  issuer        text,
  side          text not null,   -- buy (USDC->token) / sell (token->USDC)
  size_usd      double precision not null,
  in_mint       text,
  out_mint      text,
  in_amount     numeric,
  out_amount    numeric,
  in_usd        double precision,
  out_usd       double precision,
  price_impact  double precision,
  fee_bps       double precision,
  swap_type     text,
  route         jsonb,
  error         text,
  raw           jsonb
);
create index if not exists quotes_mint_ts on quotes (mint, ts desc);
create index if not exists quotes_cycle on quotes (cycle_id);
