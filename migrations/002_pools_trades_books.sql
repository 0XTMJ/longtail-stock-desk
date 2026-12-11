-- Pools, pool trades, Manifest order books, derived fair value.

alter table universe add column if not exists rank_vol integer;          -- rank by tokenized 24h volume (CoinGecko)
alter table universe add column if not exists cg_price double precision;  -- CoinGecko aggregated tokenized price at refresh

-- Pool snapshots (CoinGecko onchain / GeckoTerminal): one row per pool per poll.
create table if not exists pools (
  ts             timestamptz not null default now(),
  pool           text not null,
  mint           text not null,          -- the universe mint this pool was found under
  dex            text,
  name           text,
  base_mint      text,
  quote_mint     text,
  base_price_usd double precision,
  quote_price_usd double precision,
  price_in_quote double precision,       -- base token price in quote tokens
  reserve_usd    double precision,
  vol_h1         double precision,
  vol_h24        double precision,
  tx_h24         integer,
  fee_pct        double precision,       -- pool_fee_percentage when CoinGecko provides it
  created_at     timestamptz,
  raw            jsonb
);
create index if not exists pools_pool_ts on pools (pool, ts desc);
create index if not exists pools_mint_ts on pools (mint, ts desc);

-- Pool trades (CoinGecko onchain / GeckoTerminal), deduplicated.
create table if not exists pool_trades (
  trade_id     text primary key,         -- CoinGecko trade id (unique per swap leg)
  pool         text not null,
  ts           timestamptz not null,
  block        bigint,
  tx_hash      text,
  trader       text,
  kind         text,                     -- buy / sell (of the pool's base token)
  from_mint    text,
  to_mint      text,
  from_amount  double precision,
  to_amount    double precision,
  from_usd_px  double precision,
  to_usd_px    double precision,
  volume_usd   double precision,
  anomalous    boolean,
  inserted_at  timestamptz not null default now()
);
create index if not exists pool_trades_pool_ts on pool_trades (pool, ts);
create index if not exists pool_trades_ts on pool_trades (ts);

-- Manifest top of book (all universe markets) and book walks (best market per mint).
create table if not exists manifest_books (
  ts         timestamptz not null default now(),
  market     text not null,
  base_mint  text not null,
  quote_mint text not null,
  bid        double precision,
  ask        double precision,
  last       double precision,
  base_vol   double precision,
  quote_vol  double precision,
  bids       jsonb,                    -- [[price, base_qty], ...] best first (only when walked)
  asks       jsonb
);
create index if not exists manifest_books_mint_ts on manifest_books (base_mint, ts desc);

-- Consensus fair value per underlying per minute (derived; recomputable from ref_prices).
create table if not exists fv (
  ts           timestamptz not null,
  underlying   text not null,
  fv           double precision,
  band_bps     double precision,       -- IQR / fv in bps
  n_sources    integer,
  confidence   text,                   -- high / low / none
  session      text,                   -- regular / extended / overnight / weekend
  sources      jsonb,                  -- per-source price, weight, deviation, kept/rejected reason
  primary key (underlying, ts)
);
create index if not exists fv_ts on fv (ts);

-- Token-2022 mint state read onchain (Solana RPC getMultipleAccounts, jsonParsed).
create table if not exists mint_info (
  mint             text primary key,
  program          text,
  decimals         integer,
  multiplier       double precision,     -- current scaledUiAmount multiplier (null when the extension is absent)
  new_multiplier   double precision,
  new_mult_at      timestamptz,
  effective_mult   double precision,     -- the multiplier in force now (new_multiplier once new_mult_at has passed; 1.0 only when the extension is absent)
  has_scaled_ui    boolean,
  paused           boolean,
  symbol           text,
  name             text,
  supply_raw       numeric,
  updated_at       timestamptz not null default now()
);
