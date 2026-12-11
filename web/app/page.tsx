import Link from "next/link";
import { CoinGeckoAttribution } from "@/components/attribution";
import { Cost, PageHeader, Pill, Stat, Tile } from "@/components/ui";
import { ago } from "@/lib/fmt";
import { dataCounts, fillMap, freshness, routerShare, titanH2H, universeCounts } from "@/lib/queries";

export const dynamic = "force-dynamic";

const routeName = (r: string | null) => {
  if (!r) return "–";
  if (r.includes("jupiterz")) return "JupiterZ RFQ";
  if (r.startsWith("jupiter_metis")) return "AMM (Metis)";
  if (r.startsWith("jupiter_ultra")) return `Ultra · ${r.split(":")[1] ?? ""}`;
  if (r.startsWith("titan_dart")) return "Titan DART";
  if (r.startsWith("titan:")) return `Titan · ${r.split(":")[1]}`;
  return r;
};

export default async function Overview() {
  const [uc, dc, fresh, map, share, h2h] = await Promise.all([universeCounts(), dataCounts(), freshness(), fillMap(25000), routerShare(), titanH2H(3)]);
  const pct = (v: number | null) => (v == null ? "–" : `${Math.round(v * 100)}%`);
  const med = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length ? s[Math.floor(s.length / 2)]! : null;
  };
  const issuers = [...new Set(map.filter((r) => r.quoted).map((r) => r.issuer_name))]
    .map((iss) => {
      const rs = map.filter((r) => r.quoted && r.issuer_name === iss);
      return {
        iss, n: rs.length, routed: rs.filter((r) => r.any_route).length,
        buy: med(rs.map((r) => r.best_buy).filter((v): v is number => v != null)),
        sell: med(rs.map((r) => r.best_sell).filter((v): v is number => v != null)),
        rfqOnly: rs.filter((r) => r.rfq_buy != null && r.amm_buy == null).length,
        tail: rs.filter((r) => r.tier === "C").length,
      };
    })
    .filter((x) => x.n >= 3)
    .sort((a, b) => b.n - a.n);
  const quoted = map.filter((r) => r.quoted);
  const fillable = quoted.filter((r) => r.any_route);
  const rfqOnly = quoted.filter((r) => r.rfq_buy != null && r.amm_buy == null);
  const rfqBeats = quoted.filter((r) => r.rfq_buy != null && r.amm_buy != null && r.rfq_buy < r.amm_buy);
  const byTier = (t: string) => map.filter((r) => r.tier === t);

  return (
    <div className="space-y-6">
      <PageHeader title="Where do you get filled on tokenized stocks, and is the price right?" kicker="Long-Tail Stock Desk">
        For every tokenized stock and ETF on Solana, from NVDA to the long tail: the cheapest fill route at each size
        (AMM, Jupiter RFQ, Titan, Manifest), measured against a multi-source fair value built from perp DEXs and CEX perps,
        whether that fair value is well defined at all, and whether providing liquidity pays after adverse selection.
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Tokenized names (Solana)" value={uc?.underlyings ?? "–"} sub={`${uc?.mints ?? "–"} mints · ${uc?.issuers ?? "–"} issuers · tiers A ${uc?.a ?? 0} / B ${uc?.b ?? 0} / C ${uc?.c ?? 0}`} />
        <Stat label="Quotes priced vs FV" value={(dc?.quotes ?? 0).toLocaleString()} sub={`since ${dc?.since ? new Date(dc.since).toUTCString().slice(5, 22) : "–"} UTC`} />
        <Stat label="FV minutes" value={(dc?.fv_minutes ?? 0).toLocaleString()} sub={`${(dc?.refs ?? 0).toLocaleString()} reference prints`} />
        <Stat label="Pool trades" value={(dc?.trades ?? 0).toLocaleString()} sub={`${dc?.pools ?? 0} pools · ${dc?.books ?? 0} Manifest markets`} />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Tile title="Fillable at $25k">
          <div className="num text-3xl font-semibold">{fillable.length}<span className="text-base text-muted-foreground"> / {quoted.length}</span></div>
          <p className="mt-1 text-xs text-muted-foreground">quoted tokens with at least one executable route (buy or sell).</p>
        </Tile>
        <Tile title="RFQ is the only route">
          <div className="num text-3xl font-semibold">{rfqOnly.length}</div>
          <p className="mt-1 text-xs text-muted-foreground">tokens where Jupiter&apos;s AMM router finds nothing but JupiterZ RFQ fills a $25k buy. Mostly Ondo names: no pools, minted to order.</p>
        </Tile>
        <Tile title="RFQ beats the AMM">
          <div className="num text-3xl font-semibold">{rfqBeats.length}</div>
          <p className="mt-1 text-xs text-muted-foreground">tokens where both quote a $25k buy and the RFQ is cheaper all-in.</p>
        </Tile>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Tile title="By issuer · $25k · median best all-in cost vs FV (bps)">
          <table className="btst-table">
            <thead><tr><th>Issuer</th><th>Tokens quoted</th><th>With a route</th><th>RFQ-only</th><th>Buy</th><th>Sell</th></tr></thead>
            <tbody>
              {issuers.map((x) => (
                <tr key={x.iss}>
                  <td>{x.iss}</td><td>{x.n}{x.tail ? <span className="text-faint"> ({x.tail} tail)</span> : null}</td>
                  <td>{Math.round((x.routed / x.n) * 100)}%</td><td>{x.rfqOnly}</td><td><Cost v={x.buy} /></td><td><Cost v={x.sell} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-faint">Latest quote per token and route (13 h window). Tail = tier C. Median over tokens with a high-confidence FV.</p>
        </Tile>
        <Tile title="Who wins Jupiter Ultra's routing · last 24 h">
          <table className="btst-table">
            <thead><tr><th>Side</th><th>Size</th><th>Quotes</th><th>JupiterZ RFQ</th><th>Metis (AMM)</th><th>Other</th></tr></thead>
            <tbody>
              {share.map((r) => (
                <tr key={`${r.side}${r.size_usd}`}>
                  <td>{r.side}</td><td>${r.size_usd.toLocaleString()}</td><td>{r.n}</td>
                  <td>{Math.round(r.rfq * 100)}%</td><td>{Math.round(r.metis * 100)}%</td><td>{Math.round(r.other * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-faint">Share of routable Ultra quotes, all tiers. &ldquo;Other&rdquo; = other routers Ultra uses (e.g. OKX, DFlow).</p>
        </Tile>
      </div>

      {h2h.length > 0 && (
        <Tile title="Titan vs Jupiter · paired quotes · last 3 days">
          <div className="overflow-x-auto">
            <table className="btst-table">
              <thead>
                <tr>
                  <th>Side</th><th>Size</th><th>Requests</th><th>Routed: Titan / Ultra / Metis</th>
                  <th>Titan − Ultra (median bps)</th><th>Titan cheaper than Ultra</th>
                  <th>Titan − Metis (median bps)</th><th>Titan cheaper than Metis</th>
                </tr>
              </thead>
              <tbody>
                {h2h.map((r) => (
                  <tr key={`${r.side}${r.size_usd}`}>
                    <td>{r.side}</td><td>${r.size_usd.toLocaleString()}</td><td>{r.n}<span className="text-faint"> · {r.tokens} tokens</span></td>
                    <td>{pct(r.titan_routed)} / {pct(r.ultra_routed)} / {pct(r.metis_routed)}</td>
                    <td><Cost v={r.diff_ultra} /><span className="text-faint"> n={r.n_u}</span></td><td>{pct(r.beats_ultra)}</td>
                    <td><Cost v={r.diff_metis} /><span className="text-faint"> n={r.n_m}</span></td><td>{pct(r.beats_metis)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-faint">
            Tier A tokens. Each Titan Gateway request (best of its providers) is paired with the nearest Jupiter Ultra and Metis quote for the same
            token, side and size within 3 minutes; costs are all-in vs the consensus FV, negative = Titan cheaper. So far Titan&apos;s aggregator beats
            Jupiter&apos;s AMM router (Metis) at every size. Ultra pulls ahead from $100k because JupiterZ RFQ market makers fill there; Titan&apos;s
            RFQ providers (Ondo, Sunrise) are not yet enabled on our key, so this is AMM routing vs AMM + RFQ.
          </p>
        </Tile>
      )}

      <Tile
        title="Fill map · $25k · best all-in cost vs fair value (bps)"
        right={<Link href="/fill" className="text-xs text-primary hover:underline">Open the fill desk →</Link>}
      >
        <div className="overflow-x-auto">
          <table className="btst-table">
            <thead>
              <tr>
                <th>Token</th><th>Issuer</th><th>Tier</th><th>Buy cost</th><th>Best buy route</th><th>Sell cost</th><th>Best sell route</th><th>AMM buy</th><th>RFQ buy</th><th>Quoted</th>
              </tr>
            </thead>
            <tbody>
              {["A", "B", "C"].flatMap((t) =>
                byTier(t)
                  .filter((r) => r.quoted)
                  .slice(0, t === "A" ? 60 : 40)
                  .map((r) => (
                    <tr key={r.mint}>
                      <td>
                        <Link href={`/fill?mint=${r.mint}`} className="font-medium text-foreground hover:text-primary">{r.token_symbol}</Link>
                        <span className="ml-2 text-[11px] text-faint">{r.underlying}</span>
                      </td>
                      <td className="text-left text-muted-foreground">{r.issuer_name}</td>
                      <td>{r.tier}</td>
                      <td><Cost v={r.best_buy} /></td>
                      <td className="text-left text-muted-foreground">{r.best_buy != null ? routeName(r.best_buy_route) : r.any_route ? <Pill tone="warn">FV low-conf</Pill> : <Pill tone="bad">no route</Pill>}</td>
                      <td><Cost v={r.best_sell} /></td>
                      <td className="text-left text-muted-foreground">{r.best_sell != null ? routeName(r.best_sell_route) : "–"}</td>
                      <td><Cost v={r.amm_buy} /></td>
                      <td><Cost v={r.rfq_buy} /></td>
                      <td className="text-faint">{ago(r.last_ts)}</td>
                    </tr>
                  )),
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[11px] text-faint">
          Cost = all-in effective price against the consensus fair value, positive = worse than FV. Shown only where FV is high-confidence
          (≥3 independent sources). Jupiter Ultra includes its 10 bps fee. Universe and tiers (by tokenized 24h volume) from CoinGecko RWA data.
        </p>
        <CoinGeckoAttribution what="Universe, tiers and volumes" className="mt-1" />
      </Tile>

      <Tile title="Collector health">
        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4 lg:grid-cols-6">
          {fresh.map((f) => {
            const age = f.last_ok ? (Date.now() - new Date(f.last_ok).getTime()) / 1000 : Infinity;
            const tone = f.fails_24h > f.runs_24h / 2 ? "bad" : age < 3600 ? "good" : age < 86400 * 1.5 ? "warn" : "bad";
            return (
              <div key={f.task} className="flex items-center justify-between rounded-md border border-border px-2 py-1.5">
                <span className="font-medium">{f.task}</span>
                <Pill tone={tone as "good" | "bad" | "warn"} title={`${f.runs_24h} runs / ${f.fails_24h} failures in 24h; last n=${f.n}`}>{ago(f.last_ok)}</Pill>
              </div>
            );
          })}
        </div>
      </Tile>
    </div>
  );
}
