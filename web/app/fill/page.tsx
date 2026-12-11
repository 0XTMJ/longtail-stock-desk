import Link from "next/link";
import { CoinGeckoAttribution, Sources } from "@/components/attribution";
import { LiveQuote } from "@/components/live-quote";
import { TokenSearch } from "@/components/token-search";
import { Cost, Empty, PageHeader, Pill, Tile } from "@/components/ui";
import { ago, compactUsd, px, SIZES, shortAddr, venueLabel } from "@/lib/fmt";
import {
  cexVenues, costHistory, latestFv, latestQuotes, manifestBook, poolsFor, siblings, token, type QuoteCost,
} from "@/lib/queries";
import { fillMap } from "@/lib/queries";

export const dynamic = "force-dynamic";

type SP = Promise<{ mint?: string; side?: string; size?: string }>;

function walk(levels: [number, number][] | null, sizeUsd: number) {
  if (!levels?.length) return null;
  let usd = 0, qty = 0;
  for (const [p, q] of levels) {
    if (usd >= sizeUsd) break;
    const take = Math.min(p * q, sizeUsd - usd);
    usd += take;
    qty += take / p;
  }
  return { px: qty ? usd / qty : null, filled: usd, complete: usd >= sizeUsd * 0.999 };
}

const SESS = ["regular", "extended", "overnight", "weekend"] as const;

