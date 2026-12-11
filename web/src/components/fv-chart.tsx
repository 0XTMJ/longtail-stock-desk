"use client";

import { LineChart } from "@/ui/charts";

export function FvChart({ data }: { data: { x: string; fv: number | null; band: number | null; n: number }[] }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div>
        <div className="tile-label mb-1">Consensus FV (USD)</div>
        <LineChart data={data} series={[{ key: "fv", label: "FV" }]} xFormat="hour" height={220} />
      </div>
      <div>
        <div className="tile-label mb-1">Band (bps) and number of sources</div>
        <LineChart data={data} series={[{ key: "band", label: "band bps" }, { key: "n", label: "sources", opacity: 0.6 }]} xFormat="hour" height={220} />
      </div>
    </div>
  );
}
