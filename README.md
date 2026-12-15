# Long-Tail Stock Desk

**Where do you get filled on tokenized stocks on Solana, is the price even well defined, and does providing liquidity pay?**
Across every tokenized stock and ETF in CoinGecko's RWA universe that has a Solana token (800 underlyings, 1,117 mints, 13 issuers), from NVDA down to the long tail.

Built for the CoinGecko API × Superteam **Long Tail** hackathon, Trading & Financial Markets track (1–15 Dec 2026).

- **Live app:** https://desk.basispoint.xyz
- **Demo video (2:47):** _link added at submission_ · narration and how to sign a $10 test fill in [`docs/demo-script.md`](docs/demo-script.md)

| Overview | Fill desk (NVDAx) | Price consistency (NVDA) |
| --- | --- | --- |
| ![Overview](docs/screenshots/overview.png) | ![Fill desk](docs/screenshots/fill-nvdax.png) | ![Consistency](docs/screenshots/consistency-nvda.png) |

Headline at capture (15 Dec 2026, 13:22 UTC, a Tuesday): **RFQ beats the AMM on 38 tokenized stocks at $25k and is the only way to fill 64 more.** 734 of the 1,117 quoted tokens have an executable route for a $25k order; 564,382 quotes priced against fair value and 1,370,099 pool trades collected since 10 Dec. These move with every refresh, and RFQ covers far more tokens on weekdays.

On a phone (390 px):

| Overview | Fill desk (NVDAx) | Reference stack (NVDA) | Menu |
| --- | --- | --- | --- |
| <img src="docs/screenshots/overview-mobile.png" alt="Overview on a phone" width="195"> | <img src="docs/screenshots/fill-nvdax-mobile.png" alt="Fill desk on a phone" width="195"> | <img src="docs/screenshots/consistency-nvda-mobile.png" alt="Reference stack on a phone" width="195"> | <img src="docs/screenshots/menu-mobile.png" alt="Menu open on a phone" width="195"> |

## What it answers

| Question | Page | How |
| --- | --- | --- |
| **Where do you get filled?** | `/fill` | Every route (Jupiter Metis AMM routing, Jupiter Ultra incl. JupiterZ RFQ, Titan DART / Gateway, the Manifest order book) quoted on a $1k–$250k ladder, both sides, priced **all-in against a multi-source fair value**. Fillable size within 25/50/100 bps, where RFQ overtakes the AMM, cost by session, cheaper sibling tokens from other issuers, and a **live quote you sign in your own wallet**. |
| **Are the prices consistent?** | `/consistency` | A consensus fair value per underlying per minute from perp DEXs (Hyperliquid HIP-3 builder dexes, Lighter, Aster, Pacifica, Ostium) and CEX perps (CoinGecko derivatives linked by `rwa_id`), with collision rejection (against the stock's own price; commodity tickers excluded) and MAD rejection. Per-source deviations, band by session, universe coverage (how many names have a defined price at all), cross-issuer gaps, and a **weekend price-discovery scoreboard** (which source's weekend price best predicted the Monday 14 Dec open). |
| **Do LPs get rewarded?** | `/lp` | Every swap in every tokenized-stock pool (CoinGecko onchain trades) marked against FV at the trade, +1 m, +5 m and +1 h. Fees vs adverse selection, by session and trade size, 90% bootstrap CI, verdict (none under 30 trades). Pool fees read **onchain**. A **scoreboard** of how often LPs come out ahead, and by how much, by DEX, pool size and pool age. Per pool: **LP vs holding** in dollars for a $1k–$100k deposit, and results **by day**. |
| **Where does LP make sense?** | `/screen` | Every pool with ≥ $1k liquidity: net LP return after markouts, fee APR vs perp-implied LVR, FV quality, hedge venue, capacity at a 10% hurdle, RFQ competition, one-line reason, sorted into *LP hedged / LP unhedged / avoid / liquidity without flow*. |
| **Do the quotes hold?** | `/receipts` | Real swaps signed from the fill desk (live quote at $10, $100 or the page size): quoted vs executed vs FV. Only transactions Jupiter submitted are recorded. |

Every formula and source is on `/method`.

