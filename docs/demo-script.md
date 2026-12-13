# Demo script (3:00)

Recording: 1440×900 browser, the site's default light theme, wallet extension installed with ~$20 USDC for the live fill.
Record on a weekday in US market hours (Mon 14 or Tue 15 Dec): JupiterZ RFQ quotes about six times as many names as at weekends.
In the same session, retake the README screenshots with `node scripts/screenshots.mjs` and paste the headline line it prints under the desktop row, so the README, the screenshots and the video show the same numbers.
Numbers in [brackets] are read off the live site on the day; do not script them in advance.

## 0:00–0:15 · The question
Overview page.
> "CoinGecko tracks over a thousand tokenized assets; 787 of them have a Solana token, and most barely trade.
> If you want to buy one, where do you actually get filled, is the price even well defined, and does anyone get paid to provide liquidity?"

Read the headline (the lead finding), then scroll the four numbered sections, 01 to 04, one per question. Stop on the fill map in 01: "every row is a token, every cell an all-in cost against a fair value we build ourselves."
Optional (if time): the **Titan against Jupiter** table in 01: "paired quotes: Titan's router beats Jupiter's AMM router [m]% of the time, but from $100k JupiterZ RFQ wins by [d] bps."

## 0:15–1:00 · Where do you get filled (`/fill`)
1. `/fill` opens on **NVDAx**; pick $100k buy. "Jupiter's AMM route costs [x] bps against fair value; Ultra hands the same order to JupiterZ RFQ at [y] bps. Note the 10 bps Ultra fee is included: comparing raw outAmounts makes RFQ look worse than it is."
2. Switch to **$250k** to show the RFQ-against-the-AMM crossover.
3. Search **CRDOon** (Credo, an Ondo long-tail token). "No pools, Jupiter's AMM router calls it untradable, but RFQ fills $25k within [z] bps of fair value, because Ondo mints to order."
4. Scroll to **Live executable quote**, connect wallet, **sign a small buy**. Show the success line, click through to `/receipts`: quoted vs executed vs FV.

## 1:00–1:40 · Is the price right (`/consistency`)
1. NVDA reference stack: "[n] independent sources: Hyperliquid builder dexes, Lighter, Aster, Pacifica, Ostium and CEX perps from CoinGecko's derivatives feed folded into one. Band [b] bps."
2. Open **LIT**: "every perp venue lists a crypto coin called LIT, so the sources agree with each other at about $2 while the stock is about $54. A median can't see that; we check every source against the stock's own price, so LIT gets no fair value instead of a wrong one." (Same story in one line: CL is crude oil on every venue, so Colgate has no fair value.)
3. Pick a long-tail name (e.g. **CRDO**): "two or three sources, a wider band: we refuse to quote a cost in bps against a low-confidence fair value."
4. Cross-issuer gaps on NVDA: "four issuers, all within [g] bps of fair value; a token with no real pool says 'no clean quote' rather than a fake gap."
5. Coverage table: "[p]% of tier-C names have no defined price at all."
6. Weekend scoreboard: "which source's Sunday-night price called Monday's open: [winner], [error] bps; Friday's close missed by [naive] bps."
7. One line on units: "CoinGecko trade prices for these Token-2022 tokens are per raw unit; NVDAx reads +29 bps rich until you apply the onchain multiplier."

## 1:40–2:30 · Does LP pay (`/lp`, `/screen`)
1. `/lp`, the NVDAx Raydium CLMM pool: cumulative chart. "Fees [f], adverse selection [a], net [n] with a 90% CI; weekends/overnight are [worse/better]."
2. A long-tail pool with liquidity but no flow from `/screen` ("liquidity without flow").
3. `/screen` top: "LP hedged: net positive after markouts and a perp to hedge on. Avoid: fee APR below the LVR implied by perp volatility."

## 2:30–3:00 · Method
`/method`: "CoinGecko defines the universe, every pool and trade behind the LP numbers, and the CEX perps in the fair value. Pool fees and token multipliers are read onchain, every number has a source and timestamp, receipts prove the quotes, and the whole thing runs from the README with docker compose."
