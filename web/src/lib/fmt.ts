export const usd = (v: number | null | undefined, d = 0) =>
  v == null || !isFinite(v) ? "–" : v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: d, minimumFractionDigits: d });

export const compactUsd = (v: number | null | undefined) => {
  if (v == null || !isFinite(v)) return "–";
  const a = Math.abs(v);
  if (a >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `$${(v / 1e3).toFixed(0)}k`;
  return `$${v.toFixed(0)}`;
};

export const px = (v: number | null | undefined) => {
  if (v == null || !isFinite(v)) return "–";
  const d = v >= 1000 ? 2 : v >= 10 ? 3 : 4;
  return v.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
};

/** Basis points. "unknown, never 0": null renders as a dash, not as zero. */
export const bps = (v: number | null | undefined, d = 1) => (v == null || !isFinite(v) ? "–" : `${v >= 0 ? "" : "−"}${Math.abs(v).toFixed(d)}`);

export const pct = (v: number | null | undefined, d = 1) => (v == null || !isFinite(v) ? "–" : `${(v * 100).toFixed(d)}%`);

export const ago = (ts: string | Date | null | undefined) => {
  if (!ts) return "–";
  const s = (Date.now() - new Date(ts).getTime()) / 1000;
  if (s < 90) return `${Math.max(0, Math.round(s))}s ago`;
  if (s < 5400) return `${Math.round(s / 60)}m ago`;
  if (s < 172800) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
};

export const utc = (ts: string | Date | null | undefined) =>
  ts ? new Date(ts).toISOString().replace("T", " ").slice(0, 16) + " UTC" : "–";

export const shortAddr = (a: string | null | undefined, n = 4) => (a ? `${a.slice(0, n)}…${a.slice(-n)}` : "–");

export const SIZES = [1000, 25000, 100000, 250000] as const;

export const venueLabel = (venue: string, provider?: string | null) => {
  if (venue === "jupiter_metis") return "Jupiter Metis (AMM route)";
  if (venue === "jupiter_ultra") return provider === "jupiterz" ? "Jupiter Ultra → JupiterZ RFQ" : `Jupiter Ultra → ${provider ?? "?"}`;
  if (venue === "titan_dart") return "Titan DART";
  if (venue === "titan") return provider === "Titan" ? "Titan Gateway" : provider === "Titan-DART" ? "Titan Gateway → DART" : `Titan → ${provider ?? "?"}`;
  if (venue === "manifest") return "Manifest order book";
  return venue;
};

/** Label for a `route` key ("jupiter_metis", "jupiter_ultra", "titan:Titan", …). */
export const routeLabel = (r: string) => {
  const [v, ...rest] = r.split(":");
  const p = rest.length ? rest[rest.length - 1]! : null;
  return venueLabel(v!, p).replace("Jupiter Ultra → ?", "Jupiter Ultra (best route)");
};

/** Display name for a CoinGecko onchain DEX id; unknown ids are shown as they come. */
const DEX_LABELS: Record<string, string> = {
  "raydium-clmm": "Raydium CLMM", raydium: "Raydium AMM", orca: "Orca", meteora: "Meteora", "meteora-dlmm-pro": "Meteora DLMM Pro",
  pumpswap: "PumpSwap", byreal: "Byreal", hadron: "Hadron", "pancakeswap-v3-solana": "PancakeSwap v3",
};
export const dexLabel = (id: string | null | undefined) => (id ? DEX_LABELS[id] ?? id : "unknown");
