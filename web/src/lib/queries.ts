import "server-only";
import { q, q1 } from "./db";

export type Token = {
  mint: string;
  underlying: string;
  name: string;
  token_symbol: string;
  issuer_name: string;
  asset_type: string | null;
  tier: string;
  rank_vol: number | null;
  tok_vol: number | null;
  tok_mcap: number | null;
  perp_vol: number | null;
  cg_price: number | null;
  rwa_id: string;
  decimals: number | null;
  effective_mult: number | null;
  has_scaled_ui: boolean | null;
};

export type FvRow = {
  ts: string;
  underlying: string;
  fv: number | null;
  band_bps: number | null;
  n_sources: number;
  confidence: string;
  session: string;
  sources: { source: string; price: number; kind: string; kept: boolean; reason?: string; dev_bps?: number; weight?: number }[];
};

export type QuoteCost = {
  ts: string;
  route: string;
  venue: string;
  provider: string | null;
  swap_type: string | null;
  side: string;
  size_usd: number;
  px: number | null;
  fv: number | null;
  fv_conf: string | null;
  cost_bps: number | null;
  cost_ex_fee_bps: number | null;
  fee_bps: number | null;
  ok: boolean;
  error: string | null;
  usd: number | null;
};

const TOKEN_COLS = `u.mint, u.underlying, u.name, u.token_symbol, u.issuer_name, u.asset_type, u.tier, u.rank_vol, u.tok_vol,
  u.tok_mcap, u.perp_vol, u.cg_price, u.rwa_id, mi.decimals, mi.effective_mult, mi.has_scaled_ui`;

export async function searchTokens(term: string, limit = 25): Promise<Token[]> {
  const t = `%${term.trim()}%`;
  return q<Token>(
    `select ${TOKEN_COLS} from universe u left join mint_info mi on mi.mint = u.mint
     where $1 = '%%' or u.token_symbol ilike $1 or u.underlying ilike $1 or u.name ilike $1 or u.issuer_name ilike $1 or u.mint = $2
     order by (u.underlying ilike $2) desc, u.tier, u.rank_vol nulls last, u.issuer_name limit $3`,
    [t, term.trim(), limit],
  );
}

export async function token(mint: string): Promise<Token | null> {
  return q1<Token>(`select ${TOKEN_COLS} from universe u left join mint_info mi on mi.mint = u.mint where u.mint = $1`, [mint]);
}

export async function siblings(underlying: string): Promise<Token[]> {
  return q<Token>(`select ${TOKEN_COLS} from universe u left join mint_info mi on mi.mint = u.mint where u.underlying = $1
                   order by u.issuer_name`, [underlying]);
}

export async function latestFv(underlying: string): Promise<FvRow | null> {
  return q1<FvRow>(`select * from fv where underlying = $1 order by ts desc limit 1`, [underlying]);
}

export async function fvSeries(underlying: string, hours = 48) {
  return q<{ ts: string; fv: number | null; band_bps: number | null; n_sources: number; confidence: string; session: string }>(
    `select ts, fv, band_bps, n_sources, confidence, session from fv
     where underlying = $1 and ts > now() - make_interval(hours => $2::int) order by ts`,
    [underlying, hours],
  );
}

const ROUTE = `case when venue = 'titan' then 'titan:' || coalesce(provider, '?') else venue end`;

/** Latest quote per route x side x size within the last 45 minutes. */
export async function latestQuotes(mint: string): Promise<QuoteCost[]> {
  return q<QuoteCost>(
    `select distinct on (${ROUTE}, side, size_usd) ${ROUTE} as route, ts, venue, provider, swap_type, side, size_usd, px, fv, fv_conf,
            cost_bps, cost_ex_fee_bps, fee_bps, ok, error, usd
     from quote_costs where mint = $1 and ts > now() - interval '45 minutes'
     order by ${ROUTE}, side, size_usd, ts desc`,
    [mint],
  );
}

/** Median cost per route by session over the whole collection window. */
export async function costHistory(mint: string, side: string, size: number) {
  return q<{ route: string; session: string; n: number; n_ok: number; p50: number | null; p10: number | null; p90: number | null }>(
    `select ${ROUTE} as route, session, count(*)::int n, count(*) filter (where ok)::int n_ok,
            percentile_cont(0.5) within group (order by cost_bps) p50,
            percentile_cont(0.1) within group (order by cost_bps) p10,
            percentile_cont(0.9) within group (order by cost_bps) p90
     from quote_costs where mint = $1 and side = $2 and size_usd = $3
     group by 1, 2 order by 1, 2`,
    [mint, side, size],
  );
}

export async function costSeries(mint: string, side: string, size: number, hours = 72) {
  return q<{ ts: string; route: string; cost_bps: number | null }>(
    `select date_trunc('minute', ts) ts, ${ROUTE} as route, cost_bps from quote_costs
     where mint = $1 and side = $2 and size_usd = $3 and ts > now() - make_interval(hours => $4::int) and cost_bps is not null
     order by ts`,
    [mint, side, size, hours],
  );
}

