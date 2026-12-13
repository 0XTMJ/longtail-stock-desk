import Link from "next/link";
import { CoinGeckoAttribution, Sources } from "@/components/attribution";
import { Cost, Lead, PageHeader, Pill, Section, Stat, StatRow, Tile, Unit, Venue } from "@/components/ui";
import { ago, compactUsd, dexLabel } from "@/lib/fmt";
import { VENUES } from "@/lib/venues";
import { dataCounts, fillMap, freshness, fvCoverage, lpList, lpScoreboard, routerShare, screen, titanH2H, universeCounts } from "@/lib/queries";

export const dynamic = "force-dynamic";

const routeName = (r: string | null) => {
  if (!r) return "–";
  if (r.includes("jupiterz")) return "JupiterZ RFQ";
  if (r.startsWith("jupiter_metis")) return "AMM (Metis)";
  if (r.startsWith("jupiter_ultra")) return `Ultra · ${r.split(":")[1] ?? ""}`;
  if (r.startsWith("titan_dart")) return "Titan DART";
  if (r.startsWith("titan:")) {
    const prov = r.split(":").pop();
    return prov === "Titan" ? "Titan Gateway" : prov === "Titan-DART" ? "Titan → DART" : `Titan · ${prov}`;
  }
  return r;
};

const VERDICT_TONE: Record<string, "good" | "bad" | "warn" | "neutral"> = {
  rewarded: "good", "not rewarded": "bad", "break-even": "warn",
};

const CATS: [string, string, string][] = [
  ["lp_hedged", "LP, hedged", "net positive after markouts, fees above LVR, a liquid perp to hedge on"],
  ["lp_unhedged", "LP, unhedged", "net positive, but no perp deep enough to hedge"],
  ["avoid", "Avoid", "fees below the LVR implied by perp volatility, or negative markouts"],
  ["insufficient", "Not enough trades yet", "fewer than 30 marked trades"],
  ["no_flow", "Liquidity without flow", "liquidity sits there, nobody trades against it"],
];

