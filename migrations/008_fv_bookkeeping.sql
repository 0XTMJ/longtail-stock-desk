-- Which minutes have reference polls, and which have had their FV computed (so gaps are never skipped).
create table if not exists ref_minutes (m timestamptz primary key);
create table if not exists fv_done (m timestamptz primary key, computed_at timestamptz not null default now());
insert into ref_minutes select distinct date_trunc('minute', ts) from ref_prices where source <> 'coingecko_deriv'
  on conflict do nothing;
insert into fv_done select distinct ts from fv on conflict do nothing;
