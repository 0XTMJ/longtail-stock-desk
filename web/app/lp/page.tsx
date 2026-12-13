import Link from "next/link";
import { CoinGeckoAttribution, Sources } from "@/components/attribution";
import { LpChart } from "@/components/lp-chart";
import { Empty, PageHeader, Pill, Seg, Stat, StatRow, Tile } from "@/components/ui";
import { ago, compactUsd, dexLabel, shortAddr } from "@/lib/fmt";
import { lpCumulative, lpList, lpPool, lpScoreboard, poolMeta, type LpBucket, type LpStats } from "@/lib/queries";

export const dynamic = "force-dynamic";

const usd2 = (v: number | null | undefined) =>
  v == null || !isFinite(v) ? "–" : `${v < 0 ? "−" : ""}$${Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: Math.abs(v) < 100 ? 2 : 0 })}`;
const bpsOf = (pnl: number | null | undefined, vol: number | null | undefined) => (pnl == null || !vol ? null : (pnl / vol) * 1e4);

function VerdictPill({ v }: { v: string }) {
  const tone = v === "rewarded" ? "good" : v === "not rewarded" ? "bad" : v === "break-even" ? "warn" : "neutral";
  return <Pill tone={tone}>{v}</Pill>;
}

function Verdict({ v }: { v: string }) {
  const c = v === "rewarded" ? "var(--green)" : v === "not rewarded" ? "var(--red)" : v === "break-even" ? "var(--warn)" : "var(--ink-3)";
  return <span className="display inline-flex items-center gap-2 text-[1.375rem] leading-none"><span className="dot" style={{ background: c }} />{v}</span>;
}

