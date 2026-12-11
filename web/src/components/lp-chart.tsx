"use client";

import { LineChart } from "@/ui/charts";

export function LpChart({ data }: { data: Record<string, number | string>[] }) {
  return (
    <LineChart
      data={data}
      series={[
        { key: "fees", label: "fees", color: "hsl(var(--chart-positive))" },
        { key: "adverse selection", label: "adverse selection", color: "hsl(var(--chart-negative))" },
        { key: "marked 1h (net)", label: "net (marked 1h)", strokeWidth: 2.5 },
      ]}
      xFormat="hour"
      yFormat="usd"
      height={260}
      referenceLines={[{ value: 0 }]}
    />
  );
}
