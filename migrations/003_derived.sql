-- Derived tables: quote costs against FV.
alter table quotes add column if not exists id bigserial;
create unique index if not exists quotes_id on quotes (id);

create table if not exists quote_costs (
  quote_id        bigint primary key,
  ts              timestamptz not null,
  cycle_id        text,
  mint            text not null,
  underlying      text,
  issuer          text,
  venue           text not null,
  provider        text,
  swap_type       text,
  side            text not null,
  size_usd        double precision not null,
  usd             double precision,          -- USDC actually in (buy) / out (sell)
  qty_ui          double precision,          -- token UI amount out (buy) / in (sell), multiplier applied
  px              double precision,          -- effective USD per UI token, all-in
  fee_bps         double precision,          -- router fee included in px (Ultra: 10 bps)
  fv              double precision,
  fv_ts           timestamptz,
  fv_conf         text,
  unit_ratio      double precision,          -- UI tokens per share (1.0 for stock tokens); null when unverified
  cost_bps        double precision,          -- all-in cost against FV (positive = worse than FV); null unless FV high-confidence
  cost_ex_fee_bps double precision,          -- cost_bps minus the router fee
  session         text,
  ok              boolean not null,          -- quote returned a route
  error           text
);
create index if not exists quote_costs_mint_ts on quote_costs (mint, ts desc);
create index if not exists quote_costs_ts on quote_costs (ts);
create index if not exists quote_costs_underlying_ts on quote_costs (underlying, ts desc);