## How the CoinGecko API is used

CoinGecko is the backbone: it defines the universe, supplies the pool and trade data behind every LP number, and supplies the CEX perps that make the fair value independent of any one venue. Attribution ("data provided by CoinGecko") is shown on every view that uses it.

| Endpoint | Used for | Cadence |
| --- | --- | --- |
| `GET /rwas/markets` (paged) | The universe: every tokenized RWA ranked by tokenized 24h volume into tiers A (top 12), B (next 40), C (every other name with a Solana token) | daily |
| `GET /rwas/{id}?tokens=true&tokenized_market_data=true&perps_market_data=true` | Solana mint, issuer and type of every token; perp volume / OI | every 3 days (resumable) |
| `GET /derivatives` (paged) | CEX perp tickers with `rwa_id` (Binance, Bybit, OKX, Gate, MEXC, XT, …): folded into one volume-weighted fair-value source, timed by `last_traded_at`; also the hedge-venue map | top 10 pages every 10 min, all pages 6-hourly |
| `GET /onchain/networks/solana/tokens/{mint}/pools` | Every Solana pool of every token: DEX, liquidity, volume, swaps | A hourly, B 4-hourly, C every 3 days |
| `GET /onchain/networks/solana/pools/multi/{addrs}?include_composition=true` | Pool fee and base/quote liquidity where available | with pools |
| `GET /onchain/networks/solana/pools/{pool}/trades` | Every swap, polled adaptively (busy pools every few minutes so none of the latest-300 window is missed; a pool whose snapshot shows it turning busy is polled at once; venues with no LPs are skipped), deduplicated: the input to LP markouts | 3 pools a minute, busiest first |

