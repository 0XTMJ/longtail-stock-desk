import "server-only";
import { q, q1, qSlow } from "./db";

/** Stale-while-revalidate cache for heavy multi-day aggregates: after the first load a page view never waits on them.
 *  Kept on globalThis, like the pool, so every bundle in the process shares it. */
const gc = globalThis as unknown as { __swr?: Map<string, { at: number; val: Promise<unknown> }> };
const cache = gc.__swr ?? (gc.__swr = new Map());

/** A secondary block's data: if it fails or takes longer than `ms`, render without it (null) instead of failing the
 *  whole page. A cached query keeps running in the background and fills the cache for the next view. */
export async function soft<T>(p: Promise<T>, ms = 6000): Promise<T | null> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((res) => { t = setTimeout(() => res(null), ms); });
  try {
    return await Promise.race([p, late]);
  } catch (e) {
    console.error("soft query failed:", e instanceof Error ? e.message : e);
    return null;
  } finally {
    clearTimeout(t);
  }
}
function swr<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.val as Promise<T>;
  const fresh = fn();
  fresh.then(
    () => cache.set(key, { at: Date.now(), val: fresh }),
    () => { if (cache.get(key)?.val === fresh) cache.delete(key); },
  );
  if (hit) {
    hit.at = Date.now(); // one refresh at a time; keep serving the old value until it lands
    return hit.val as Promise<T>;
  }
  cache.set(key, { at: Date.now(), val: fresh });
  return fresh;
}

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

/** Latest quote per route x side x size within the last 45 minutes. px is per underlying unit (per share, per oz for gram-gold tokens)
 *  when the collector verified the unit ratio; otherwise per UI token, and cost_bps is null. */
