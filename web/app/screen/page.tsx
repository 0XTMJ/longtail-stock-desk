import { Fragment } from "react";
import Link from "next/link";
import { CoinGeckoAttribution, Sources } from "@/components/attribution";
import { Empty, PageHeader, Seg, Tile, Unit } from "@/components/ui";
import { ago, compactUsd, dexLabel } from "@/lib/fmt";
import { screen } from "@/lib/queries";

export const dynamic = "force-dynamic";

const CATS: [string, string][] = [
  ["lp_hedged", "LP, hedged"],
  ["lp_unhedged", "LP, unhedged"],
  ["insufficient", "Not enough trades yet"],
  ["avoid", "Avoid"],
  ["no_flow", "Liquidity without flow"],
];

export default async function Screen({ searchParams }: { searchParams: Promise<{ cat?: string }> }) {
  const sp = await searchParams;
  const sel = CATS.some(([k]) => k === sp.cat) ? sp.cat! : null;
  const rows = await screen();
  // Fee APR is the number a pool page advertises: 24h volume × 365 × LP fee ÷ liquidity (same formula as collector/derive.py).
  const feeApr = (r: (typeof rows)[number]) =>
    r.fee_lp != null && r.liquidity ? ((r.vol_h24 ?? 0) * 365 * r.fee_lp) / r.liquidity : null;
  const FEE_APR_BAR = 0.2;
  const highApr = rows.filter((r) => (feeApr(r) ?? 0) > FEE_APR_BAR && r.verdict != null && r.verdict !== "insufficient data");
  // Examples: the busiest such pools, so the names are ones a reader knows rather than the most extreme APR.
  const highAprLose = highApr.filter((r) => r.verdict === "not rewarded").sort((a, b) => (b.vol_h24 ?? 0) - (a.vol_h24 ?? 0));
  const volHigh = rows.filter((r) => r.vol_flag === "cg_high");
  const volLow = rows.filter((r) => r.vol_flag === "cg_low");
  const pct0 = (v: number | null) => (v == null ? "–" : `${v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(1)}%`);
  return (
    <div className="space-y-12">
      <PageHeader title="Where does it make sense to LP?" kicker="Q4 · the screen">
        Every Solana pool of every tokenized stock with at least $1k of liquidity, scored on net LP return after markouts, fee APR against the
        loss-versus-rebalancing implied by perp volatility, how well the price is defined, whether a liquid perp exists to hedge, how much
        capacity is left before fees drop below a 10% APR hurdle, and whether RFQ takes the large flow.
      </PageHeader>
      {highAprLose.length ? (
        <p className="max-w-[72ch] text-sm leading-relaxed text-muted-foreground">
          <span className="text-foreground">A high fee APR is not a reason to LP.</span>{" "}
          Of the {highApr.length} pools with a verdict that advertise a fee APR above {FEE_APR_BAR * 100}%, {highAprLose.length} lose money once
          every trade is marked against fair value an hour later
          {highAprLose.slice(0, 2).map((r, i) => (
            <span key={r.pool}>
              {i ? "; " : ", e.g. "}
              <Link prefetch={false} className="link" href={`/lp?pool=${r.pool}`}>{r.name}</Link> on {dexLabel(r.dex)} ({pct0(feeApr(r))} fee APR, {pct0(r.net_apr_bps != null ? r.net_apr_bps / 1e4 : null)} net)
            </span>
          ))}
          . Fees are visible; adverse selection is not.
        </p>
      ) : null}
      {volHigh.length + volLow.length ? (
        <p className="max-w-[72ch] text-sm leading-relaxed text-muted-foreground">
          <span className="text-foreground">Volume check.</span> On {volHigh.length} pools CoinGecko&apos;s reported 24h volume is more than
          twice the trades we collected for the same 24 hours{volLow.length ? <>, and on {volLow.length} less than half</> : null}. Either a burst
          passed between polls (the trades endpoint returns only the latest 300) or, on steady pools, CoinGecko&apos;s trades feed holds fewer trades than the venue reports; either way the markouts cover only part of the flow; fee APR uses the reported volume. Flagged
          in the Vol check column; categories are unchanged.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 border-b border-rule pb-6">
        <span className="text-sm text-muted-foreground">Show</span>
        <Seg
          label="Category"
          items={[
            { href: "/screen", label: <>All <span className="num">{rows.length.toLocaleString()}</span></>, active: sel == null },
            ...CATS.map(([k, l]) => ({ href: `/screen?cat=${k}`, label: <>{l} <span className="num">{rows.filter((r) => r.category === k).length.toLocaleString()}</span></>, active: sel === k })),
          ]}
        />
      </div>
      {rows.length === 0 ? <Empty>The screen is computed every 30 minutes.</Empty> : null}
      {CATS.filter(([k]) => sel == null || sel === k).map(([k, l]) => {
        const rs = rows.filter((r) => r.category === k).slice(0, sel === k ? 1000 : k === "no_flow" ? 60 : 200);
        if (!rs.length) return null;
        return (
          <Tile key={k} id={k} title={<>{l} <span className="num-stat text-muted-foreground">{rows.filter((r) => r.category === k).length.toLocaleString()}</span> <Unit>pools</Unit></>}>
            <div className="table-frame">
              <table className="btst-table">
                <thead>
                  <tr><th>Pool · issuer · DEX</th><th>Liquidity</th><th>24h vol</th><th>Turnover</th><th>LP fee</th><th>Fee APR</th><th>Net APR</th><th>LVR</th><th>FV sources · band</th><th className="!text-left">Hedge</th><th>Capacity</th><th title="CoinGecko reported 24h volume ÷ the trades we collected, same 24 hours">Vol check</th></tr>
                </thead>
                <tbody>
                  {rs.map((r) => (
                    <Fragment key={r.pool}><tr className="[&>td]:border-b-0 [&>td]:pb-0">
                      <td className="!whitespace-normal">
                        <Link prefetch={false} className="hover:text-primary hover:underline" href={`/lp?pool=${r.pool}`}>{r.name}</Link>
                        <div className="whitespace-nowrap text-xs text-faint">{r.issuer} · {r.dex}</div>
                      </td>
                      <td>{compactUsd(r.liquidity)}</td>
                      <td>{compactUsd(r.vol_h24)}</td>
                      <td>{r.turnover != null ? `${r.turnover.toFixed(2)}×` : "–"}</td>
                      <td>{r.fee_lp != null ? `${(r.fee_lp * 100).toFixed(3)}%` : "–"}</td>
                      <td>{pct0(feeApr(r))}</td>
                      <td>{r.net_apr_bps != null ? `${(r.net_apr_bps / 100).toFixed(1)}%` : "–"}</td>
                      <td>{r.lvr_apr_bps != null ? `${(r.lvr_apr_bps / 100).toFixed(1)}%` : "–"}</td>
                      <td>{r.fv_sources != null ? `${r.fv_sources.toFixed(1)} · ${r.fv_band_bps?.toFixed(0)} bps` : "–"}</td>
                      <td className="text-left text-muted-foreground">{r.hedge_venue ? <>{r.hedge_venue.replace(" (Futures)", "").replace(" (Derivatives)", "")} <span className="num text-faint">{compactUsd(r.hedge_vol_24h)}</span></> : "none"}</td>
                      <td>{r.capacity_usd != null ? compactUsd(r.capacity_usd) : "–"}</td>
                      <td className={r.vol_flag ? "text-warn" : "text-faint"} title={r.vol_trades_24h != null ? `collected ${compactUsd(r.vol_trades_24h)}` : undefined}>
                        {r.vol_flag === "cg_high" && r.vol_ratio == null ? "no trades" : r.vol_ratio != null ? `${r.vol_ratio.toFixed(1)}×` : "–"}
                      </td>
                    </tr>
                    <tr><td colSpan={12} className="!static pb-2 pt-1 !text-xs leading-snug text-faint !whitespace-normal">{r.reason}</td></tr></Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </Tile>
        );
      })}
      <Sources>
        LVR = σ²/8 of pool value per year (constant-product formula, Milionis et al. 2022), σ from minute returns of the consensus FV; concentrated
        pools lose more for the same σ, so this is a floor. Fee APR = 24h volume × 365 × LP fee ÷ liquidity, the figure pool pages
        advertise, before adverse selection; Net APR is after trade-level markouts. Vol check = CoinGecko&apos;s reported 24h volume ÷ the
        trades its feed returned for the same 24 hours, flagged outside 0.5–2×. Capacity = liquidity that could be added before fee APR (24h volume × 365 × LP fee ÷
        liquidity) falls to 10%. Hedge = deepest perp or CEX perp for the underlying with ≥ $1M 24h volume. Updated {rows[0] ? ago(rows[0].updated_at) : "–"}.
      </Sources>
      <CoinGeckoAttribution what="Pools, liquidity, volume, CEX perps" />
    </div>
  );
}