function Split({ title, data }: { title: string; data: LpStats["by_session"] }) {
  const keys = data ? Object.keys(data) : [];
  if (!keys.length) return null;
  return (
    <div>
      <div className="display mb-2 text-base text-foreground">{title}</div>
      <div className="table-wide"><table className="btst-table">
        <thead><tr><th>Bucket</th><th>Trades</th><th>Volume</th><th>LP fee</th><th>Edge at trade</th><th>Marked 5m</th><th>Marked 1h</th><th>1h, bps of vol</th></tr></thead>
        <tbody>
          {keys.map((k) => {
            const a = data![k]!;
            return (
              <tr key={k}>
                <td>{k}</td><td>{a.n}</td><td>{compactUsd(a.volume)}</td><td>{usd2(a.fee)}</td><td>{usd2(a.edge0)}</td>
                <td>{usd2(a.mo_5m)}</td><td className={a.mo_1h >= 0 ? "text-green" : "text-red"}>{usd2(a.mo_1h)}</td>
                <td>{bpsOf(a.mo_1h, a.volume)?.toFixed(1) ?? "–"}</td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
    </div>
  );
}

const sbps = (v: number | null | undefined) => (v == null || !isFinite(v) ? "–" : `${v < 0 ? "−" : v > 0 ? "+" : ""}${Math.abs(v).toFixed(1)}`);
const BY: [LpBucket["dim"], string, string][] = [["dex", "DEX", "DEX"], ["size", "liquidity", "Liquidity now"], ["age", "pool age", "Pool age"]];

/** Market-wide: how often LPs come out ahead, and by how much, split by DEX, pool size or pool age. */
function Scoreboard({ rows, by }: { rows: LpBucket[]; by: LpBucket["dim"] }) {
  const all = rows.find((r) => r.dim === "all");
  if (!all || !all.n) return null;
  const rs = rows.filter((r) => r.dim === by);
  const head = BY.find(([k]) => k === by)?.[2] ?? "Bucket";
  return (
    <Tile
      id="scoreboard"
      title="Scoreboard: which pools pay their LPs"
      right={<Seg label="Split by" items={BY.map(([k, l]) => ({ href: `/lp?by=${k}#scoreboard`, label: `by ${l}`, active: k === by }))} />}
    >
      <StatRow className="mb-6">
        <Stat label="Pools with a verdict" value={all.n} sub="30 or more marked trades" />
        <Stat label="Rewarded / not" value={<>{all.rewarded} <span className="text-faint">/</span> {all.not_rewarded}</>} sub={`90% interval above / below zero; ${all.break_even} can't be told from zero`} />
        <Stat label="Ahead on the point estimate" value={`${all.ahead} (${Math.round((all.ahead / all.n) * 100)}%)`} sub="net LP P&L marked 1h > 0" />
        <Stat label="Median pool" value={`${sbps(all.med_bps)} bps`} sub={`of volume · p10 ${sbps(all.p10_bps)} · p90 ${sbps(all.p90_bps)}`} />
        <Stat label="Worst / best pool" value={<>{sbps(all.worst_bps)} <span className="text-faint">/</span> {sbps(all.best_bps)}</>} sub="bps of volume" />
      </StatRow>
      <div className="table-wide"><table className="btst-table">
        <thead><tr><th>{head}</th><th>Pools</th><th>Rewarded</th><th>Not rewarded</th><th>Break-even</th><th>Ahead</th><th>Median bps</th><th>p10 · p90</th><th>Worst · best</th><th>Volume</th></tr></thead>
        <tbody>
          {rs.map((r) => (
            <tr key={r.bucket}>
              <td>{by === "dex" ? dexLabel(r.bucket) : r.bucket}</td>
              <td>{r.n}</td>
              <td className={r.rewarded ? "text-green" : ""}>{r.rewarded}</td>
              <td className={r.not_rewarded ? "text-red" : ""}>{r.not_rewarded}</td>
              <td>{r.break_even}</td>
              <td>{Math.round((r.ahead / r.n) * 100)}%</td>
              <td className={r.med_bps == null ? "" : r.med_bps >= 0 ? "text-green" : "text-red"}>{sbps(r.med_bps)}</td>
              <td>{sbps(r.p10_bps)} · {sbps(r.p90_bps)}</td>
              <td>{sbps(r.worst_bps)} · {sbps(r.best_bps)}</td>
              <td>{compactUsd(r.volume)}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <Sources>
        Every pool with a verdict (30+ trades marked 1h later). bps = net LP P&L marked 1h after each trade ÷ the pool&apos;s volume. A win rate alone
        says little: look at the median and the tails. Bonding curves (pump.fun, LaunchLab, Meteora DBC), order books (Manifest) and proprietary
        market makers (ZeroFi) have no LPs and are left out. Meteora DLMM fees are the base fee only, so Meteora results are a floor. Liquidity is
        the pool&apos;s latest; age from CoinGecko&apos;s pool creation time.
      </Sources>
    </Tile>
  );
}

export default async function LpPage({ searchParams }: { searchParams: Promise<{ pool?: string; by?: string }> }) {
  const sp = await searchParams;
  if (!sp.pool) {
    const [list, board] = await Promise.all([lpList(), lpScoreboard()]);
    const by = (BY.find(([k]) => k === sp.by)?.[0] ?? "dex") as LpBucket["dim"];
    return (
      <div className="space-y-12">
        <PageHeader title="Do LPs get rewarded?" kicker="Q3 · trade-level LP P&L">
          Every swap against a tokenized-stock pool is marked against the consensus fair value at the trade and 1 minute, 5 minutes and
          1 hour later. Fee income minus adverse selection, per pool, with a bootstrap confidence interval and a verdict (no verdict on
          fewer than 30 marked trades).
        </PageHeader>
        <Scoreboard rows={board} by={by} />
        <Tile title="Pools with trades, by volume">
          {list.length ? (
            <div className="table-frame">
              <table className="btst-table">
                <thead><tr><th>Pool · issuer · DEX</th><th>LP fee</th><th>Trades (marked)</th><th>Volume</th><th>Fees</th><th>Net marked 1h</th><th>bps of vol</th><th>Net APR on liq.</th><th className="!text-left">Verdict</th></tr></thead>
                <tbody>
                  {list.map((p) => (
                    <tr key={p.pool}>
                      <td>
                        <Link href={`/lp?pool=${p.pool}`} prefetch={false} className="hover:text-primary hover:underline">{p.name}</Link>
                        <div className="text-xs text-faint">{p.issuer} · {p.dex}</div>
                      </td>
                      <td>{p.fee_lp != null ? `${(p.fee_lp * 100).toFixed(3)}%` : "–"}</td>
                      <td>{p.n_trades} ({p.n_marked})</td>
                      <td>{compactUsd(p.volume_usd)}</td>
                      <td>{usd2(p.fee_usd)}</td>
                      <td className={p.mo_1h_usd == null ? "" : p.mo_1h_usd >= 0 ? "text-green" : "text-red"}>{p.n_marked ? usd2(p.mo_1h_usd) : "–"}</td>
                      <td>{p.n_marked ? bpsOf(p.mo_1h_usd, p.volume_usd)?.toFixed(1) : "–"}</td>
                      <td>{p.net_apr_bps != null ? `${(p.net_apr_bps / 100).toFixed(1)}%` : "–"}</td>
                      <td className="text-left"><VerdictPill v={p.verdict} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty>Markouts are computed once trades are an hour old; check back shortly.</Empty>}
          <CoinGeckoAttribution what="Pool trades, liquidity and volume" className="mt-2" />
        </Tile>
      </div>
    );
  }
  const [s, meta, cum] = await Promise.all([lpPool(sp.pool), poolMeta(sp.pool), lpCumulative(sp.pool)]);
  if (!meta) return <Empty>Unknown pool.</Empty>;
  let acc = { fee: 0, edge0: 0, mo_5m: 0, mo_1h: 0 };
  const chart = cum.map((r) => {
    acc = { fee: acc.fee + r.fee, edge0: acc.edge0 + r.edge0, mo_5m: acc.mo_5m + r.mo_5m, mo_1h: acc.mo_1h + r.mo_1h };
    return { x: new Date(r.ts).toISOString(), fees: acc.fee, "marked 1h (net)": acc.mo_1h, "adverse selection": acc.mo_1h - acc.fee };
  });
  return (
    <div className="space-y-12">
      <PageHeader title={meta.name} kicker={`LP P&L · ${meta.dex}`}>
        Pool <span className="num text-[0.85em] text-foreground">{shortAddr(meta.pool, 6)}</span> ·{" "}
        LP fee {meta.fee_lp != null ? `${(meta.fee_lp * 100).toFixed(3)}%` : "unknown"} of notional{meta.src ? ` (${meta.src})` : ""} ·
        liquidity {compactUsd(meta.reserve_usd)} · 24h volume {compactUsd(meta.vol_h24)} · {meta.tx_h24 ?? "–"} swaps/day ·{" "}
        <Link className="link" href={`/fill?mint=${meta.mint}`}>fill desk</Link>
      </PageHeader>
      {s && s.n_marked ? (
        <>
          <StatRow>
            <Stat label="Verdict" value={<Verdict v={s.verdict} />} sub={`${s.n_marked} marked trades over ${s.hours.toFixed(0)} h`} />
            <Stat label="Fees earned" value={usd2(s.fee_usd)} sub={s.fee_apr_bps != null ? `${(s.fee_apr_bps / 100).toFixed(1)}% APR on liquidity` : "fee rate unknown"} />
            <Stat label="Adverse selection" value={usd2(s.mo_1h_usd != null && s.fee_usd != null ? s.mo_1h_usd - s.fee_usd : null)} sub="marked 1h minus fees" />
            <Stat label="Net LP P&L (1h)" value={usd2(s.mo_1h_usd)} sub={`90% CI ${usd2(s.ci_lo)} to ${usd2(s.ci_hi)}`} />
            <Stat label="Net APR on liquidity" value={s.net_apr_bps != null ? `${(s.net_apr_bps / 100).toFixed(1)}%` : "–"} sub={`avg liquidity ${compactUsd(s.avg_liq)}`} />
          </StatRow>
          <Tile title="Cumulative LP P&L, USD">
            <LpChart data={chart} />
            <Sources>
              Fees = notional × LP fee. Marked 1h = LP P&L of each swap against FV one hour later, fee included; adverse selection = marked − fees.
              Pool-level, all LPs aggregated: an individual CLMM position depends on its range. Directional exposure is hedgeable risk, not return,
              and is excluded.
            </Sources>
          </Tile>
          <Tile title="Markout horizons">
            <div className="table-wide max-w-xl"><table className="btst-table">
              <thead><tr><th>Horizon</th><th>LP P&L</th><th>bps of volume</th></tr></thead>
              <tbody>
                {[["at the trade (spread + fee)", s.edge0_usd], ["+1 minute", s.mo_1m_usd], ["+5 minutes", s.mo_5m_usd], ["+1 hour", s.mo_1h_usd]].map(([l, v]) => (
                  <tr key={l as string}><td>{l as string}</td><td>{usd2(v as number)}</td><td>{bpsOf(v as number, s.volume_usd)?.toFixed(1) ?? "–"}</td></tr>
                ))}
              </tbody>
            </table></div>
          </Tile>
          <Tile title="Splits">
            <div className="space-y-8">
              <Split title="By session" data={s.by_session} />
              <Split title="By trade size" data={s.by_size} />
            </div>
          </Tile>
          <p className="num text-xs text-faint">Window {new Date(s.first_ts).toUTCString()} → {new Date(s.last_ts).toUTCString()} · updated {ago(s.updated_at)}</p>
        </>
      ) : (
        <Empty>No trades marked yet for this pool: trades are marked once they are an hour old and the fair value is high-confidence.</Empty>
      )}
      <CoinGeckoAttribution what="Pool trades, liquidity and volume" />
    </div>
  );
}
