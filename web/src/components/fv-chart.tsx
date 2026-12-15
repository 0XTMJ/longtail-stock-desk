"use client";

import { LineChart } from "@/ui/charts";
import { CHART_THEME } from "@/ui/lib/chart-format";

export function FvChart({ data }: { data: { x: string; fv: number | null; band: number | null; n: number }[] }) {
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <figure className="min-w-0">
        <figcaption className="display mb-2 text-[1.2rem] leading-snug text-foreground">Consensus fair value, USD</figcaption>
        <LineChart data={data} series={[{ key: "fv", label: "FV", color: CHART_THEME.accent, strokeWidth: 1.75 }]} xFormat="hour" height={220} />
      </figure>
      <figure className="min-w-0">
        <figcaption className="display mb-2 text-[1.2rem] leading-snug text-foreground">Band (bps) and number of sources</figcaption>
        <LineChart
          data={data}
          series={[
            { key: "band", label: "band, bps", color: CHART_THEME.ink, strokeWidth: 1 },
            { key: "n", label: "sources", color: CHART_THEME.accent, strokeWidth: 1.25, dashed: true },
          ]}
          xFormat="hour"
          height={220}
        />
      </figure>
    </div>
  );
}
