// Charts live behind a separate entry so recharts is only bundled on pages
// that actually draw a chart; never re-export these from ./index.
export {
  LineChart,
  type LinePoint,
  type ChartSeries,
  type ReferenceLineSpec,
  type YFormat,
  type XFormat,
} from "./components/line-chart";
export { PieChart, type PieDatum } from "./components/pie-chart";
export {
  BarChart,
  type BarDatum,
  GroupedBarChart,
  type GroupedBarSeries,
  type GroupedBarDatum,
} from "./components/bar-chart";
export { AreaChart } from "./components/area-chart";
export { StackedAreaChart } from "./components/stacked-area-chart";
export { ChartWatermark } from "./components/chart-watermark";
export {
  CHART_PALETTE,
  CHART_AXIS_OPACITY,
  CHART_GRID_OPACITY,
  CHART_TICK_STYLE,
  CHART_AXIS_LABEL_STYLE,
  seriesColor,
} from "./lib/chart-format";
