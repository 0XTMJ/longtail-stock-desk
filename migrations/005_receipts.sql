-- Real executions signed by a user's wallet through the app (Jupiter Ultra), quote vs fill vs FV.
create table if not exists receipts (
  id                 bigserial primary key,
  ts                 timestamptz not null default now(),
  wallet             text not null,
  mint               text not null,
  underlying         text,
  side               text not null,
  size_usd           double precision,
  venue              text not null,          -- jupiter_ultra
  router             text,                   -- metis / jupiterz / okx / ...
  request_id         text,
  in_amount          numeric,
  quoted_out         numeric,
  actual_in          numeric,
  actual_out         numeric,
  fee_bps            double precision,
  fv                 double precision,
  fv_conf            text,
  quoted_px          double precision,       -- USD per UI token from the quote
  actual_px          double precision,       -- USD per UI token from the executed amounts
  quoted_cost_bps    double precision,
  actual_cost_bps    double precision,
  slippage_bps       double precision,       -- actual vs quoted (positive = worse)
  signature          text,
  status             text,
  error              text,
  raw                jsonb
);
create index if not exists receipts_ts on receipts (ts desc);
