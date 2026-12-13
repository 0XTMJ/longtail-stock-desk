-- LP P&L per UTC day, to show whether a pool's verdict holds day after day or rests on one day.
alter table lp_stats add column if not exists by_day jsonb;