export async function manifestBook(mint: string) {
  return q1<{ ts: string; market: string; bid: number | null; ask: number | null; bids: [number, number][] | null; asks: [number, number][] | null }>(
    `select ts, market, bid, ask, bids, asks from manifest_books
     where base_mint = $1 and bids is not null and ts > now() - interval '3 hours' order by ts desc limit 1`,
    [mint],
  );
}

export async function manifestMarkets(mint: string) {
  return q<{ market: string; quote_mint: string; bid: number | null; ask: number | null; quote_vol: number | null }>(
    `select distinct on (market) market, quote_mint, bid, ask, quote_vol from manifest_books
     where base_mint = $1 and ts > now() - interval '1 hour' order by market, ts desc`,
    [mint],
  );
}

export async function poolsFor(mint: string) {
  return q<{ pool: string; dex: string; name: string; reserve_usd: number | null; vol_h24: number | null; tx_h24: number | null; fee_pct: number | null; ts: string }>(
    `select distinct on (pool) pool, dex, name, reserve_usd, vol_h24, tx_h24, fee_pct, ts from pools
     where mint = $1 and ts > now() - interval '2 days' order by pool, ts desc`,
    [mint],
  );
}

export async function freshness() {
  return q<{ task: string; last_ok: string | null; n: number | null; runs_24h: number; fails_24h: number }>(
    `select task, max(ts) filter (where ok) last_ok,
            (array_agg(n order by ts desc) filter (where ok))[1] n,
            count(*) filter (where ts > now() - interval '24 hours')::int runs_24h,
            count(*) filter (where not ok and ts > now() - interval '24 hours')::int fails_24h
     from collector_runs where ts > now() - interval '7 days' group by task order by task`,
  );
}

export async function universeCounts() {
  return q1<{ mints: number; underlyings: number; a: number; b: number; c: number; issuers: number }>(
    `select count(*)::int mints, count(distinct underlying)::int underlyings,
            count(distinct underlying) filter (where tier = 'A')::int a,
            count(distinct underlying) filter (where tier = 'B')::int b,
            count(distinct underlying) filter (where tier = 'C')::int c,
            count(distinct issuer_name)::int issuers from universe`,
  );
}

export async function dataCounts() {
  return q1<{ quotes: number; refs: number; fv_minutes: number; trades: number; pools: number; books: number; since: string }>(
    `select (select count(*) from quotes)::int quotes,
            (select count(*) from ref_prices)::int refs,
            (select count(*) from fv)::int fv_minutes,
            (select count(*) from pool_trades)::int trades,
            (select count(distinct pool) from pools)::int pools,
            (select count(distinct market) from manifest_books)::int books,
            (select min(ts) from ref_prices) since`,
  );
}

export type FillMapRow = {
  mint: string;
  underlying: string;
  token_symbol: string;
  issuer_name: string;
  tier: string;
  asset_type: string | null;
  tok_vol: number | null;
  fv_conf: string | null;
  quoted: boolean;
  any_route: boolean;
  best_buy: number | null;
  best_buy_route: string | null;
  best_sell: number | null;
  best_sell_route: string | null;
  amm_buy: number | null;
  rfq_buy: number | null;
  last_ts: string | null;
};

/** Best all-in cost vs FV per token at one size, from each route's latest quote (13 h window covers tier C). */
export async function fillMap(size: number, tiers: string[] = ["A", "B", "C"]): Promise<FillMapRow[]> {
  return q<FillMapRow>(
    `with latest as (
       select distinct on (mint, route, side) mint, route, provider, side, cost_bps, ok, ts, fv_conf
       from (select *, ${ROUTE} as route from quote_costs where size_usd = $1 and ts > now() - interval '13 hours') x
       order by mint, route, side, ts desc)
     select u.mint, u.underlying, u.token_symbol, u.issuer_name, u.tier, u.asset_type, u.tok_vol,
            max(l.fv_conf) fv_conf, count(l.mint) > 0 quoted, coalesce(bool_or(l.ok), false) any_route,
            min(l.cost_bps) filter (where l.side = 'buy') best_buy,
            (array_agg(l.route || coalesce(':' || l.provider, '') order by l.cost_bps) filter (where l.side = 'buy' and l.cost_bps is not null))[1] best_buy_route,
            min(l.cost_bps) filter (where l.side = 'sell') best_sell,
            (array_agg(l.route || coalesce(':' || l.provider, '') order by l.cost_bps) filter (where l.side = 'sell' and l.cost_bps is not null))[1] best_sell_route,
            min(l.cost_bps) filter (where l.side = 'buy' and l.route = 'jupiter_metis') amm_buy,
            min(l.cost_bps) filter (where l.side = 'buy' and l.provider = 'jupiterz') rfq_buy,
            max(l.ts) last_ts
     from universe u left join latest l on l.mint = u.mint
     where u.tier = any($2)
     group by u.mint, u.underlying, u.token_symbol, u.issuer_name, u.tier, u.asset_type, u.tok_vol, u.rank_vol
     order by u.tier, u.rank_vol nulls last, u.issuer_name`,
    [size, tiers],
  );
}