export default async function Overview() {
  const [uc, dc, fresh, map, share, h2h, cov, lps, scr, board] = await Promise.all([
    universeCounts(), dataCounts(), freshness(), fillMap(25000), routerShare(), titanH2H(3), fvCoverage(), lpList(), screen(), lpScoreboard(),
  ]);
  const pct = (v: number | null) => (v == null ? "–" : `${Math.round(v * 100)}%`);
  const USABLE_BPS = 1000;
  const med = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length ? s[Math.floor(s.length / 2)]! : null;
  };
  const issuers = [...new Set(map.filter((r) => r.quoted).map((r) => r.issuer_name))]
    .map((iss) => {
      const rs = map.filter((r) => r.quoted && r.issuer_name === iss);
      return {
        iss, n: rs.length, routed: rs.filter((r) => r.any_route).length,
        // Median over tokens with a usable route (best cost within USABLE_BPS); thin = only routes beyond it.
        buy: med(rs.map((r) => r.best_buy).filter((v): v is number => v != null && v <= USABLE_BPS)),
        sell: med(rs.map((r) => r.best_sell).filter((v): v is number => v != null && v <= USABLE_BPS)),
        thin: rs.filter((r) => r.best_buy != null && r.best_buy > USABLE_BPS).length,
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

  const covNames = cov.reduce((a, c) => a + c.names, 0);
  const covHigh = cov.reduce((a, c) => a + c.high, 0);
  const covAny = cov.reduce((a, c) => a + c.with_fv, 0);

  const judged = lps.filter((p) => !p.verdict.startsWith("insufficient"));
  const nVerdict = (v: string) => judged.filter((p) => p.verdict === v).length;
  const topPools = lps.filter((p) => p.n_marked > 0).slice(0, 8);
  // The DEX whose pools most often pay their LPs (at least 10 pools with a verdict), for one line of the lead.
  const bestDex = board.filter((b) => b.dim === "dex" && b.n >= 10).sort((a, b) => b.rewarded / b.n - a.rewarded / a.n)[0];
  const bpsOf = (pnl: number | null | undefined, vol: number | null | undefined) => (pnl == null || !vol ? null : (pnl / vol) * 1e4);

  const cat = (k: string) => scr.filter((r) => r.category === k);
  const sum = (xs: (number | null)[]) => xs.reduce<number>((a, v) => a + (v ?? 0), 0);
  const clear = cat("lp_hedged").length + cat("lp_unhedged").length;

  return (
    <div className="space-y-16">
      <div className="space-y-8">
        <PageHeader
          hero
          kicker="Tokenized stocks on Solana · from NVDA to the long tail"
          title={<>RFQ beats the AMM on {rfqBeats.length} tokenized stocks at $25k, and is the only way to fill {rfqOnly.length} more.</>}
        >
          Every fill route for every tokenized stock and ETF on Solana (AMM, Jupiter RFQ, Titan, Manifest), measured against a fair value built from
          perp DEXs and CEX perps; whether that fair value is well defined at all; and whether providing liquidity pays after adverse selection.
        </PageHeader>
        <StatRow>
          <Stat label="Tokenized names on Solana" value={uc?.underlyings ?? "–"} sub={`${uc?.mints ?? "–"} mints · ${uc?.issuers ?? "–"} issuers · tiers A ${uc?.a ?? 0} / B ${uc?.b ?? 0} / C ${uc?.c ?? 0}`} />
          <Stat label="Quotes priced against fair value" value={(dc?.quotes ?? 0).toLocaleString()} sub={`since ${dc?.since ? new Date(dc.since).toUTCString().slice(5, 22) : "–"} UTC`} />
          <Stat label="Pool trades collected" value={(dc?.trades ?? 0).toLocaleString()} sub={`${(dc?.pools ?? 0).toLocaleString()} pools · ${(dc?.books ?? 0).toLocaleString()} Manifest markets`} />
        </StatRow>
      </div>

      <Section
        n="01"
        kicker="Where do you get filled?"
        right={<Link className="link" href="/fill">Open the fill desk →</Link>}
        lead={
          <Lead value={fillable.length.toLocaleString()} unit={`/ ${quoted.length.toLocaleString()}`}>
            quoted tokens have at least one executable route for a $25k order. For {rfqOnly.length} of them, mostly Ondo&apos;s long tail,
            Jupiter&apos;s AMM router finds nothing and only JupiterZ RFQ fills: no pools, minted to order.
          </Lead>
        }
      >
        <div className="grid gap-10 lg:grid-cols-[1.3fr_1fr]">
          <Tile title={<>By issuer: median best <span className="whitespace-nowrap">all-in</span> cost against fair value at $25k</>}>
            <div className="table-wide">
              <table className="btst-table">
                <thead><tr><th>Issuer</th><th>Tokens quoted</th><th>With a route</th><th>RFQ-only</th><th>Thin only</th><th>Buy, bps</th><th>Sell, bps</th></tr></thead>
                <tbody>
                  {issuers.map((x) => (
                    <tr key={x.iss}>
                      <td className="!static max-w-[11rem] !whitespace-normal">{x.iss}</td>
                      <td>{x.n}{x.tail ? <span className="text-faint"> ({x.tail} <Unit>tail</Unit>)</span> : null}</td>
                      <td>{Math.round((x.routed / x.n) * 100)}%</td><td>{x.rfqOnly}</td><td>{x.thin}</td><td><Cost v={x.buy} /></td><td><Cost v={x.sell} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Sources>
              Latest quote per token and route (13 h window). Tail = tier C. Costs are medians over tokens with a high-confidence fair value and a
              route within 1,000 bps; thin only = tokens whose best $25k buy costs more than that (a pool too small for the order).
            </Sources>
          </Tile>
          <Tile title="Who wins Jupiter Ultra's routing, last 24 h">
            <RouterBars rows={share} />
            <Sources>Share of routable Ultra quotes, all tiers. Other routers = OKX, DFlow and the rest of Ultra&apos;s list.</Sources>
          </Tile>
        </div>

        {h2h.length > 0 ? (
          <Tile title="Titan against Jupiter: paired quotes, last 3 days">
            <div className="table-wide">
              <table className="btst-table">
                <thead>
                  <tr>
                    <th>Side · size</th><th>Requests</th><th>Routed: Titan / Ultra / Metis</th>
                    <th>Titan − Ultra, median bps</th><th>Titan cheaper than Ultra</th>
                    <th>Titan − Metis, median bps</th><th>Titan cheaper than Metis</th>
                  </tr>
                </thead>
                <tbody>
                  {h2h.map((r) => (
                    <tr key={`${r.side}${r.size_usd}`}>
                      <td>{r.side} <span className="num">{compactUsd(r.size_usd)}</span></td>
                      <td>{r.n}<span className="text-faint"> · {r.tokens} <Unit>tokens</Unit></span></td>
                      <td>{pct(r.titan_routed)} / {pct(r.ultra_routed)} / {pct(r.metis_routed)}</td>
                      <td><Cost v={r.diff_ultra} /><span className="text-faint"> <Unit>n=</Unit>{r.n_u}</span></td><td>{pct(r.beats_ultra)}</td>
                      <td><Cost v={r.diff_metis} /><span className="text-faint"> <Unit>n=</Unit>{r.n_m}</span></td><td>{pct(r.beats_metis)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Sources>
              Tier A tokens. Each Titan Gateway request (best of its providers) is paired with the nearest Jupiter Ultra and Metis quote for the same
              token, side and size within 3 minutes; costs are all-in against fair value, negative = Titan cheaper. So far Titan&apos;s aggregator beats
              Jupiter&apos;s AMM router (Metis) at every size. Ultra pulls ahead from $100k because JupiterZ RFQ market makers fill there; Titan&apos;s
              RFQ providers (Ondo, Sunrise) are not yet enabled on our key, so this is AMM routing against AMM + RFQ.
            </Sources>
          </Tile>
        ) : null}

        <Tile title={<>Fill map: best <span className="whitespace-nowrap">all-in</span> cost against fair value at $25k, bps</>}>
          <div className="table-frame">
            <table className="btst-table">
              <thead>
                <tr>
                  <th>Token</th><th className="!text-left">Issuer</th><th>Tier</th><th>Buy</th><th className="!text-left">Best buy route</th><th>Sell</th>
                  <th className="!text-left">Best sell route</th><th>AMM buy</th><th>RFQ buy</th><th>Quoted</th>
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
                          <Link prefetch={false} href={`/fill?mint=${r.mint}`} className="font-medium text-foreground hover:text-primary hover:underline">{r.token_symbol}</Link>
                          <span className="ml-2 text-xs text-faint">{r.underlying}</span>
                        </td>
                        <td className="text-left text-muted-foreground">{r.issuer_name}</td>
                        <td>{r.tier}</td>
                        <td><Cost v={r.best_buy} /></td>
                        <td className="text-left text-muted-foreground">{r.best_buy != null ? <Venue route={r.best_buy_route} label={routeName(r.best_buy_route)} /> : r.any_route ? <Pill tone="warn">fair value low-confidence</Pill> : <Pill tone="bad">no route</Pill>}</td>
                        <td><Cost v={r.best_sell} /></td>
                        <td className="text-left text-muted-foreground">{r.best_sell != null ? <Venue route={r.best_sell_route} label={routeName(r.best_sell_route)} /> : "–"}</td>
                        <td><Cost v={r.amm_buy} /></td>
                        <td><Cost v={r.rfq_buy} /></td>
                        <td className="text-faint">{ago(r.last_ts)}</td>
                      </tr>
                    )),
                )}
              </tbody>
            </table>
          </div>
          <Sources>
            Cost = all-in effective price against the consensus fair value; positive is worse than fair value. Green = better than fair value, red = more
            than 75 bps worse. Shown only where the fair value is high-confidence (three or more independent sources). Jupiter Ultra includes its 10 bps
            fee. Universe and tiers (by tokenized 24h volume) from CoinGecko RWA data.
          </Sources>
          <CoinGeckoAttribution what="Universe, tiers and volumes" />
        </Tile>
      </Section>

      <Section
        n="02"
        kicker="Is the price well defined?"
        right={<Link className="link" href="/consistency">Open price consistency →</Link>}
        lead={
          <Lead value={covNames ? `${Math.round((covHigh / covNames) * 100)}%` : "–"}>
            of the {covNames.toLocaleString()} underlyings have a price that three or more independent sources agree on right now.
            {covNames ? ` ${Math.round((covAny / covNames) * 100)}% have any reference at all;` : ""} for the rest, a cost in bps cannot be measured,
            so none is shown.
          </Lead>
        }
      >
        <div className="grid gap-10 lg:grid-cols-2">
          <Tile title="Coverage by tier, now">
            <div className="table-wide"><table className="btst-table">
              <thead><tr><th>Tier</th><th>Underlyings</th><th>Any reference</th><th>High-confidence</th></tr></thead>
              <tbody>
                {cov.map((c) => (
                  <tr key={c.tier}>
                    <td>{c.tier === "A" ? "A · top 12" : c.tier === "B" ? "B · next 40" : "C · long tail"}</td>
                    <td>{c.names}</td>
                    <td>{c.with_fv} <span className="text-faint">({Math.round((c.with_fv / c.names) * 100)}%)</span></td>
                    <td>{c.high} <span className="text-faint">({Math.round((c.high / c.names) * 100)}%)</span></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
            <CoinGeckoAttribution what="Tiers by tokenized 24h volume" />
          </Tile>
          <div className="space-y-6 lg:pt-4">
            <StatRow>
              <Stat label="Fair-value minutes" value={(dc?.fv_minutes ?? 0).toLocaleString()} sub="one consensus price per underlying a minute" />
              <Stat label="Reference prints" value={(dc?.refs ?? 0).toLocaleString()} sub="perp DEXs, CEX perps, issuer prices" />
            </StatRow>
            <p className="prose-body text-sm text-muted-foreground">
              Fair value is a liquidity-weighted median of independent perp prices (Hyperliquid HIP-3, Lighter, Aster, Pacifica, Ostium, and CEX perps
              from CoinGecko&apos;s derivatives data), after collision and outlier filters. Jupiter&apos;s own stock price is one shared, lagging feed:
              shown for comparison, it never votes.
            </p>
          </div>
        </div>
      </Section>

      <Section
        n="03"
        kicker="Do LPs get rewarded?"
        right={<><Link className="link" href="/lp#scoreboard">Scoreboard by DEX →</Link> <Link className="link ml-4" href="/lp">Open LP P&amp;L →</Link></>}
        lead={
          <Lead value={nVerdict("rewarded")} unit={`/ ${judged.length}`}>
            pools with enough marked trades paid their LPs after adverse selection (1-hour markouts, 90% bootstrap interval above zero).
            {` ${nVerdict("not rewarded")} lost money to informed flow; ${nVerdict("break-even")} can't be told apart from zero.`}
            {bestDex ? ` ${dexLabel(bestDex.bucket)} pools do best: ${bestDex.rewarded} of ${bestDex.n} rewarded, ${bestDex.not_rewarded} not.` : ""}
          </Lead>
        }
      >
        <Tile title="Busiest pools, LP P&L marked one hour after each trade">
          <div className="table-wide">
            <table className="btst-table">
              <thead><tr><th>Pool</th><th className="!text-left">DEX</th><th>Trades marked</th><th>Volume</th><th>Fees</th><th>Net, marked 1h</th><th>bps of volume</th><th className="!text-left">Verdict</th></tr></thead>
              <tbody>
                {topPools.map((p) => (
                  <tr key={p.pool}>
                    <td><Link prefetch={false} href={`/lp?pool=${p.pool}`} className="hover:text-primary hover:underline">{p.name}</Link></td>
                    <td className="text-left text-muted-foreground">{p.dex}</td>
                    <td>{p.n_marked.toLocaleString()}</td>
                    <td>{compactUsd(p.volume_usd)}</td>
                    <td>{compactUsd(p.fee_usd)}</td>
                    <td className={p.mo_1h_usd == null ? "" : p.mo_1h_usd >= 0 ? "text-green" : "text-red"}>{compactUsd(p.mo_1h_usd)}</td>
                    <td>{bpsOf(p.mo_1h_usd, p.volume_usd)?.toFixed(1) ?? "–"}</td>
                    <td className="text-left"><Pill tone={VERDICT_TONE[p.verdict] ?? "neutral"}>{p.verdict}</Pill></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Sources>Every swap marked against the consensus fair value at the trade and 1 minute, 5 minutes and 1 hour later; fees read onchain. Pool-level, all LPs aggregated.</Sources>
          <CoinGeckoAttribution what="Pool trades, liquidity and volume" />
        </Tile>
      </Section>

      <Section
        n="04"
        kicker="Where does LP make sense?"
        right={<Link className="link" href="/screen">Open the screen →</Link>}
        lead={
          <Lead value={clear} unit={`/ ${scr.length.toLocaleString()}`}>
            pools clear the bar: positive net return after markouts, and fees above the loss-versus-rebalancing their volatility implies.
            {` ${cat("no_flow").length.toLocaleString()} hold liquidity that almost nobody trades against.`}
          </Lead>
        }
      >
        <Tile title="The screen, by category">
          <div className="table-wide">
            <table className="btst-table">
              <thead><tr><th>Category</th><th>Pools</th><th>Liquidity</th><th>24h volume</th><th className="!text-left">What it means</th></tr></thead>
              <tbody>
                {CATS.map(([k, l, why]) => (
                  <tr key={k}>
                    <td><Link prefetch={false} className="hover:text-primary hover:underline" href={`/screen?cat=${k}`}>{l}</Link></td>
                    <td>{cat(k).length.toLocaleString()}</td>
                    <td>{compactUsd(sum(cat(k).map((r) => r.liquidity)))}</td>
                    <td>{compactUsd(sum(cat(k).map((r) => r.vol_h24)))}</td>
                    <td className="whitespace-normal text-left text-muted-foreground">{why}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <CoinGeckoAttribution what="Pools, liquidity, volume, CEX perps" />
        </Tile>
      </Section>

      <section className="border-t border-rule pt-5">
        <div className="kicker mb-3">Collector health</div>
        <ul className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-3 lg:grid-cols-5">
          {fresh.map((f) => {
            const age = f.last_ok ? (Date.now() - new Date(f.last_ok).getTime()) / 1000 : Infinity;
            const tone = f.fails_24h > f.runs_24h / 2 ? "bad" : age < 3600 ? "good" : age < 86400 * 1.5 ? "warn" : "bad";
            return (
              <li key={f.task} className="flex items-center justify-between gap-2 border-b border-rule py-1" title={`${f.runs_24h} runs / ${f.fails_24h} failures in 24h; last n=${f.n}`}>
                <span className="text-foreground">{f.task}</span>
                <Pill tone={tone as "good" | "bad" | "warn"}>{ago(f.last_ok)}</Pill>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

/** Ultra router share as stacked bars in the fixed venue colours, percentages labelled in place. */
function RouterBars({ rows }: { rows: { size_usd: number; side: string; n: number; rfq: number; metis: number; other: number }[] }) {
  const segs = (r: (typeof rows)[number]) => [
    { k: "jupiterz" as const, v: r.rfq, name: "JupiterZ RFQ" },
    { k: "metis" as const, v: r.metis, name: "Metis" },
    { k: "router" as const, v: r.other, name: "other routers" },
  ];
  return (
    <div>
      <div className="chart-label mb-3 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
        {(["jupiterz", "metis", "router"] as const).map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5"><span className="swatch" style={{ background: VENUES[k].color }} />{VENUES[k].label}</span>
        ))}
      </div>
      <div className="border-y border-rule-strong">
        {rows.map((r, i) => (
          <div key={`${r.side}${r.size_usd}`} className={`grid grid-cols-[6rem_1fr_3.5rem] items-center gap-3 py-[7px] text-sm ${i ? "border-t border-rule" : ""}`}>
            <span>{r.side} <span className="num">{compactUsd(r.size_usd)}</span></span>
            <div className="flex h-[18px] overflow-hidden" role="img" aria-label={segs(r).map((s) => `${s.name} ${Math.round(s.v * 100)}%`).join(", ")}>
              {segs(r).map((s) => (
                <div key={s.k} className="chart-num flex items-center overflow-hidden whitespace-nowrap px-1.5 text-white" style={{ width: `${s.v * 100}%`, background: VENUES[s.k].color }}>
                  {s.v >= 0.12 ? `${Math.round(s.v * 100)}%` : ""}
                </div>
              ))}
            </div>
            <span className="chart-num text-right text-faint">{r.n.toLocaleString()}</span>
          </div>
        ))}
      </div>
      <div className="chart-label mt-1 text-right text-faint">quotes</div>
    </div>
  );
}