export default async function FillPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  if (!sp.mint) return <FillLanding />;
  const side = sp.side === "sell" ? "sell" : "buy";
  const size = SIZES.includes(Number(sp.size) as (typeof SIZES)[number]) ? Number(sp.size) : 25000;
  const t = await token(sp.mint);
  if (!t) return <Empty>Unknown token. <Link className="text-primary" href="/fill">Search again</Link>.</Empty>;
  const [fv, quotes, hist, book, pools, sibs, cex] = await Promise.all([
    latestFv(t.underlying), latestQuotes(t.mint), costHistory(t.mint, side, size), manifestBook(t.mint), poolsFor(t.mint), siblings(t.underlying),
    cexVenues(t.rwa_id),
  ]);
  const sibMap = (await fillMap(size)).filter((r) => r.underlying === t.underlying && r.mint !== t.mint);
  const high = fv?.confidence === "high" && fv.fv != null;
  // CEX spot estimate: half the quoted spread plus a linear-book impact (moving the price 2% consumes the ±2% depth,
  // so the average fill for size S pays about 1% x S / depth), plus where the venue's last price sits against FV.
  const cexRows = cex
    .map((c) => {
      const depth = side === "buy" ? c.depth_up_usd : c.depth_down_usd;
      const mid = c.last_usd;
      const lastDev = mid && fv?.fv ? (side === "buy" ? (mid / fv.fv - 1) * 1e4 : (1 - mid / fv.fv) * 1e4) : null;
      const est = lastDev != null && high && depth && size <= depth && c.spread_pct != null
        ? lastDev + (c.spread_pct * 100) / 2 + 100 * (size / depth)
        : null;
      return { ...c, depth, est };
    })
    .filter((c) => (c.volume_usd ?? 0) >= 1000)
    .sort((a, b) => (a.est ?? 1e9) - (b.est ?? 1e9));

  // route table at the chosen size and side
  const atSize = quotes.filter((r) => r.side === side && r.size_usd === size);
  const rows: (QuoteCost & { label: string })[] = atSize.map((r) => ({ ...r, label: venueLabel(r.venue, r.provider) }));
  const levels = side === "buy" ? book?.asks ?? null : book?.bids ?? null;
  const mw = walk(levels, size);
  const mCost = mw?.px && high && fv?.fv ? (side === "buy" ? (mw.px / fv.fv - 1) * 1e4 : (1 - mw.px / fv.fv) * 1e4) : null;
  rows.sort((a, b) => (a.cost_bps ?? (a.ok ? 1e6 : 1e7)) - (b.cost_bps ?? (b.ok ? 1e6 : 1e7)));

  // ladder: best cost per size per side
  const routes = [...new Set(quotes.map((r) => r.route))].sort();
  const cell = (route: string, s: number, sd: string) => quotes.find((r) => r.route === route && r.size_usd === s && r.side === sd);
  const best = (s: number, sd: string) => {
    const xs = quotes.filter((r) => r.size_usd === s && r.side === sd && r.cost_bps != null).map((r) => r.cost_bps as number);
    return xs.length ? Math.min(...xs) : null;
  };
  const fillable = (thr: number, sd: string) => {
    let last: number | null = null;
    for (const s of SIZES) {
      const b = best(s, sd);
      if (b != null && b <= thr) last = s;
    }
    return last;
  };
  // crossover: smallest size where JupiterZ beats Metis
  const cross = SIZES.find((s) => {
    const rfq = quotes.find((r) => r.side === side && r.size_usd === s && r.provider === "jupiterz")?.cost_bps;
    const amm = quotes.find((r) => r.side === side && r.size_usd === s && r.route === "jupiter_metis")?.cost_bps;
    return rfq != null && amm != null && rfq < amm;
  });
  const metisAny = quotes.some((r) => r.route === "jupiter_metis" && r.ok);
  const rfqAny = quotes.some((r) => r.provider === "jupiterz" && r.ok);

  const q = (o: Record<string, string | number>) => `/fill?${new URLSearchParams({ mint: t.mint, side, size: String(size), ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])) })}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeader title={`${t.token_symbol} · ${t.name}`} kicker={`Fill desk · ${t.issuer_name} · tier ${t.tier}`}>
          <span className="num text-xs">{shortAddr(t.mint, 6)}</span> · onchain multiplier{" "}
          <span className="num">{t.effective_mult != null ? t.effective_mult.toFixed(6) : "unknown"}</span>
          {t.has_scaled_ui ? " (Token-2022 scaled UI)" : ""} · decimals {t.decimals ?? "?"}
        </PageHeader>
        <TokenSearch />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Tile title="Fair value (consensus)" right={<Link className="text-xs text-primary hover:underline" href={`/consistency?u=${encodeURIComponent(t.underlying)}`}>sources →</Link>}>
          {fv ? (
            <>
              <div className="num text-3xl font-semibold">{fv.fv != null ? `$${px(fv.fv)}` : "–"}</div>
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                <Pill tone={fv.confidence === "high" ? "good" : fv.confidence === "low" ? "warn" : "bad"}>{fv.confidence} confidence</Pill>
                <Pill>{fv.n_sources} sources</Pill>
                <Pill>band {fv.band_bps != null ? fv.band_bps.toFixed(1) : "–"} bps</Pill>
                <Pill>{fv.session}</Pill>
                <span className="text-faint">{ago(fv.ts)}</span>
              </div>
              {!high ? <p className="mt-2 text-xs text-warn">Fewer than 3 independent sources agree: costs are not shown in bps against this FV.</p> : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">No reference prices for {t.underlying}: no perp, CEX perp or oracle lists it. Costs can&apos;t be measured.</p>
          )}
        </Tile>
        <Tile title="Fillable size (best route, latest ladder)">
          <table className="btst-table">
            <thead><tr><th>Within</th><th>Buy</th><th>Sell</th></tr></thead>
            <tbody>
              {[25, 50, 100].map((thr) => (
                <tr key={thr}>
                  <td>{thr} bps of FV</td>
                  <td>{fillable(thr, "buy") ? `≥ ${compactUsd(fillable(thr, "buy"))}` : "–"}</td>
                  <td>{fillable(thr, "sell") ? `≥ ${compactUsd(fillable(thr, "sell"))}` : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-faint">Largest ladder size ($1k / $25k / $100k / $250k) whose best all-in cost is within the threshold.</p>
        </Tile>
        <Tile title="RFQ vs AMM">
          <p className="text-sm">
            {!metisAny && rfqAny ? (
              <>No AMM route at any size: <span className="font-semibold">only JupiterZ RFQ fills this token</span>.</>
            ) : cross ? (
              <>JupiterZ RFQ beats the AMM route from <span className="num font-semibold">{compactUsd(cross)}</span> ({side}).</>
            ) : metisAny && rfqAny ? (
              <>The AMM route is cheaper than JupiterZ RFQ at every quoted size ({side}).</>
            ) : !metisAny && !rfqAny ? (
              <>Neither the AMM router nor JupiterZ returned a route in the last 45 minutes.</>
            ) : (
              <>Only the AMM route quotes this token.</>
            )}
          </p>
          <p className="mt-2 text-[11px] text-faint">From the latest Jupiter Metis and Ultra quotes, all-in (Ultra includes its 10 bps fee).</p>
        </Tile>
      </div>

      <Tile
        title={`Routes · ${side} · $${size.toLocaleString()}`}
        right={
          <div className="flex flex-wrap gap-1 text-xs">
            {(["buy", "sell"] as const).map((s) => (
              <Link key={s} href={q({ side: s })} className={`rounded px-2 py-0.5 ${s === side ? "bg-accent-fade text-primary" : "text-muted-foreground"}`}>{s}</Link>
            ))}
            <span className="mx-1 text-faint">|</span>
            {SIZES.map((s) => (
              <Link key={s} href={q({ size: s })} className={`num rounded px-2 py-0.5 ${s === size ? "bg-accent-fade text-primary" : "text-muted-foreground"}`}>{compactUsd(s)}</Link>
            ))}
          </div>
        }
      >
        {rows.length === 0 && !mw ? (
          <Empty>No quotes for this size in the last 45 minutes{t.tier === "C" ? " (tier C names are swept twice a day; the live quote below is fetched now)" : ""}.</Empty>
        ) : (
          <table className="btst-table">
            <thead><tr><th>Route</th><th>Price</th><th>All-in vs FV (bps)</th><th>Ex router fee</th><th>Status</th><th>Quoted</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.route}>
                  <td>{r.label}</td>
                  <td>{r.px != null ? `$${px(r.px)}` : "–"}</td>
                  <td><Cost v={r.cost_bps} /></td>
                  <td><Cost v={r.cost_ex_fee_bps} /></td>
                  <td className="text-left">{r.ok ? <Pill tone="good">route</Pill> : <Pill tone="bad" title={r.error ?? ""}>{(r.error ?? "no route").slice(0, 28)}</Pill>}</td>
                  <td className="text-faint">{ago(r.ts)}</td>
                </tr>
              ))}
              {book ? (
                <tr>
                  <td>Manifest order book <span className="text-faint">({shortAddr(book.market)})</span></td>
                  <td>{mw?.px ? `$${px(mw.px)}` : "–"}</td>
                  <td><Cost v={mw?.complete ? mCost : null} /></td>
                  <td><Cost v={mw?.complete ? mCost : null} /></td>
                  <td className="text-left">{mw?.complete ? <Pill tone="good">book walk</Pill> : <Pill tone="warn">only {compactUsd(mw?.filled ?? 0)} on book</Pill>}</td>
                  <td className="text-faint">{ago(book.ts)}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        )}
        <Sources>
          All-in = USDC in or out ÷ token UI amount (raw × onchain multiplier ÷ 10^decimals), against the FV of the same minute; positive is worse than FV.
          Quotes are indicative (no signature). Manifest via its public stats API (book walked for the size).
        </Sources>
      </Tile>

      <Tile title="Live executable quote · sign in your wallet">
        <LiveQuote mint={t.mint} side={side} size={size} symbol={t.token_symbol} />
      </Tile>

      <div className="grid gap-4 lg:grid-cols-2">
        <Tile title="Cost ladder (latest, bps vs FV)">
          {routes.length ? (
            <div className="overflow-x-auto">
              <table className="btst-table">
                <thead>
                  <tr><th>Route</th>{SIZES.map((s) => <th key={`b${s}`}>Buy {compactUsd(s)}</th>)}{SIZES.map((s) => <th key={`s${s}`}>Sell {compactUsd(s)}</th>)}</tr>
                </thead>
                <tbody>
                  {routes.map((r) => (
                    <tr key={r}>
                      <td>{venueLabel(r.startsWith("titan:") ? "titan" : r, r.startsWith("titan:") ? r.slice(6) : null).replace("Jupiter Ultra → ?", "Jupiter Ultra (best route)")}</td>
                      {(["buy", "sell"] as const).flatMap((sd) => SIZES.map((s) => {
                        const c = cell(r, s, sd);
                        return <td key={`${sd}${s}`}>{c ? (c.ok ? <Cost v={c.cost_bps} /> : <span className="text-red">✕</span>) : <span className="text-faint">·</span>}</td>;
                      }))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty>No recent quotes.</Empty>}
          <Sources>✕ = the route returned no quote at that size. · = not quoted.</Sources>
        </Tile>
        <Tile title={`Cost by session · ${side} $${size.toLocaleString()} · median (p10–p90)`}>
          {hist.length ? (
            <table className="btst-table">
              <thead><tr><th>Route</th>{SESS.map((s) => <th key={s}>{s}</th>)}</tr></thead>
              <tbody>
                {[...new Set(hist.map((h) => h.route))].map((r) => (
                  <tr key={r}>
                    <td>{r}</td>
                    {SESS.map((s) => {
                      const h = hist.find((x) => x.route === r && x.session === s);
                      return (
                        <td key={s} title={h ? `${h.n} quotes, ${h.n_ok} with a route` : ""}>
                          {h && h.p50 != null ? (<><Cost v={h.p50} /> <span className="text-[10px] text-faint">({h.p10?.toFixed(0)}–{h.p90?.toFixed(0)})</span></>) : h ? <span className="text-faint">{h.n_ok}/{h.n}</span> : "·"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty>No history yet.</Empty>}
          <Sources>Sessions in New York time: regular 9:30–16:00, extended 4:00–9:30 and 16:00–20:00, overnight 20:00–4:00, weekend Fri 20:00 → Sun 20:00.</Sources>
        </Tile>
      </div>

      <Tile title={`Off Solana: CEX spot venues for ${t.underlying} tokens · ${side} $${size.toLocaleString()} (estimate)`}>
        {cexRows.length ? (
          <div className="overflow-x-auto">
            <table className="btst-table">
              <thead><tr><th>Venue</th><th>Pair</th><th>Token (CoinGecko id)</th><th>Last vs FV</th><th>Spread</th><th>±2% depth</th><th>Est. cost vs FV</th><th>24h volume</th></tr></thead>
              <tbody>
                {cexRows.slice(0, 15).map((c) => (
                  <tr key={c.exchange + c.base + c.target}>
                    <td>{c.trade_url ? <a className="hover:text-primary" href={c.trade_url} target="_blank" rel="noreferrer">{c.exchange}</a> : c.exchange}</td>
                    <td className="text-left">{c.base}/{c.target}</td>
                    <td className="text-left text-muted-foreground">{c.coin_id}</td>
                    <td>{c.last_usd && fv?.fv ? ((c.last_usd / fv.fv - 1) * 1e4).toFixed(1) : "–"}</td>
                    <td>{c.spread_pct != null ? `${(c.spread_pct * 100).toFixed(1)} bps` : "–"}</td>
                    <td>{compactUsd(c.depth)}</td>
                    <td>{c.est != null ? <Cost v={c.est} /> : <span className="text-faint" title="size above the ±2% depth, or FV not high-confidence">–</span>}</td>
                    <td>{compactUsd(c.volume_usd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>CoinGecko lists no centralised spot venue with volume for {t.underlying} tokens.</Empty>}
        <Sources>CoinGecko ticker snapshots are a few minutes old, so &ldquo;last vs FV&rdquo; includes some staleness. Estimate = last price vs FV + half the quoted spread + 100 bps × size ÷ ±2% depth (linear book). Withdrawing to Solana adds the venue&apos;s fee and time.</Sources>
        <CoinGeckoAttribution what="Venues, spreads and depth" className="mt-1" />
      </Tile>

      <div className="grid gap-4 lg:grid-cols-2">
        <Tile title={`Same stock, other issuers · $${size.toLocaleString()}`}>
          {sibMap.length ? (
            <table className="btst-table">
              <thead><tr><th>Token</th><th>Issuer</th><th>Best buy</th><th>Best sell</th></tr></thead>
              <tbody>
                {sibMap.map((s) => (
                  <tr key={s.mint}>
                    <td><Link className="hover:text-primary" href={`/fill?mint=${s.mint}&side=${side}&size=${size}`}>{s.token_symbol}</Link></td>
                    <td className="text-left text-muted-foreground">{s.issuer_name}</td>
                    <td><Cost v={s.best_buy} /></td>
                    <td><Cost v={s.best_sell} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty>{sibs.length > 1 ? "Other issuers' tokens have no recent quotes." : "No other issuer tokenizes this stock on Solana."}</Empty>}
        </Tile>
        <Tile title="Solana pools (CoinGecko onchain)">
          {pools.length ? (
            <table className="btst-table">
              <thead><tr><th>Pool</th><th>DEX</th><th>Liquidity</th><th>24h volume</th><th>Turnover</th><th>Fee</th></tr></thead>
              <tbody>
                {pools.sort((a, b) => (b.reserve_usd ?? 0) - (a.reserve_usd ?? 0)).slice(0, 10).map((p) => (
                  <tr key={p.pool}>
                    <td><Link className="hover:text-primary" href={`/lp?pool=${p.pool}`}>{p.name}</Link></td>
                    <td className="text-left text-muted-foreground">{p.dex}</td>
                    <td>{compactUsd(p.reserve_usd)}</td>
                    <td>{compactUsd(p.vol_h24)}</td>
                    <td>{p.reserve_usd ? `${((p.vol_h24 ?? 0) / p.reserve_usd).toFixed(2)}×` : "–"}</td>
                    <td>{p.fee_pct != null ? `${+p.fee_pct.toFixed(3)}%` : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty>CoinGecko lists no Solana pool for this token: fills come from RFQ or an order book.</Empty>}
          <CoinGeckoAttribution what="Pools, liquidity and volume" className="mt-2" />
        </Tile>
      </div>
    </div>
  );
}

async function FillLanding() {
  return (
    <div className="space-y-6">
      <PageHeader title="Fill desk" kicker="Q1 · where do you get filled?">
        Pick any tokenized stock or ETF on Solana (the whole CoinGecko RWA universe, long tail included). You get every fill route at your
        size ranked by all-in cost against fair value, the fillable size within 25 / 50 / 100 bps, where RFQ overtakes the AMM, how cost moves
        by session, cheaper siblings from other issuers, and a live Jupiter quote you can sign in your own wallet.
      </PageHeader>
      <TokenSearch />
      <div className="flex flex-wrap gap-2 text-sm">
        {[
          ["NVDAx", "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh"],
          ["NVDAon", "gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo"],
          ["CRDOon (long tail)", "d4Rc6KvP3nQT8zC86Z31zM1DJCSfUD6y424cKnZondo"],
          ["TSMon (long tail)", "keybg184d4vyXeQdFqs4o99YsMg7xBthxTJ6Ky3ondo"],
        ].map(([l, m]) => (
          <Link key={m} href={`/fill?mint=${m}`} className="rounded-full border border-border px-3 py-1 hover:border-accent-line">{l}</Link>
        ))}
      </div>
      <CoinGeckoAttribution what="Universe" />
    </div>
  );
}
