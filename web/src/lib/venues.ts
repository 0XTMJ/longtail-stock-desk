/**
 * One fixed, muted colour per fill venue, used on every table, chart and page (plans/design-direction.md).
 * The ink-blue accent is reserved for links and the "best route" highlight; green/red only mean better/worse than FV.
 * Every colour is at least 3:1 against the paper background.
 */
export type VenueKey = "metis" | "jupiterz" | "titan" | "dart" | "manifest" | "router" | "other";

export const VENUES: Record<VenueKey, { label: string; color: string }> = {
  metis: { label: "Jupiter Metis (AMM)", color: "#3D6B8C" },
  jupiterz: { label: "JupiterZ RFQ", color: "#7B5AA6" },
  titan: { label: "Titan", color: "#A0762A" },
  dart: { label: "Titan DART", color: "#7A5230" },
  manifest: { label: "Manifest book", color: "#8E4A6B" },
  router: { label: "OKX / DFlow / other routers", color: "#5F8A8B" },
  other: { label: "Other", color: "#8F8B83" },
};

/** Venue key from a quote's venue + provider, or from a `route` string ("jupiter_ultra:jupiterz", "titan:Titan-DART", …). */
export function venueKey(venueOrRoute: string | null | undefined, provider?: string | null): VenueKey {
  if (!venueOrRoute) return "other";
  let v = venueOrRoute;
  let p = provider ?? null;
  if (p == null && v.includes(":")) [v, p] = [v.slice(0, v.indexOf(":")), v.slice(v.indexOf(":") + 1)];
  const pl = (p ?? "").split(":").pop()!.toLowerCase();
  if (v === "jupiter_metis") return "metis";
  if (v === "titan_dart" || pl === "titan-dart") return "dart";
  if (v === "titan") return "titan";
  if (v === "manifest") return "manifest";
  if (v === "jupiter_ultra") {
    if (pl === "jupiterz") return "jupiterz";
    if (pl === "metis" || pl === "iris") return "metis";
    return pl ? "router" : "other";
  }
  return "other";
}

export const venueColor = (venueOrRoute: string | null | undefined, provider?: string | null) => VENUES[venueKey(venueOrRoute, provider)].color;