Client: [`common/coingecko.py`](common/coingecko.py) (Pro key → `pro-api`; without a key the onchain calls fall back to CoinGecko's public GeckoTerminal API, so the app still runs keyless).

## How Solana is used

- **Wallet signing.** Wallet Standard connect (Phantom, Backpack, Solflare, …). `/fill` requests a Jupiter Ultra order for the connected wallet, prices it against the fair value, asks the wallet to **sign** the transaction, submits the signed bytes and stores a receipt (quoted vs executed amounts vs FV). Keys never leave the wallet.
- **Onchain reads.** Token-2022 **scaled-UI-amount multipliers** for every mint (`getMultipleAccounts`, jsonParsed), using the new multiplier once its effective timestamp passes; pool **fee configs decoded from account data** for Orca Whirlpool, Raydium CLMM (via `AmmConfig`) and Meteora DLMM.
- **Solana venues as data.** Jupiter (Metis, Ultra / JupiterZ RFQ), Titan (DART, Gateway), Manifest order books for every universe market, Meteora's DLMM data API (24h fees and volume per pool, to calibrate the fee model), Pacifica (Solana perp DEX) as a fair-value source and hedge venue.

## Findings so far (snapshot 13 Dec 2026; live numbers on the site)

- **Ondo's long tail is RFQ-only and fills tight.** Jupiter's AMM router reports Ondo long-tail tokens (e.g. CRDOon, TSMon) as "not tradable", yet JupiterZ RFQ fills them at $25k–$250k with near-zero price impact (MUON: a median 17–21 bps all-in at $25k in US hours, including Ultra's 10 bps fee).
- **Units are a trap.** CoinGecko onchain trade amounts and prices for Token-2022 scaled-UI tokens are per raw (pre-scaled) unit: NVDAx (multiplier 1.0028) trades read +29 bps above fair value before correction and +1 bps after; MCDx (1.026) +279 bps. Jupiter Ultra's `outAmount` is net of its 10 bps fee while Metis quotes carry none: comparing them raw makes RFQ look worse than it is.
- **Jupiter's stock price is one lagging feed.** The `stockData.price` on xStocks, Ondo and Backpack tokens is identical across issuers and trailed the perp consensus by ~80 bps during a fast NVDA move, so it is shown for comparison but never votes.
- **Titan's aggregator out-routes Jupiter's AMM router; JupiterZ RFQ wins the big tickets.** Paired quotes over 3 days (same token, side and size within 3 minutes, tier A, ~10,000 requests): Titan Gateway is cheaper than Jupiter Metis in 71–87% of pairs at every size (median 4–22 bps cheaper), and slightly ahead of Jupiter Ultra at $1k–$25k (cheaper in 56–69% of pairs, by a median 4–8 bps). From $100k Ultra wins most pairs (Titan cheaper in only 36–47%), by a median 27–321 bps, because JupiterZ market makers fill size that no AMM route can (Titan's RFQ providers were not enabled on our key). Live table on the overview.
- **RFQ goes quiet at weekends.** JupiterZ returned a $25k quote for 939 tokens on Friday 11 Dec and for 174 and 141 on Saturday and Sunday. The overview's headline ("RFQ beats the AMM on N names") moves with the calendar, so read it on a weekday. Where there is no RFQ, thin pools are the only route, and they cost more at weekends: Backpack's AMD token gets no RFQ quote at any hour, and a $25k buy costs a median 190 bps in US hours against 249 bps (Ultra) to 378 bps (AMM route) at weekends. On Sunday 13 Dec one wallet bought $50k of it through Jupiter at +11.7% against fair value and sold it back four minutes later at −10.7%, losing about $10k (confirmed from on-chain balances); that round trip is most of the +$6.8k the token's Raydium CLMM pool shows for its LPs.
- **The weekend venues called Monday's open; Friday's close did not.** Priced at Sunday 13 Dec, 20:00 ET and scored against the Monday 14 Dec open (consensus fair value averaged over 09:31–09:46 ET), every source beat Friday's close on the names it quotes. The broad perp DEXs missed by a median 91 bps (Lighter, 57 names), 101 bps (Aster, 61) and 109 bps (Hyperliquid xyz, 64), where Friday's close missed the same names by 175–187 bps, and called the direction in 84–88% of names; CEX perps missed by 88 bps against 168 (46 names, 89%). Issuer tokens on Solana were mixed: Backpack 83 bps against 147 (23 names), xStocks 106 against 154 (34), Ondo 159 against 168 (38, closer than Friday's close in only 61% of names). The smallest error, Hyperliquid io at 70 bps, is on 14 names. This is one weekend and 9–65 names per source, so read the ranking as a first reading, not a result. Live table on `/consistency`.
- **Tickers collide, and a median can't see it.** On perp venues F, C, ON, LIT, NEAR, SUI, STX and BB are crypto coins, CL and BZ are WTI and Brent crude, and Hong Kong listings quote in HKD. When every venue lists the same wrong asset, the sources agree with each other: LIT, NEAR and SUI had *high-confidence* fair values at the coin's price. The fair value now rejects any source more than 3× from the stock's own price and never takes a commodity ticker: 18 underlyings caught, plus Colgate (CL), Kanzhun (BZ) and Planet Labs (PL), which now have no fair value rather than a wrong one.
- **One bad route breaks a naive best price.** Titan Gateway returns routes priced at 17× to 1,240× fair value for six of its eight Ondo tokens (e.g. a $1k NVDAon buy for 0.46 tokens). Taking the latest quote from any provider produced a 77,425 bps "gap" for NVDAon; every comparison now uses the best price per side across providers, and a price outside 0.5–2× fair value is never shown as a gap.
- **Which DEX pays its LPs depends on the venue, and the median pool is roughly break-even.** Of tokenized-stock pools with 30+ marked trades (13 Dec, 15:45 UTC), Meteora pools were rewarded in 16 of 31 and lost in 1 (median +3.6 bps of volume), while Raydium CLMM pools were rewarded in 17 of 57 and lost in 21 (median −0.4 bps) and Orca in 10 of 33 against 15. Across all 145 pools with a verdict, 47 were rewarded and 43 lost; the median pool netted +0.1 bps of its volume, with p10 −15.6 and p90 +20.9 bps. Smaller pools did better: pools with $10k–$100k of liquidity were rewarded in 26 of 62 and lost in 13 (median +3.7 bps), pools with $1M or more in 2 of 10 against 7 (median −9.5 bps). Bonding curves (pump.fun, LaunchLab, Meteora DBC, StonkFun, LetsBonk), order books (Manifest) and proprietary market makers (ZeroFi, HadronFi, HumidiFi) are excluded: they have no LPs. Live scoreboard on `/lp`.
- **A high fee APR is not a reason to LP.** Pools that advertise large fee APRs still lose once each trade is marked against fair value an hour later: AMZNx/USDC on Orca showed a 63% fee APR and −30% net; OPENAI/USDC (PreStocks) on Meteora 289% and −191%. Of the 52 pools with a verdict advertising more than 20%, 9 lose after markouts (13 Dec, 10:40 UTC). Fees are visible, adverse selection is not. Live count on `/screen`.
- **Our fee model matches Meteora's own numbers.** Onchain we read a DLMM pool's base fee, not its variable fee; Meteora's data API reports what LPs earned. On 13 Dec the onchain base LP fee was within 5% of Meteora's reported LP fees ÷ volume on 25 of 33 tokenized-stock pools with at least $5k of 24h volume. The variable fee added more than 5% on 8, most on pools with a tiny base fee (a 0.01% OPENAI/SOL pool earns 3.7× its base fee) and on RBLX/USDC (+45%) and NBIS/USDC (+29%); pools where it adds more than 2% now use Meteora's 24h rate. Net LP results were never affected: markouts use executed prices. Live table on `/method`.
- **A memecoin frenzy priced in a stock token, and the trades we missed.** On Saturday 12 Dec, with the stock market shut, about 15 pump.fun memecoins launched paired against Backpack's RBLX token (ROBUX, OOF, NOOB and others), so buying one meant buying RBLX first. Routers pulled RBLX from every pool: $289k through Orca RBLX/USDC and $285k through Raydium CLMM RBLX/SOL in 24h, and $112k in four hours through a $1.5k Meteora pool, where the token traded up to $152 against a fair value near $77 and LPs took $1,567 in fees, about the pool's whole value. 1,287 wallets traded: real flow, not wash trading. CoinGecko's trades endpoint returns only the latest 300 trades, and we had been polling the quiet Meteora pool every 6 hours, so we hold just the last 300 ($15k against the $119k reported, which Meteora's own data confirms). The screen's volume check flags pools where the reported volume is more than 2× the trades we hold (22 on 13 Dec); trade polling now steps up as soon as a pool snapshot shows a pool turning busy. Not every flagged pool is a burst: on steady pools such as TSLAx/USDC on Raydium CLMM, the feed's latest 300 trades span 11.5 hours and add up to the same as CoinGecko's own candles, yet Raydium reports about twice that for the day, so the feed itself misses trades there. Markouts for flagged pools cover only part of their flow.
- **CoinGecko derivatives are 5-minute snapshots** that arrive 1–6 minutes late (`last_traded_at`): we time them by trade time and revise past fair-value minutes when they land, rather than carrying stale prints forward.

## Run it

Requirements: Docker. Optional keys go in `.env` (see [`.env.example`](.env.example)); everything runs keyless with lower limits.

```bash
cp .env.example .env              # set POSTGRES_PASSWORD; add COINGECKO_PRO_API_KEY if you have one
docker compose up -d --build      # postgres + collector + web
open http://127.0.0.1:3071        # the web app (bound to loopback; put a reverse proxy in front to publish it)
docker compose logs -f collector  # watch tasks run: universe, refs, fv, quotes, pools, trades, markouts, ...
```

The first CoinGecko universe sweep takes ~2 minutes with a key (much longer keyless); reference prices and fair values start within a minute; markouts appear once trades are an hour old.

Without Docker: Python 3.12 (`pip install -r requirements-dev.txt`), `DATABASE_URL=… python -m collector.main`; Node 22 + pnpm, `cd web && pnpm install && DATABASE_URL=… pnpm dev`. `python -m collector.main --dry-run` hits each source once without a database.

Tests (fair-value consensus, sessions, CEX folding, LP markout signs, verdicts, units):

```bash
python -m pytest -q tests
```

README screenshots (headless Chrome, Node 22, no dependencies): writes the seven images into `docs/screenshots/` and prints the matching headline line for this README. It retakes the overview pair if the live headline ticks between the desktop and phone captures.

```bash
node scripts/screenshots.mjs                                   # live site
node scripts/screenshots.mjs http://127.0.0.1:3071 /tmp/shots  # a local stack, elsewhere
```

## Architecture

```
collector/ (Python asyncio, one process, append-only Postgres)
  main.py            task schedule: universe, mints, meta, refs (+fv), cg_derivs, pools, trades, manifest,
                     quotes (A/B/C), dart, titan, quote_costs, pool_fees, markouts, lp_stats
  sources/refs.py    Hyperliquid HIP-3, Lighter, Aster, Pacifica, Ostium (Pyth optional: 401 for equities without a key)
  sources/quotes.py  Jupiter Metis + Ultra, Titan DART + Gateway
  sources/onchain.py CoinGecko pools/trades parsing, Token-2022 mint state, Orca/Raydium CLMM/Meteora DLMM fee decoders
  sources/manifest.py Manifest books (public stats API) + book walk
  fv.py              consensus fair value (pure, unit-tested)
  lp.py              trade legs, LP P&L, bootstrap CI, verdicts (pure, unit-tested)
  derive.py          fv, quote_costs, pool_fees, trade_markouts, lp_stats, lp_screen
web/ (Next.js 15, server components reading Postgres; wallet-standard client)
  /  /fill  /consistency  /lp  /screen  /receipts  /method   api/tokens  api/ultra/order  api/ultra/execute
migrations/          SQL schema, applied on collector start
scripts/             deploy.sh (rsync + compose on the server), screenshots.mjs (README images)
```

## What's new since 1 Dec

Everything in this repository was written during the hackathon (first commit 11 Dec). Adapted from our own MIT-licensed public code:

- `web/src/ui`, `web/src/theme`, `web/src/wallet/standard.ts`: the BasisPoint UI kit, theme tokens and Wallet Standard helpers from **BasisPoint Portfolio** (MIT).
- `common/` (CoinGecko client, rate-limited HTTP, Jupiter metadata, Postgres helpers, task runner) is shared with our Analytics-track entry, *Tokenized Stocks Atlas*. The two projects answer different questions and share no UI.

Public formulas re-implemented: loss-versus-rebalancing for constant-product pools (σ²/8, Milionis, Moallemi, Roughgarden & Zhang 2022), median absolute deviation outlier rejection, percentile bootstrap.

## Limits

- Pool-level LP results aggregate all LPs; an individual CLMM position depends on its range. Net markouts use executed prices, so they include every fee paid; the separate fee figure for Meteora DLMM uses the onchain base fee unless Meteora's own 24h data shows the variable fee adds more than 2%, in which case Meteora's 24h rate is used (an average, not per trade).
- CoinGecko's trades endpoint returns only the latest 300 trades, so a burst that prints more than that between two polls is partly lost (see findings, RBLX); polling reacts to a burst only once a pool snapshot shows it. On some steady pools the feed itself holds fewer trades than the venue reports. Markouts for those pools are computed on a subset of the flow; `/screen` flags them.
- Trade history starts when collection started (11 Dec 16:00 UTC; CoinGecko's trades endpoint returns the latest 300 trades within 24 h).
- US market holidays are not modelled in the session split.
- Stocks whose ticker is a commodity on every perp venue (Colgate CL, Kanzhun BZ, Planet Labs PL) have no fair value, so no cost in bps.
- Units: Jupiter's token price is only used to confirm the token-to-share ratio. xStocks, Ondo and Backpack tokens are 1:1 by design (after the onchain multiplier); other issuers' tokens get a cost only when Jupiter's price confirms their units.
- Titan's OndoRFQ / SunriseRFQ providers need Titan to enable them per key; ours has the Titan aggregator and DART only, so the Titan-vs-Jupiter comparison is AMM routing vs AMM + RFQ. Titan Gateway quotes started 11 Dec 23:41 UTC and cover tier A only.

## Data attribution

Market data provided by [CoinGecko](https://www.coingecko.com/en/api). Quotes from Jupiter and Titan; reference prices from Hyperliquid, Lighter, Aster, Pacifica and Ostium; order books from Manifest; DLMM pool stats from Meteora. Research tool, not investment advice.
