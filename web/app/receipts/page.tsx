import Link from "next/link";
import { Sources } from "@/components/attribution";
import { Empty, PageHeader, Pill, Tile } from "@/components/ui";
import { ago, px, shortAddr } from "@/lib/fmt";
import { receipts } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function Receipts() {
  const rows = await receipts();
  return (
    <div className="space-y-12">
      <PageHeader title="Receipts" kicker="Do the quotes hold?">
        Real swaps signed by a user&apos;s own wallet from the fill desk. Each one keeps the quote it was signed against, the executed amounts parsed
        from Jupiter&apos;s execution result, and the fair value at the time: quoted cost, realised cost and slippage, all in bps.
      </PageHeader>
      <Tile title={`${rows.length} ${rows.length === 1 ? "execution" : "executions"}`}>
        {rows.length ? (
          <div className="table-wide">
            <table className="btst-table">
              <thead><tr><th>When</th><th>Token</th><th>Side</th><th>Size</th><th className="!text-left">Router</th><th>FV</th><th>Quoted px</th><th>Filled px</th><th>Quoted cost</th><th>Realised cost</th><th>Slippage</th><th className="!text-left">Status</th><th>Tx</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{ago(r.ts)}</td>
                    <td className="txt"><Link prefetch={false} className="ticker hover:text-primary hover:underline" href={`/fill?mint=${r.mint}`}>{r.token_symbol ?? shortAddr(r.mint)}</Link></td>
                    <td className="txt">{r.side}</td>
                    <td>${(r.size_usd ?? 0).toLocaleString()}</td>
                    <td className="text-left">{r.router}</td>
                    <td>{r.fv != null ? px(r.fv) : "–"}</td>
                    <td>{px(r.quoted_px)}</td>
                    <td>{px(r.actual_px)}</td>
                    <td>{r.quoted_cost_bps?.toFixed(1) ?? "–"}</td>
                    <td>{r.actual_cost_bps?.toFixed(1) ?? "–"}</td>
                    <td>{r.slippage_bps?.toFixed(1) ?? "–"}</td>
                    <td className="text-left">{r.status === "Success" ? <Pill tone="good">filled</Pill> : <Pill tone="bad" title={r.error ?? ""}>{r.status}</Pill>}</td>
                    <td>{r.signature ? <a className="link" href={`https://solscan.io/tx/${r.signature}`} target="_blank" rel="noreferrer"><code className="code">{shortAddr(r.signature)}</code></a> : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>No executions yet. Connect a wallet on the <Link className="link" href="/fill">fill desk</Link> and sign a small swap.</Empty>}
        <Sources>Costs against the consensus FV (positive = worse than FV); slippage = filled vs quoted price. The wallet signs; this app never holds keys.</Sources>
      </Tile>
    </div>
  );
}