export async function latestQuotes(mint: string): Promise<QuoteCost[]> {
  return q<QuoteCost>(
    `select distinct on (${ROUTE}, side, size_usd) ${ROUTE} as route, ts, venue, provider, swap_type, side, size_usd,
            px / coalesce(unit_ratio, 1) px, fv, fv_conf,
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
    `select distinct on (p.pool) p.pool, p.dex, p.name, p.reserve_usd, p.vol_h24, p.tx_h24,
            coalesce(pf.fee_total * 100, p.fee_pct) fee_pct, p.ts from pools p left join pool_fees pf on pf.pool = p.pool
     where p.mint = $1 and p.ts > now() - interval '2 days' order by p.pool, p.ts desc`,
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

// ------------------------------------------------------------------------------------------ consistency
export async function underlyingsWithFv() {
  return q<{ underlying: string; n: number; band: number | null; conf: string; tier: string | null }>(
    `select f.underlying, f.n_sources n, f.band_bps band, f.confidence conf,
            (select min(tier) from universe u where u.underlying = f.underlying) tier
     from fv f where f.ts = (select max(ts) from fv) order by tier nulls last, n desc`,
  );
}

/** Dispersion: how well-defined is the price, by session and tier. */
export async function dispersionBySession() {
  return swr("dispersionBySession", 600_000, () => qSlow<{ tier: string; session: string; names: number; n_med: number; band_med: number | null; high_share: number }>(
    `select u.tier, f.session, count(distinct f.underlying)::int names,
            percentile_cont(0.5) within group (order by f.n_sources) n_med,
            percentile_cont(0.5) within group (order by f.band_bps) band_med,
            avg((f.confidence = 'high')::int)::float high_share
     from fv f join (select underlying, min(tier) tier from universe group by 1) u on u.underlying = f.underlying
     group by 1, 2 order by 1, 2`,
  ));
}

/** Universe coverage: how many underlyings have any reference price / a high-confidence FV right now. */
export async function fvCoverage() {
  return q<{ tier: string; names: number; with_fv: number; high: number }>(
    `with latest as (select underlying, confidence from fv where ts > now() - interval '5 minutes'
                     and ts = (select max(ts) from fv))
     select u.tier, count(*)::int names, count(l.underlying)::int with_fv, count(*) filter (where l.confidence = 'high')::int high
     from (select underlying, min(tier) tier from universe group by 1) u left join latest l on l.underlying = u.underlying
     group by 1 order by 1`,
  );
}

/** Cross-issuer gaps: each issuer token's executable mid and Jupiter price vs FV.
 *  Mid = best $1k buy and best $1k sell across every provider in the last 15 min of quotes for that mint
 *  (one Jupiter and one Titan cycle), so one provider's broken route can't set the mid. Prices are divided by the
 *  collector's verified unit ratio (tokens per share or per oz); quotes without one are left out. */
export async function issuerGaps(underlying: string) {
  return q<{ mint: string; token_symbol: string; issuer_name: string; buy_px: number | null; sell_px: number | null; buy_cost: number | null;
             sell_cost: number | null; jup_px: number | null; unit_ratio: number | null; fv: number | null; fv_conf: string | null; ts: string | null }>(
    `select u.mint, u.token_symbol, u.issuer_name,
            (select min(px / unit_ratio) from quote_costs q where q.mint = u.mint and side = 'buy' and size_usd = 1000 and ok and px > 0 and unit_ratio > 0
               and q.ts > (select max(ts) from quote_costs l where l.mint = u.mint) - interval '15 minutes') buy_px,
            (select max(px / unit_ratio) from quote_costs q where q.mint = u.mint and side = 'sell' and size_usd = 1000 and ok and px > 0 and unit_ratio > 0
               and q.ts > (select max(ts) from quote_costs l where l.mint = u.mint) - interval '15 minutes') sell_px,
            (select min(cost_bps) from quote_costs q where q.mint = u.mint and side = 'buy' and size_usd = 1000 and ts > now() - interval '13 hours') buy_cost,
            (select min(cost_bps) from quote_costs q where q.mint = u.mint and side = 'sell' and size_usd = 1000 and ts > now() - interval '13 hours') sell_cost,
            (select usd_price from token_meta t where t.mint = u.mint order by ts desc limit 1) jup_px,
            (select unit_ratio from quote_costs q where q.mint = u.mint order by ts desc limit 1) unit_ratio,
            f.fv, f.confidence fv_conf,
            (select ts from quote_costs q where q.mint = u.mint order by ts desc limit 1) ts
     from universe u
     left join lateral (select fv, confidence from fv where fv.underlying = u.underlying order by ts desc limit 1) f on true
     where u.underlying = $1 order by u.issuer_name`,
    [underlying],
  );
}

export async function sourceDevSeries(underlying: string, hours = 24) {
  return q<{ ts: string; source: string; dev: number | null }>(
    `select f.ts, s->>'source' source, (s->>'dev_bps')::float dev
     from fv f, jsonb_array_elements(f.sources) s
     where f.underlying = $1 and f.ts > now() - make_interval(hours => $2::int) and extract(minute from f.ts)::int % 5 = 0
     order by f.ts`,
    [underlying, hours],
  );
}

/** Per-source deviation from FV across the universe, by session: who leads, who lags. */
export async function sourceBias() {
  return swr("sourceBias", 600_000, () => qSlow<{ source: string; session: string; n: number; med_abs: number | null; med: number | null; rejected: number }>(
    `select s->>'source' source, f.session, count(*)::int n,
            percentile_cont(0.5) within group (order by abs((s->>'dev_bps')::float)) med_abs,
            percentile_cont(0.5) within group (order by (s->>'dev_bps')::float) med,
            avg((not (s->>'kept')::boolean and coalesce(s->>'reason', '') <> 'reference_only')::int)::float rejected
     from fv f, jsonb_array_elements(f.sources) s
     where f.ts > now() - interval '7 days' and f.confidence = 'high' and (s->>'dev_bps') is not null
     group by 1, 2 having count(*) > 50 order by 1, 2`,
  ));
}

/** Weekend scoreboard: which source's last pre-open price best predicted the Monday open. */
export async function weekendScoreboard(preOpen: string, openFrom: string, openTo: string, fridayClose: string) {
  // A past weekend never changes: cache it for a day.
  return swr(`weekend:${preOpen}`, 86_400_000, () => qSlow<{ source: string; names: number; med_err_bps: number | null; naive_err_bps: number | null; beat_naive: number; dir_hit: number | null }>(
    `with op as (select underlying, avg(fv) open_px from fv where ts >= $2 and ts < $3 and confidence = 'high' group by 1),
          fri as (select distinct on (underlying) underlying, fv fri_px from fv where ts <= $4 and ts > $4::timestamptz - interval '3 hours'
                  and confidence = 'high' order by underlying, ts desc),
          pre as (select distinct on (f.underlying, s->>'source') f.underlying, s->>'source' src, (s->>'price')::float px
                  from fv f, jsonb_array_elements(f.sources) s
                  where f.ts <= $1 and f.ts > $1::timestamptz - interval '30 minutes' and coalesce(s->>'reason', '') not in ('collision')
                  order by f.underlying, s->>'source', f.ts desc),
          tok as (select distinct on (u.underlying, u.issuer_name) u.underlying, 'tokenized:' || lower(u.issuer_name) src, t.usd_price px
                  from token_meta t join universe u on u.mint = t.mint
                  where t.ts <= $1 and t.ts > $1::timestamptz - interval '30 minutes' and u.tier in ('A', 'B')
                  order by u.underlying, u.issuer_name, t.ts desc),
          allp as (select * from pre union all select * from tok)
     select a.src source, count(*)::int names,
            percentile_cont(0.5) within group (order by abs(a.px / op.open_px - 1) * 1e4) med_err_bps,
            percentile_cont(0.5) within group (order by abs(fri.fri_px / op.open_px - 1) * 1e4) naive_err_bps,
            avg((abs(a.px / op.open_px - 1) < abs(fri.fri_px / op.open_px - 1))::int)::float beat_naive,
            avg((sign(a.px - fri.fri_px) = sign(op.open_px - fri.fri_px))::int) filter (where op.open_px <> fri.fri_px)::float dir_hit
     from allp a join op on op.underlying = a.underlying join fri on fri.underlying = a.underlying
     where a.px / op.open_px between 0.7 and 1.3
     group by 1 having count(*) >= 3 order by med_err_bps`,
    [preOpen, openFrom, openTo, fridayClose],
  ));
}

// ------------------------------------------------------------------------------------------ LP
export type LpStats = {
  pool: string; mint: string; underlying: string; token_symbol: string; issuer: string; dex: string; name: string;
  n_trades: number; n_marked: number; volume_usd: number; fee_lp: number | null; fee_src: string | null; fee_usd: number | null;
  edge0_usd: number | null; mo_1m_usd: number | null; mo_5m_usd: number | null; mo_1h_usd: number | null;
  ci_lo: number | null; ci_hi: number | null; avg_liq: number | null; hours: number; fee_apr_bps: number | null;
  net_apr_bps: number | null; verdict: string; first_ts: string; last_ts: string; updated_at: string;
  by_session: Record<string, { n: number; volume: number; fee: number; edge0: number; mo_5m: number; mo_1h: number }> | null;
  by_size: Record<string, { n: number; volume: number; fee: number; edge0: number; mo_5m: number; mo_1h: number }> | null;
  by_day: Record<string, { n: number; volume: number; fee: number; edge0: number; mo_5m: number; mo_1h: number }> | null;
};

/** Days (UTC) with at least `min` marked trades, and how many of them the pool's LPs ended ahead (net 1h markout > 0). */
export function daysAhead(s: Pick<LpStats, "by_day">, min = 10): { ahead: number; days: number } {
  const ds = Object.values(s.by_day ?? {}).filter((d) => d.n >= min);
  return { ahead: ds.filter((d) => d.mo_1h > 0).length, days: ds.length };
}

export type LpVsHold = {
  t0: string; t1: string; b0: number; b1: number; q0: number; q1: number; liq: number | null; vol: number | null; mo: number | null;
  n: number; fee_lp: number | null;
};

/** Inputs for "LP vs holding" on one pool: CoinGecko pool snapshots (USD prices of both tokens) at the start and end of the
 * marked-trade window, average liquidity between them, and the marked trades in between. */
export async function lpVsHold(pool: string): Promise<LpVsHold | null> {
  return q1<LpVsHold>(
    `with w as (select min(ts) t0, max(ts) t1 from trade_markouts where pool = $1 and fv0 is not null),
          s0 as (select p.ts, p.base_price_usd b, p.quote_price_usd q from pools p, w
                 where p.pool = $1 and p.ts >= w.t0 and p.base_price_usd > 0 and p.quote_price_usd > 0 order by p.ts limit 1),
          s1 as (select p.ts, p.base_price_usd b, p.quote_price_usd q from pools p, w
                 where p.pool = $1 and p.ts <= w.t1 and p.base_price_usd > 0 and p.quote_price_usd > 0 order by p.ts desc limit 1)
     select s0.ts t0, s1.ts t1, s0.b b0, s1.b b1, s0.q q0, s1.q q1,
            (select avg(reserve_usd) from pools p where p.pool = $1 and p.ts between s0.ts and s1.ts) liq,
            (select sum(notional_usd) from trade_markouts m where m.pool = $1 and m.fv0 is not null and m.ts >= s0.ts and m.ts < s1.ts) vol,
            (select sum(mo_1h_usd) from trade_markouts m where m.pool = $1 and m.fv0 is not null and m.ts >= s0.ts and m.ts < s1.ts) mo,
            (select count(*)::int from trade_markouts m where m.pool = $1 and m.fv0 is not null and m.ts >= s0.ts and m.ts < s1.ts) n,
            (select fee_lp from pool_fees where pool = $1) fee_lp
     from s0, s1 where s1.ts > s0.ts + interval '12 hours'`,
    [pool],
  );
}

/** Venues with no LP behind the price (bonding curves, order books, proprietary market makers): same list as the screen in
 * collector/derive.py. Their markouts still exist per pool, but they are not "LPs" and stay out of every LP count. */
export const NON_LP_DEXES = ["pump-fun", "manifest", "zerofi", "hadron", "humidifi", "raydium-launchlab", "meteora-dbc", "stonkfun",
  "letsbonk-fun"];

export async function lpList(): Promise<LpStats[]> {
  return q<LpStats>(
    `select * from lp_stats where n_trades > 0 and coalesce(dex, '') <> all($1) order by volume_usd desc nulls last limit 300`,
    [NON_LP_DEXES],
  );
}

export type LpBucket = {
  dim: "all" | "dex" | "size" | "age"; bucket: string; ord: number; n: number; rewarded: number; not_rewarded: number; break_even: number;
  ahead: number; med_bps: number | null; p10_bps: number | null; p90_bps: number | null; worst_bps: number | null; best_bps: number | null;
  volume: number | null;
};

/** How often LPs come out ahead, across every pool with a verdict, by DEX, current liquidity and pool age.
 * bps = net LP P&L marked 1h after each trade ÷ pool volume, the same figure as the pool table. */
export async function lpScoreboard(): Promise<LpBucket[]> {
  return q<LpBucket>(
    `with s as (
       select s.dex, s.verdict, s.volume_usd, s.mo_1h_usd / nullif(s.volume_usd, 0) * 1e4 bps, p.reserve_usd,
              extract(epoch from now() - p.created_at) / 86400 age_d
       from lp_stats s
       left join lateral (select reserve_usd, created_at from pools where pools.pool = s.pool order by ts desc limit 1) p on true
       where s.n_trades > 0 and s.verdict <> 'insufficient data' and coalesce(s.dex, '') <> all($1)),
     b as (
       select 'all' dim, 'All pools' bucket, 0 ord, s.* from s
       union all select 'dex', coalesce(dex, 'unknown'), 0, s.* from s
       union all select 'size',
         case when reserve_usd is null then 'unknown' when reserve_usd < 1e4 then 'under $10k' when reserve_usd < 1e5 then '$10k–$100k'
              when reserve_usd < 1e6 then '$100k–$1M' else '$1M and over' end,
         case when reserve_usd is null then 9 when reserve_usd < 1e4 then 1 when reserve_usd < 1e5 then 2 when reserve_usd < 1e6 then 3 else 4 end,
         s.* from s
       union all select 'age',
         case when age_d is null then 'unknown' when age_d < 30 then 'under 1 month' when age_d < 90 then '1–3 months'
              when age_d < 365 then '3–12 months' else 'over a year' end,
         case when age_d is null then 9 when age_d < 30 then 1 when age_d < 90 then 2 when age_d < 365 then 3 else 4 end,
         s.* from s)
     select dim, bucket, ord, count(*)::int n,
            count(*) filter (where verdict = 'rewarded')::int rewarded,
            count(*) filter (where verdict = 'not rewarded')::int not_rewarded,
            count(*) filter (where verdict = 'break-even')::int break_even,
            count(*) filter (where bps > 0)::int ahead,
            percentile_cont(0.5) within group (order by bps) med_bps,
            percentile_cont(0.1) within group (order by bps) p10_bps,
            percentile_cont(0.9) within group (order by bps) p90_bps,
            min(bps) worst_bps, max(bps) best_bps, sum(volume_usd) volume
     from b group by dim, bucket, ord
     order by case dim when 'all' then 0 when 'dex' then 1 when 'size' then 2 else 3 end, ord, count(*) desc, bucket`,
    [NON_LP_DEXES],
  );
}

export async function lpPool(pool: string): Promise<LpStats | null> {
  return q1<LpStats>(`select * from lp_stats where pool = $1`, [pool]);
}

export async function poolMeta(pool: string) {
  return q1<{ pool: string; mint: string; dex: string; name: string; reserve_usd: number | null; vol_h24: number | null; tx_h24: number | null;
              fee_total: number | null; fee_lp: number | null; src: string | null; ts: string; vol_flag: string | null }>(
    `select p.pool, p.mint, p.dex, p.name, p.reserve_usd, p.vol_h24, p.tx_h24, pf.fee_total, pf.fee_lp, pf.src, p.ts, sc.vol_flag
     from pools p left join pool_fees pf on pf.pool = p.pool left join lp_screen sc on sc.pool = p.pool
     where p.pool = $1 order by p.ts desc limit 1`,
    [pool],
  );
}

/** Cumulative LP P&L components through time (hourly), for one pool. */
export async function lpCumulative(pool: string) {
  return q<{ ts: string; fee: number; edge0: number; mo_5m: number; mo_1h: number; volume: number; n: number }>(
    `select date_trunc('hour', ts) ts, coalesce(sum(fee_usd), 0) fee, coalesce(sum(edge0_usd), 0) edge0,
            coalesce(sum(mo_5m_usd), 0) mo_5m, coalesce(sum(mo_1h_usd), 0) mo_1h, sum(notional_usd) volume, count(*)::int n
     from trade_markouts where pool = $1 and fv0 is not null group by 1 order by 1`,
    [pool],
  );
}

export async function screen() {
  return q<{ pool: string; mint: string; underlying: string; token_symbol: string; issuer: string; dex: string; name: string;
             liquidity: number | null; vol_h24: number | null; turnover: number | null; fee_lp: number | null; net_apr_bps: number | null;
             verdict: string | null; fv_sources: number | null; fv_band_bps: number | null; sigma_ann: number | null; lvr_apr_bps: number | null;
             hedge_venue: string | null; hedge_vol_24h: number | null; rfq_crossover: number | null; capacity_usd: number | null;
             category: string; reason: string; updated_at: string;
             vol_trades_24h: number | null; vol_ratio: number | null; vol_flag: string | null }>(
    `select * from lp_screen order by case category when 'lp_hedged' then 0 when 'lp_unhedged' then 1 when 'insufficient' then 2
       when 'avoid' then 3 else 4 end, net_apr_bps desc nulls last, vol_h24 desc nulls last`,
  );
}

/** Fee model check: onchain base LP fee vs the fees Meteora reports LPs earned, per Meteora DLMM pool (latest 24h),
 * with Meteora's, CoinGecko's and our collected 24h volume side by side. */
export async function meteoraCheck() {
  return q<{ pool: string; name: string | null; base_lp: number | null; eff_lp: number | null; vol_meteora: number | null;
             vol_cg: number | null; vol_collected: number | null; used_lp: number | null; used_src: string | null; updated_at: string }>(
    `select v.pool, coalesce(s.name, p.name) name,
            v.base_fee_pct / 100 * (1 - coalesce(v.protocol_fee_pct, 0) / 100) base_lp,
            v.fees_lp_24h / nullif(v.vol_24h, 0) eff_lp, v.vol_24h vol_meteora, sc.vol_h24 vol_cg, sc.vol_trades_24h vol_collected,
            pf.fee_lp used_lp, pf.src used_src, v.updated_at
     from venue_pool_stats v
     left join lp_stats s on s.pool = v.pool
     left join lp_screen sc on sc.pool = v.pool
     left join pool_fees pf on pf.pool = v.pool
     left join lateral (select name from pools where pools.pool = v.pool order by ts desc limit 1) p on true
     where v.source = 'meteora_dlmm' and v.updated_at > now() - interval '1 day' and coalesce(v.vol_24h, 0) >= 1000
     order by v.vol_24h desc`,
  );
}

export async function receipts() {
  return q<{ id: number; ts: string; wallet: string; mint: string; underlying: string | null; side: string; size_usd: number | null;
             router: string | null; fv: number | null; fv_conf: string | null; quoted_px: number | null; actual_px: number | null;
             quoted_cost_bps: number | null; actual_cost_bps: number | null; slippage_bps: number | null; signature: string | null;
             status: string | null; error: string | null; token_symbol: string | null; issuer_name: string | null }>(
    `select r.*, u.token_symbol, u.issuer_name from receipts r left join universe u on u.mint = r.mint where r.signature is not null order by r.ts desc limit 200`,
  );
}

/** CEX spot venues for the same RWA (CoinGecko RWA tickers with depth), latest snapshot per pair. */
export async function cexVenues(rwaId: string) {
  return q<{ exchange: string; base: string; target: string; coin_id: string | null; last_usd: number | null; spread_pct: number | null;
             depth_up_usd: number | null; depth_down_usd: number | null; volume_usd: number | null; trade_url: string | null; ts: string }>(
    `select distinct on (exchange, base, target) exchange, base, target, coin_id, last_usd, spread_pct, depth_up_usd, depth_down_usd,
            volume_usd, trade_url, ts
     from cex_tickers where rwa_id = $1 and not is_dex and not coalesce(is_stale, false) and not coalesce(is_anomaly, false)
       and ts > now() - interval '26 hours' and last_usd is not null
     order by exchange, base, target, ts desc`,
    [rwaId],
  );
}

/** Share of Jupiter Ultra quotes won by each router, by size (last 24 h). */
export async function routerShare() {
  return q<{ size_usd: number; side: string; n: number; rfq: number; metis: number; other: number }>(
    `select size_usd, side, count(*)::int n,
            avg((provider = 'jupiterz')::int)::float rfq, avg((provider = 'metis')::int)::float metis,
            avg((provider not in ('jupiterz', 'metis'))::int)::float other
     from quote_costs where venue = 'jupiter_ultra' and ok and ts > now() - interval '24 hours'
     group by 1, 2 order by 2, 1`,
  );
}

/** Titan Gateway vs Jupiter, paired: Titan's best provider per request against the nearest Ultra and Metis quote
 *  for the same token, side and size within 3 minutes. Costs vs the consensus FV; diff < 0 means Titan was cheaper. */
export async function titanH2H(days = 3) {
  return swr(`titanH2H:${days}`, 300_000, () => q<{
    size_usd: number; side: string; n: number; titan_routed: number; ultra_routed: number; metis_routed: number;
    n_u: number; diff_ultra: number | null; beats_ultra: number | null;
    n_m: number; diff_metis: number | null; beats_metis: number | null; tokens: number;
  }>(
    `with t as (
       select distinct on (mint, side, size_usd, cycle_id) mint, side, size_usd, ts, ok, cost_bps
       from quote_costs where venue = 'titan' and ts > now() - $1 * interval '1 day'
       order by mint, side, size_usd, cycle_id, ok desc, cost_bps nulls last),
     p as (
       select t.*, u.ok uok, u.cost_bps uc, m.ok mok, m.cost_bps mc from t
       left join lateral (select ok, cost_bps from quote_costs j where j.mint = t.mint and j.venue = 'jupiter_ultra'
         and j.side = t.side and j.size_usd = t.size_usd and j.ts between t.ts - interval '3 min' and t.ts + interval '3 min'
         order by abs(extract(epoch from j.ts - t.ts)) limit 1) u on true
       left join lateral (select ok, cost_bps from quote_costs j where j.mint = t.mint and j.venue = 'jupiter_metis'
         and j.side = t.side and j.size_usd = t.size_usd and j.ts between t.ts - interval '3 min' and t.ts + interval '3 min'
         order by abs(extract(epoch from j.ts - t.ts)) limit 1) m on true
       where u.ok is not null or m.ok is not null)
     select size_usd, side, count(*)::int n, count(distinct mint)::int tokens,
       avg(ok::int)::float titan_routed, avg(uok::int)::float ultra_routed, avg(mok::int)::float metis_routed,
       count(*) filter (where cost_bps is not null and uc is not null)::int n_u,
       percentile_cont(0.5) within group (order by cost_bps - uc) filter (where cost_bps is not null and uc is not null) diff_ultra,
       avg((cost_bps < uc)::int) filter (where cost_bps is not null and uc is not null)::float beats_ultra,
       count(*) filter (where cost_bps is not null and mc is not null)::int n_m,
       percentile_cont(0.5) within group (order by cost_bps - mc) filter (where cost_bps is not null and mc is not null) diff_metis,
       avg((cost_bps < mc)::int) filter (where cost_bps is not null and mc is not null)::float beats_metis
     from p group by 1, 2 order by 2, 1`,
    [days],
  ));
}
