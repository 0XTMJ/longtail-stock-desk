-- Which CoinGecko RWAs were checked for a Solana token, so a restarted universe sweep resumes.
create table if not exists rwa_seen (
  rwa_id      text primary key,
  has_solana  boolean not null,
  checked_at  timestamptz not null default now()
);
