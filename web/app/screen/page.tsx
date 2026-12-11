import Link from "next/link";
import { CoinGeckoAttribution, Sources } from "@/components/attribution";
import { Empty, PageHeader, Pill, Tile } from "@/components/ui";
import { ago, compactUsd } from "@/lib/fmt";
import { screen } from "@/lib/queries";

export const dynamic = "force-dynamic";

const CATS: [string, string, "good" | "accent" | "warn" | "bad" | "neutral"][] = [
  ["lp_hedged", "LP, hedged", "good"],
  ["lp_unhedged", "LP, unhedged", "accent"],
  ["insufficient", "Not enough trades yet", "neutral"],
  ["avoid", "Avoid", "bad"],
  ["no_flow", "Liquidity without flow", "warn"],
];

export default async function Screen() {
  const rows = await screen();
  return (
    <div className="space-y-6">
      <PageHeader title="Where does it make sense to LP?" kicker="Q4 · the screen">
        Every Solana pool of every tokenized stock with at least $1k of liquidity, scored on net LP return after markouts, fee APR against the
        loss-versus-rebalancing implied by perp volatility, how well the price is defined, whether a liquid perp exists to hedge, how much
        capacity is left before fees drop below a 10% APR hurdle, and whether RFQ takes the large flow.
      </PageHeader>
      <div className="flex flex-wrap gap-2">
        {CATS.map(([k, l, t]) => (
          <a key={k} href={`#${k}`}><Pill tone={t}>{l}: {rows.filter((r) => r.category === k).length}</Pill></a>
        ))}
      </div>
      {rows.length === 0 ? <Empty>The screen is computed every 30 minutes.</Empty> : null}
      {CATS.map(([k, l, t]) => {
        const rs = rows.filter((r) => r.category === k).slice(0, k === "no_flow" ? 60 : 200);
        if (!rs.length) return null;
        return (
          <Tile key={k} title={<span id={k}>{l} · {rows.filter((r) => r.category === k).length} pools</span>}>
            <div className="overflow-x-auto">
              <table className="btst-table">
                <thead>
                  <tr><th>Pool</th><th>Issuer</th><th>DEX</th><th>Liquidity</th><th>24h vol</th><th>Turnover</th><th>LP fee</th><th>Net APR</th><th>LVR</th><th>FV src · band</th><th>Hedge</th><th>Capacity</th><th className="!text-left">Why</th></tr>
                </thead>
                <tbody>
                  {rs.map((r) => (
                    <tr key={r.pool}>
                      <td><Link className="hover:text-primary" href={`/lp?pool=${r.pool}`}>{r.name}</Link></td>
                      <td className="text-left text-muted-foreground">{r.issuer}</td>
                      <td className="text-left text-muted-foreground">{r.dex}</td>
                      <td>{compactUsd(r.liquidity)}</td>
                      <td>{compactUsd(r.vol_h24)}</td>
                      <td>{r.turnover != null ? `${r.turnover.toFixed(2)}×` : "–"}</td>
                      <td>{r.fee_lp != null ? `${(r.fee_lp * 100).toFixed(3)}%` : "–"}</td>
                      <td>{r.net_apr_bps != null ? `${(r.net_apr_bps / 100).toFixed(1)}%` : "–"}</td>
                      <td>{r.lvr_apr_bps != null ? `${(r.lvr_apr_bps / 100).toFixed(1)}%` : "–"}</td>
                      <td>{r.fv_sources != null ? `${r.fv_sources.toFixed(1)} · ${r.fv_band_bps?.toFixed(0)} bps` : "–"}</td>
                      <td className="text-left text-muted-foreground">{r.hedge_venue ? `${r.hedge_venue} (${compactUsd(r.hedge_vol_24h)})` : "none"}</td>
                      <td>{r.capacity_usd != null ? compactUsd(r.capacity_usd) : "–"}</td>
                      <td className="max-w-[28rem] whitespace-normal text-left text-xs text-muted-foreground">{r.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Tile>
        );
      })}
      <Sources>
        LVR = σ²/8 of pool value per year (constant-product formula, Milionis et al. 2022), σ from minute returns of the consensus FV; concentrated
        pools lose more for the same σ, so this is a floor. Capacity = liquidity that could be added before fee APR (24h volume × 365 × LP fee ÷
        liquidity) falls to 10%. Hedge = deepest perp or CEX perp for the underlying with ≥ $1M 24h volume. Updated {rows[0] ? ago(rows[0].updated_at) : "–"}.
      </Sources>
      <CoinGeckoAttribution what="Pools, liquidity, volume, CEX perps" />
    </div>
  );
}
