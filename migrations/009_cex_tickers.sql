-- Where else each tokenized stock trades (CoinGecko /rwas/{id}/tickers?depth=true): spread and +/-2% depth per venue.
create table if not exists cex_tickers (
  ts            timestamptz not null default now(),
  rwa_id        text not null,
  exchange      text,
  exchange_id   text,
  base          text,
  target        text,
  coin_id       text,
  is_dex        boolean,
  last_usd      double precision,
  spread_pct    double precision,
  depth_up_usd  double precision,     -- cost to move the price up 2%
  depth_down_usd double precision,    -- cost to move the price down 2%
  volume_usd    double precision,
  last_traded_at timestamptz,
  is_stale      boolean,
  is_anomaly    boolean,
  trade_url     text
);
create index if not exists cex_tickers_rwa_ts on cex_tickers (rwa_id, ts desc);
