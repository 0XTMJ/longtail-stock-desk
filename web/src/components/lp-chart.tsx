"use client";

import { LineChart } from "@/ui/charts";
import { CHART_THEME } from "@/ui/lib/chart-format";

export function LpChart({ data }: { data: Record<string, number | string>[] }) {
  return (
    <LineChart
      data={data}
      series={[
        { key: "fees", label: "fees", color: CHART_THEME.positive },
        { key: "adverse selection", label: "adverse selection", color: CHART_THEME.negative },
        { key: "marked 1h (net)", label: "net, marked 1h", color: CHART_THEME.ink, strokeWidth: 2.25 },
      ]}
      xFormat="hour"
      yFormat="usd"
      height={280}
      referenceLines={[{ value: 0, color: CHART_THEME.ruleStrong }]}
    />
  );
}
