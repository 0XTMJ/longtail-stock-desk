# Demo script (2:47)

The submission video is a screen recording of https://desk.basispoint.xyz, made on Tue 15 Dec 2026 (a weekday, US pre-market and open), with an on-device synthetic voice-over. Each scroll and purple highlight fires as the voice starts the line it shows. The address desk.basispoint.xyz sits as a watermark at the bottom of every page.

Below: what is said, and what is on screen. Figures are those on the site at recording time; the site is live, so they move. Quotes refresh every 10 minutes, so the fill lines are worded to hold ("well under half", "close to two hundred") rather than quote a single number.

## 0:00–0:23 · The question (overview, `/`)

> Long-Tail Stock Desk. Eight hundred tokenized stocks and ETFs have a token on Solana, and most of them barely trade.
> So where do you actually get filled? Is the price even well defined? And does anyone get paid to provide liquidity?
> Today, a Tuesday: RFQ beats the AMM on thirty-eight names at $25k, and it is the only way to fill sixty-five more.

On screen: the "Tokenized names on Solana: 800" stat (1,117 mints, 13 issuers), then the headline.

## 0:23–1:21 · Where do you get filled (`/fill`)

> Here is Nvidia's xStocks token, for a $100k buy.
> Its fair value comes from five independent sources, agreeing within a few basis points.
> Jupiter's AMM route costs about thirty-five basis points. Jupiter Ultra hands the same order to JupiterZ RFQ, for well under half that, fee included.

On screen: NVDAx at $100k: the consensus fair value tile, then "Every route for a $100,000 buy, ranked" (JupiterZ RFQ ~15 bps all-in, Jupiter Metis AMM ~37, Titan ~48; the Manifest book has only a few hundred dollars within 2× fair value).

> At a quarter of a million, the AMM route costs close to two hundred basis points. RFQ barely moves.

On screen: the same table at $250k (AMM ~194 bps, Titan ~201, RFQ ~13).

> The long tail is different. Credo's Ondo token has no pools at all, so Jupiter's AMM router can't touch it. Only JupiterZ RFQ fills it.
> But only two sources back that fair value, so the desk shows no cost in basis points. A wrong number is worse than none.

On screen: CRDOon (tier C): "No AMM route at any size: only JupiterZ RFQ fills this token", then its low-confidence fair value ("Fewer than 3 independent sources agree: costs are not shown in bps").

> You can trade from here too. Connect a Solana wallet, pick the ten-dollar test size, and sign the live quote in your own wallet. Your keys never leave it.
> The signed swap goes to Jupiter, and a receipt records the quoted price, the filled price and fair value.

On screen: the "Live executable quote" panel with its $10 / $100 / page-size buttons and a live Jupiter Ultra quote, then the Connect wallet button and the Receipts page in the header. See "Trading from the desk" below.

## 1:21–1:56 · Is the price right (`/consistency`)

> Is the price right? For Nvidia, perps on Hyperliquid, Lighter, Aster and Pacifica agree to within a few basis points.

On screen: NVDA's reference stack: five kept sources, high confidence.

> But tickers collide. On every perp venue, LIT is a crypto coin at two dollars; the stock is near fifty-four. A median can't see that, so we check each source against the stock's own price, and LIT gets no fair value, rather than a wrong one.

On screen: LIT's reference stack: Aster, Lighter and Pacifica at ~$2.00, each marked "collision"; no fair value.

> Which source called Monday's open? Priced on Sunday night, the perp venues missed by ninety to a hundred and ten basis points. Friday's close missed by about one seventy-five. One weekend: a first reading.

On screen: the weekend scoreboard, "Price at Sun 20:00 ET" table (Lighter 91 bps, Aster 101, Hyperliquid xyz 109, CEX perps 88, against Friday's close at 168–187).

## 1:56–2:27 · Does LP pay (`/lp`, `/screen`)

> Does providing liquidity pay? Every swap in every pool is marked against fair value an hour later.
> Of two hundred and twenty-five pools with enough trades, fifty-five reward their LPs, and eighty-one don't. Meteora does best.

On screen: the `/lp` header, then the scoreboard by DEX (225 pools with a verdict, 55 rewarded / 81 not, median −2.2 bps of volume; Meteora 10 rewarded / 5 not).

> Nvidia's busiest pool, on Raydium, earned about twenty-six hundred dollars in fees, and lost about six thousand to adverse selection.

On screen: NVDAx/USDC on Raydium CLMM: not rewarded, fees $2,589, adverse selection −$6,113, net −$3,525, LPs ahead on 0 of 5 days.

> So a high fee APR is no reason to LP: fifty-one of a hundred and thirty-nine pools advertising over twenty percent lose money once trades are marked.

On screen: the `/screen` lead paragraph.

## 2:27–2:47 · Method and close (`/method`)

> CoinGecko defines the universe, supplies every pool and trade, and the exchange perps in the fair value. Fees and token multipliers are read onchain, from Solana.
> Every number has a source and a timestamp. Long-Tail Stock Desk, at desk.basispoint.xyz.

On screen: "Powered by CoinGecko" with its endpoint table, then a closing slide: the BasisPoint logo, "Long-Tail Stock Desk" and desk.basispoint.xyz.

## Trading from the desk ($10 test fill)

Any token page on `/fill` has a **Live executable quote** panel:

1. Click **Connect wallet** (top right) and approve in a Wallet Standard wallet (Phantom, Backpack, Solflare, …) holding a little USDC (and SOL for fees). To sell, hold the token.
2. Pick the size on the panel: **$10** (the default), **$100**, or the page's ladder size. Buy or sell follows the page's buy/sell switch.
3. Click **Refresh live quote**. The desk asks Jupiter Ultra for an order for your wallet and shows the router (Metis AMM, JupiterZ RFQ, …), the route and the all-in cost against fair value, including Ultra's fee.
4. Click **Sign … in your wallet**. Your wallet shows the transaction; approve it. The desk only ever asks the wallet to sign, never to sign and send, and never sees your keys.
5. The desk sends the signed transaction to Jupiter's execute endpoint and saves a receipt: quoted price, filled price, fair value, quoted cost, realised cost and slippage in bps, and the transaction on Solscan. It shows on **`/receipts`**.

Only transactions Jupiter actually submitted are recorded, so `/receipts` lists real swaps only.

## Rebuilding the video

From the folder above this repo, `video/desk/` (not part of this repo): `python3 video/desk/build.py` speaks each line with macOS `say` and writes the cue list; `node video/desk/record.mjs video/desk/cues.json` records the frames from the live site; `video/encode.swift` makes the MP4. Check `video/desk/figures.json` against the lines above after each take.
