import Link from "next/link";
import { CoinGeckoAttribution, Sources } from "@/components/attribution";
import { FvChart } from "@/components/fv-chart";
import { TokenSearch } from "@/components/token-search";
import { Cost, Empty, PageHeader, Pill, Tile } from "@/components/ui";
import { unitRatio } from "@/server/pricing";
import { ago, px } from "@/lib/fmt";
import {
  dispersionBySession, fvCoverage, fvSeries, issuerGaps, latestFv, sourceBias, token, underlyingsWithFv, weekendScoreboard,
} from "@/lib/queries";

export const dynamic = "force-dynamic";

// The first weekend we capture: Friday 11 Dec close -> Monday 14 Dec open (UTC).
const WEEKEND = {
  fridayClose: "2026-12-11T21:00:00Z",
  sundayEvening: "2026-12-14T01:00:00Z", // Sun 20:00 ET, overnight session opens
  preOpen: "2026-12-14T14:29:00Z", // Mon 09:29 ET
  openFrom: "2026-12-14T14:31:00Z",
  openTo: "2026-12-14T14:46:00Z",
};

const SESS = ["regular", "extended", "overnight", "weekend"] as const;

export default async function Consistency({ searchParams }: { searchParams: Promise<{ u?: string; mint?: string }> }) {
  const sp = await searchParams;
  let u = sp.u?.toUpperCase() ?? null;
  if (!u && sp.mint) u = (await token(sp.mint))?.underlying ?? null;
  u = u ?? "NVDA";
  const [fv, series, gaps, list, disp, cov, bias] = await Promise.all([
    latestFv(u), fvSeries(u, 72), issuerGaps(u), underlyingsWithFv(), dispersionBySession(), fvCoverage(), sourceBias(),
  ]);
  const now = Date.now();
  const openDone = now > new Date(WEEKEND.openTo).getTime() + 60_000;
  const [sbPre, sbSun] = openDone
    ? await Promise.all([
        weekendScoreboard(WEEKEND.preOpen, WEEKEND.openFrom, WEEKEND.openTo, WEEKEND.fridayClose),
        weekendScoreboard(WEEKEND.sundayEvening, WEEKEND.openFrom, WEEKEND.openTo, WEEKEND.fridayClose),
      ])
    : [[], []];
  const sources = [...(fv?.sources ?? [])].sort((a, b) => Number(b.kept) - Number(a.kept) || (a.dev_bps ?? 0) - (b.dev_bps ?? 0));
  const chartData = series
    .filter((_, i) => i % Math.max(1, Math.floor(series.length / 400)) === 0)
    .map((r) => ({ x: new Date(r.ts).toISOString(), fv: r.fv, band: r.band_bps, n: r.n_sources }));
  const sessRows = SESS.map((s) => {
    const xs = series.filter((r) => r.session === s);
    const bands = xs.map((r) => r.band_bps).filter((b): b is number => b != null).sort((a, b) => a - b);
    return { s, n: xs.length, band: bands.length ? bands[Math.floor(bands.length / 2)] : null,
             src: xs.length ? xs.reduce((a, r) => a + r.n_sources, 0) / xs.length : null,
             high: xs.length ? xs.filter((r) => r.confidence === "high").length / xs.length : null };
  });

  return (
    <div className="space-y-12">
      <div className="space-y-5 border-b border-rule pb-6">
        <TokenSearch base="/consistency" placeholder="Pick an underlying: NVDA, TSLA, CRDO…" />
        <p className="flex flex-wrap gap-x-3.5 gap-y-1 text-sm leading-7 text-muted-foreground">
          <span className="text-foreground">Most sources:</span>
          {list.slice(0, 40).map((x) => (
            <span key={x.underlying}>
              <Link prefetch={false} href={`/consistency?u=${encodeURIComponent(x.underlying)}`}
                aria-current={x.underlying === u ? "page" : undefined}
                className={x.underlying === u ? "text-foreground underline decoration-2 underline-offset-4" : "hover:text-foreground hover:underline"}>
                {x.underlying}<sup className="num ml-0.5 text-[10px] text-faint">{x.n}</sup>
              </Link>
            </span>
          ))}
        </p>
      </div>

      <PageHeader title={`Is the price of ${u} well defined?`} kicker="Q2 · are the prices consistent?">
        Every reference source for the underlying, its deviation from the consensus fair value, whether it was kept or rejected,
        how the band moves by session, and what each issuer&apos;s token trades at against it.
      </PageHeader>

      <div className="grid gap-10 lg:grid-cols-3">
        <Tile title={`Reference stack, ${u}`} className="lg:col-span-2" right={fv ? <span className="text-xs text-faint">{ago(fv.ts)} · {fv.session} session</span> : null}>
          {fv ? (
            <>
              <div className="mb-4 flex flex-wrap items-baseline gap-x-5 gap-y-2">
                <span className="display text-[2.75rem] leading-none">{fv.fv != null ? `$${px(fv.fv)}` : "–"}</span>
                <Pill tone={fv.confidence === "high" ? "good" : fv.confidence === "low" ? "warn" : "bad"}>{fv.confidence} confidence</Pill>
                <span className="text-xs text-muted-foreground"><span className="num text-foreground">{fv.n_sources}</span> independent sources</span>
                <span className="text-xs text-muted-foreground">band <span className="num text-foreground">{fv.band_bps?.toFixed(1) ?? "–"}</span> bps</span>
              </div>
              <div className="table-wide"><table className="btst-table">
                <thead><tr><th>Source</th><th className="!text-left">Kind</th><th>Price</th><th>vs FV, bps</th><th>Weight</th><th className="!text-left">Used</th></tr></thead>
                <tbody>
                  {sources.map((s) => (
                    <tr key={s.source}>
                      <td>{s.source}</td>
                      <td className="text-left text-muted-foreground">{s.kind}</td>
                      <td>{px(s.price)}</td>
                      <td><span className="num">{s.dev_bps != null ? s.dev_bps.toFixed(1) : "–"}</span></td>
                      <td>{s.weight != null ? s.weight.toFixed(1) : "–"}</td>
                      <td className="text-left">{s.kept ? <Pill tone="good">kept</Pill> : <Pill tone={s.reason === "reference_only" ? "neutral" : "bad"}>{s.reason}</Pill>}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
              <Sources>
                Perp DEXs read directly (Hyperliquid HIP-3 dexes, Lighter, Aster, Pacifica, Ostium); CEX perps from CoinGecko derivatives tickers linked
                to this RWA by rwa_id. Weight = log10 of 24h notional volume. ref:jupiter_stock is the stock price Jupiter attaches to every issuer&apos;s
                token: shown for comparison, never used (it is one shared feed and lags the perps).
              </Sources>
              <CoinGeckoAttribution what="CEX perps (cex_perps: every exchange listing the RWA, folded into one volume-weighted source at CoinGecko's 5-minute snapshots)" className="mt-1" />
            </>
          ) : <Empty>No reference source lists {u}. Its tokens can only be valued against the issuer or the token&apos;s own trades.</Empty>}
        </Tile>
        <Tile title="By session, last 72 h">
          <div className="table-wide"><table className="btst-table">
            <thead><tr><th>Session</th><th>Sources</th><th>Band</th><th>High conf.</th></tr></thead>
            <tbody>
              {sessRows.map((r) => (
                <tr key={r.s}>
                  <td>{r.s}</td>
                  <td>{r.src != null ? r.src.toFixed(1) : "–"}</td>
                  <td>{r.band != null ? `${r.band.toFixed(1)} bps` : "–"}</td>
                  <td>{r.high != null ? `${Math.round(r.high * 100)}%` : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          <Sources>Medians over every minute in the window. Ostium drops out when its market is closed; issuer prices never vote.</Sources>
        </Tile>
      </div>

      <Tile title={`Fair value and band, ${u}, last 72 h`}>
        <FvChart data={chartData} />
      </Tile>

      <Tile title={`Cross-issuer gaps, ${u}`}>
        {gaps.length ? (
          <div className="table-wide"><table className="btst-table">
            <thead><tr><th>Token</th><th className="!text-left">Issuer</th><th>Exec. mid ($1k)</th><th>Mid vs FV, bps</th><th>Buy cost</th><th>Sell cost</th><th>Jupiter price vs FV</th><th>Quoted</th></tr></thead>
            <tbody>
              {gaps.map((g) => {
                // Prices are per underlying unit (collector-verified ratio). Guard: a price more than 2x or less than 0.5x
                // FV is never shown as a gap in bps.
                const inBand = (p: number | null) => p != null && g.fv != null && p / g.fv >= 0.5 && p / g.fv <= 2;
                const fvOk = g.fv != null && g.fv_conf === "high";
                const ur = g.unit_ratio && g.unit_ratio > 0 ? g.unit_ratio : unitRatio(g.jup_px, g.fv, g.issuer_name);
                const unitsKnown = ur != null;
                const jup = g.jup_px && ur ? g.jup_px / ur : null;
                const raw = g.buy_px && g.sell_px ? (g.buy_px + g.sell_px) / 2 : null;
                const midOk = inBand(g.buy_px) && inBand(g.sell_px);
                const mid = midOk ? raw : null;
                const gap = mid && fvOk ? (mid / g.fv! - 1) * 1e4 : null;
                const jg = jup && fvOk && inBand(jup) ? (jup / g.fv! - 1) * 1e4 : null;
                const status = !fvOk ? (raw || g.jup_px ? "FV not high-confidence" : null)
                  : !unitsKnown && (raw || g.jup_px) ? "units differ"
                  : raw && !midOk ? "no clean quote"
                  : !raw && jup && !inBand(jup) ? "no market" : null;
                return (
                  <tr key={g.mint}>
                    <td><Link prefetch={false} className="hover:text-primary hover:underline" href={`/fill?mint=${g.mint}&size=1000`}>{g.token_symbol}</Link></td>
                    <td className="text-left text-muted-foreground">{g.issuer_name}</td>
                    <td>{mid ? px(mid) : "–"}</td>
                    <td>{status === "FV not high-confidence" ? <span className="text-faint">{status}</span> : status ? <Pill tone="warn">{status}</Pill> : <span className="num">{gap != null ? gap.toFixed(1) : "–"}</span>}</td>
                    <td><Cost v={g.buy_cost} /></td>
                    <td><Cost v={g.sell_cost} /></td>
                    <td><span className="num">{jg != null ? jg.toFixed(1) : "–"}</span></td>
                    <td className="text-faint">{ago(g.ts)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        ) : <Empty>No Solana token for {u}.</Empty>}
        <Sources>
          Executable mid = average of the best $1k buy and best $1k sell price across all quoted routes in the latest 15 minutes. A gap is only an opportunity if the buy cost on the cheap token plus
          the sell cost on the rich one is smaller than the gap. Prices are per share (per troy ounce for gram-gold tokens), using the token-to-share
          ratio checked against Jupiter&apos;s price. Gaps are only scored against a high-confidence FV, and a best buy or best sell below 0.5× or above 2× FV is never
          shown as a gap: “no clean quote” means no route has real depth at $1k; “no market” means there is no route and Jupiter&apos;s price comes from an
          empty pool; “units differ” means the token&apos;s units couldn&apos;t be matched to a share.
        </Sources>
      </Tile>

      <Tile title="Weekend price discovery: Friday 11 Dec close to Monday 14 Dec open">
        {openDone && sbPre.length ? (
          <div className="grid gap-10 lg:grid-cols-2">
            {[["Price at Mon 09:29 ET (pre-open)", sbPre], ["Price at Sun 20:00 ET (weekend only)", sbSun]].map(([title, rows]) => (
              <div key={title as string}>
                <div className="display mb-2 text-base text-foreground">{title as string}</div>
                <div className="table-wide"><table className="btst-table">
                  <thead><tr><th>Source</th><th>Names</th><th>Median error</th><th>Fri close error</th><th>Beat Fri close</th><th>Direction hit</th></tr></thead>
                  <tbody>
                    {(rows as Awaited<ReturnType<typeof weekendScoreboard>>).map((r) => (
                      <tr key={r.source}>
                        <td>{r.source}</td>
                        <td>{r.names}</td>
                        <td>{r.med_err_bps?.toFixed(1)} bps</td>
                        <td className="text-faint">{r.naive_err_bps?.toFixed(1)} bps</td>
                        <td>{Math.round(r.beat_naive * 100)}%</td>
                        <td>{r.dir_hit != null ? `${Math.round(r.dir_hit * 100)}%` : "–"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              </div>
            ))}
          </div>
        ) : (
          <p className="prose-body text-sm text-muted-foreground">
            <span className="text-foreground">Collecting.</span> Every source&apos;s price is stored each minute through the weekend; at 14:46 UTC on Monday 14 Dec this table ranks which
            source (each perp DEX, each CEX perp, each issuer&apos;s token on Solana) best predicted the Monday open (consensus FV averaged over
            09:31–09:46 ET), against the naive Friday-close predictor.
          </p>
        )}
        <Sources>Error = |source price / Monday open − 1|. Direction hit = the source moved the same way from Friday&apos;s close as the open did.</Sources>
      </Tile>

      <div className="grid gap-10 lg:grid-cols-2">
        <Tile title="Is the price defined at all? Universe coverage now">
          <div className="table-wide"><table className="btst-table">
            <thead><tr><th>Tier</th><th>Underlyings</th><th>Any reference</th><th>High-confidence FV</th></tr></thead>
            <tbody>
              {cov.map((c) => (
                <tr key={c.tier}><td>{c.tier}</td><td>{c.names}</td><td>{c.with_fv} ({Math.round((c.with_fv / c.names) * 100)}%)</td><td>{c.high} ({Math.round((c.high / c.names) * 100)}%)</td></tr>
              ))}
            </tbody>
          </table></div>
          <Sources>Tiers by tokenized 24h volume from CoinGecko RWA data: A = top 12 underlyings, B = next 40, C = every other name with a Solana token.</Sources>
          <CoinGeckoAttribution what="Universe and tiers" className="mt-1" />
          <div className="display mt-8 text-base text-foreground">Dispersion by tier and session (all minutes collected)</div>
          <div className="table-wide mt-1"><table className="btst-table">
            <thead><tr><th>Tier</th>{SESS.map((s) => <th key={s}>{s}</th>)}</tr></thead>
            <tbody>
              {["A", "B", "C"].map((t) => (
                <tr key={t}>
                  <td>{t}</td>
                  {SESS.map((s) => {
                    const d = disp.find((x) => x.tier === t && x.session === s);
                    return <td key={s} title={d ? `${d.names} names, median ${d.n_med} sources, ${Math.round(d.high_share * 100)}% high-confidence` : ""}>{d?.band_med != null ? `${d.band_med.toFixed(1)} bps · ${d.n_med}` : "·"}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table></div>
          <Sources>Cell = median FV band · median number of sources.</Sources>
        </Tile>
        <Tile title="Who sits where: each source's median deviation from fair value, bps">
          <div className="table-frame">
            <table className="btst-table">
              <thead><tr><th>Source</th>{SESS.map((s) => <th key={s}>{s}</th>)}</tr></thead>
              <tbody>
                {[...new Set(bias.map((b) => b.source))].map((src) => (
                  <tr key={src}>
                    <td>{src}</td>
                    {SESS.map((s) => {
                      const b = bias.find((x) => x.source === src && x.session === s);
                      return <td key={s} title={b ? `${b.n} obs, median |dev| ${b.med_abs?.toFixed(1)} bps, rejected ${Math.round(b.rejected * 100)}%` : ""}>{b?.med != null ? b.med.toFixed(1) : "·"}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Sources>Signed median deviation of each source from the consensus across all names (hover for |dev| and rejection rate).</Sources>
        </Tile>
      </div>
    </div>
  );
}
