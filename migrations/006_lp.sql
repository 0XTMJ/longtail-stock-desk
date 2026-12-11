-- Pool fee config read onchain (or a published default), and per-trade LP markouts.
create table if not exists pool_fees (
  pool        text primary key,
  dex         text,
  fee_total   double precision,     -- fraction of notional the trader pays
  fee_lp      double precision,     -- fraction that goes to LPs
  src         text,
  updated_at  timestamptz not null default now()
);

create table if not exists trade_markouts (
  trade_id     text primary key,
  pool         text not null,
  mint         text not null,
  underlying   text,
  ts           timestamptz not null,
  session      text,
  dir          smallint not null,           -- +1 trader bought the token from the pool, -1 sold to it
  qty_ui       double precision not null,   -- token UI amount (onchain multiplier applied)
  notional_usd double precision not null,
  px_ui        double precision not null,   -- USD per UI token
  fv0          double precision,
  fv_1m        double precision,
  fv_5m        double precision,
  fv_1h        double precision,
  fee_lp       double precision,            -- LP fee fraction used (null = unknown)
  fee_usd      double precision,
  edge0_usd    double precision,            -- LP P&L at the trade vs FV(t): includes the fee
  mo_1m_usd    double precision,            -- LP P&L marked to FV(t+1m)
  mo_5m_usd    double precision,
  mo_1h_usd    double precision,
  computed_at  timestamptz not null default now()
);
create index if not exists trade_markouts_pool_ts on trade_markouts (pool, ts);
create index if not exists trade_markouts_ts on trade_markouts (ts);
