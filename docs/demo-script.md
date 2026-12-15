# Demo script (3:00)

Recording: 1440×900 browser, the site's default light theme, wallet extension installed with ~$20 USDC for the live fill.
Record on a weekday in US market hours (Mon 14 or Tue 15 Dec): JupiterZ RFQ quotes about six times as many names as at weekends. On Monday, record after 14:46 UTC, when the weekend scoreboard on `/consistency` fills in.
In the same session, retake the README screenshots with `node scripts/screenshots.mjs` and paste the headline line it prints under the desktop row, so the README, the screenshots and the video show the same numbers.
Numbers in [brackets] are read off the live site on the day. The value inside each bracket is what the site showed on Sun 13 Dec around 13:45 UTC (weekend session), as a guide to the size of the number: say the figure on screen, not the guide.

## 0:00–0:15 · The question
Overview page.
> "CoinGecko tracks over a thousand tokenized assets; 787 of them have a Solana token, and most barely trade.
> If you want to buy one, where do you actually get filled, is the price even well defined, and does anyone get paid to provide liquidity?"

Read the headline (the lead finding: "RFQ beats the AMM on [15] tokenized stocks at $25k, and is the only way to fill [38] more"), then scroll the four numbered sections, 01 to 04, one per question. Stop on the fill map in 01: "every row is a token, every cell an all-in cost against a fair value we build ourselves."
Optional (if time): the **Titan against Jupiter** table in 01: "paired quotes: Titan's router beats Jupiter's AMM router [71–87]% of the time, but from $100k JupiterZ RFQ wins by [27–321] bps."

## 0:15–1:00 · Where do you get filled (`/fill`)
1. `/fill` opens on **NVDAx**; pick $100k buy. "Jupiter's AMM route costs [44] bps against fair value; Ultra hands the same order to JupiterZ RFQ at [9.5] bps. Note the 10 bps Ultra fee is included: comparing raw outAmounts makes RFQ look worse than it is."
2. Point at the **RFQ against the AMM** line ("JupiterZ RFQ beats the AMM route from [$100k]"), then switch to **$250k**: the AMM route is [177] bps, RFQ still [9.5].
3. Search **CRDOon** (Credo, an Ondo long-tail token). "No pools, Jupiter's AMM router calls it untradable, but RFQ fills $25k within [z] bps of fair value, because Ondo mints to order." Check before recording: on Sun 13 Dec CRDOon had no route at all and only a 2-source fair value, so no cost in bps was shown. If it still shows none on the day, use another RFQ-only name from the overview's RFQ-only column.
4. Scroll to **Live executable quote**, connect wallet, keep the live size at **$10** (the page ladder size is offered too), **sign a small buy**. Show the success line, click through to `/receipts`: quoted vs executed vs FV.

## 1:00–1:40 · Is the price right (`/consistency`)
1. NVDA reference stack: "[5] independent sources: Hyperliquid builder dexes, Lighter, Aster, Pacifica, Ostium and CEX perps from CoinGecko's derivatives feed folded into one. Band [3.8] bps."
2. Open **LIT**: "every perp venue lists a crypto coin called LIT, so the sources agree with each other at about $2 while the stock is about $54. A median can't see that; we check every source against the stock's own price, so LIT gets no fair value instead of a wrong one." (Same story in one line: CL is crude oil on every venue, so Colgate has no fair value.)
3. Pick a long-tail name (e.g. **CRDO**): "two or three sources, a wider band: we refuse to quote a cost in bps against a low-confidence fair value."
4. Cross-issuer gaps on NVDA: "four issuers, all within [3] bps of fair value; a token with no real pool says 'no clean quote' rather than a fake gap."
5. Coverage table: "[98]% of tier-C names have no high-confidence fair value."
6. Weekend scoreboard: "which source's Sunday-night price called Monday's open: [every source beat Friday's close; the broad ones, e.g. CEX perps on 46 names], [88] bps; Friday's close missed the same names by [168] bps." (No clear single winner on 14 Dec: the top row, Hyperliquid io at [70] bps, covers only [14] names; say "one weekend" out loud.)
7. One line on units: "CoinGecko trade prices for these Token-2022 tokens are per raw unit; NVDAx reads +29 bps rich until you apply the onchain multiplier."

## 1:40–2:30 · Does LP pay (`/lp`, `/screen`)
1. `/lp` scoreboard, **by DEX**: "[145] pools with enough trades for a verdict: [47] reward their LPs, [43] don't, the rest can't be told from zero. Meteora pools do best, [16] of [31] rewarded and [1] not; on Raydium CLMM and Orca more pools lose than win." Switch to **by liquidity**: "smaller pools do better: $10k–$100k [26] rewarded, [13] not; $1M and over [2] rewarded, [7] not."
2. Open **NVDAx/USDC on Raydium CLMM**, the busiest pool: cumulative chart. "Fees [$1,029], adverse selection [−$2,361], net [−$1,332], with the 90% interval entirely below zero. LPs were ahead on [0] of [3] days. Weekends are the least bad: [−5.6] bps of volume against [−18.2] in regular hours."
3. **LP vs holding** panel, $10k: "the way LP planners show it, this position beat holding by [$4]. Marked against fair value an hour after each trade, the same position lost [$5]. Fees are visible; adverse selection is not."
4. `/screen` top: "[10] of the [52] pools advertising a fee APR above 20% lose money after markouts." Then the categories: "LP hedged: net positive after markouts and a perp to hedge on. Avoid: fee APR below the LVR implied by perp volatility. And [427] pools have liquidity without flow."
5. Optional (if time), over the **Vol check** column: "Volume can come from somewhere you'd never guess. On Saturday 12 Dec, with the stock market shut, about 15 pump.fun memecoins launched priced in Backpack's RBLX token, so buying one meant buying RBLX first. A $1.5k Meteora pool traded $112k in four hours, RBLX hit $152 against a fair value near $77, and its LPs took $1,567 in fees, about the whole pool. None of that was demand for Roblox shares." These are fixed 12 Dec figures, so say them as written. By Monday the burst has left the 24h window and the pool will no longer be flagged, so point at whichever pools the column flags on the day rather than searching for RBLX.

## 2:30–3:00 · Method
`/method`: "CoinGecko defines the universe, every pool and trade behind the LP numbers, and the CEX perps in the fair value. Pool fees and token multipliers are read onchain and Meteora fees are checked against Meteora's own figures; every number has a source and timestamp, receipts prove the quotes, and the whole thing runs from the README with docker compose."
