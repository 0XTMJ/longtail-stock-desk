# Demo script (3 minutes)

The video is a screen recording of https://desk.basispoint.xyz at 1440×900, timed to the voice-over. The recording (`video/desk/`, outside this repo) follows this script section by section: each page change falls in the pause before its section, and each highlight fires as the voice reaches the phrase it shows. The timing is taken from your pauses and word count, so small changes of wording are fine; keep the sections in order with a pause between them, and say the bracketed figures as they are on screen.

The script is about what we built: the question each page answers. It uses only one figure, on the Overview, and that figure is live, so check it on screen before you say it.

The tour follows the site's menu from left to right. Within each page, the points are in the order they appear as the page scrolls.

The spoken text is about 380 words: about 2:33 at a steady 150 words a minute, with a second for each page change. The timings below assume that pace. Leave a clear pause (about a second) between sections.

## 0:00–0:25 · Introduction

**Screen:** Overview, top of the page.

> Hi, I'm [name] from BasisPoint. This is the Long-Tail Stock Desk, built for the CoinGecko API and Superteam Long Tail hackathon on Solana. Around eight hundred tokenized stocks have a token on Solana, and most of them barely trade. So: where do you actually get filled, is the price even right, and does anyone get paid to provide liquidity?

## 0:25–0:43 · What we built

**Screen:** stay on the Overview and scroll down: who wins Jupiter Ultra's routing, then the fill map.

> The desk answers that for every token, from Nvidia down to the long tail. It quotes every route, from AMM pools to RFQ and order books, and prices each one against a fair value we build ourselves, from perp exchanges and CoinGecko's derivatives data.

## 0:43–0:57 · Overview

**Screen:** back to the top: the headline.

> The Overview puts the answers on one page. The headline is live: today, RFQ beats the AMM on [38] names at twenty-five thousand dollars, and it's the only way to fill [65] more.

## 0:57–1:19 · Fill

**Screen:** `/fill` on NVDAx at $100k: the ranked routes, where RFQ overtakes the AMM, then the long-tail token CRDOon (Credo, Ondo) and its low-confidence fair value.

> Fill answers where you get filled, for any token. For each size and side, it ranks every route by its all-in cost against fair value, and shows where RFQ overtakes the AMM. When fewer than three sources agree on a fair value, it shows no cost rather than a wrong one.

## 1:19–1:37 · Trade and Receipts

**Screen:** the **Live executable quote** panel: the $10 / $100 / page-size buttons and a live Jupiter quote, then Connect wallet and Receipts in the header.

> You can trade from here too. Connect a Solana wallet, pick the ten-dollar test size, and sign the live quote in your own wallet. The desk sends it to Jupiter and keeps a receipt: the quoted price, the filled price and fair value.

## 1:37–2:00 · Consistency

**Screen:** `/consistency`: NVDA's reference stack, then LIT (every source marked "collision"), then the weekend scoreboard.

> Consistency answers whether the price is right. Each stock's reference stack shows every source, from perp exchanges to CoinGecko's exchange perps, and which were kept. Tickers collide: on every perp venue, LIT is a crypto coin, so it gets no fair value. And a weekend scoreboard shows whose Sunday price best called Monday's open.

## 2:00–2:13 · LP

**Screen:** `/lp`: the header, the NVDAx / USDC pool on Raydium CLMM (fees against adverse selection), then the scoreboard by DEX.

> LP answers whether providing liquidity pays. Every swap in every pool is marked against fair value an hour later: fees in, adverse selection out, with a verdict, and a scoreboard by DEX.

## 2:13–2:26 · Screen

**Screen:** `/screen`: the categories, then the lead paragraph on fee APR.

> Screen answers where it makes sense to LP: every pool, sorted into hedged, unhedged, avoid, or liquidity without flow. A high fee APR is not a reason to LP.

## 2:26–2:35 · Method

**Screen:** `/method`: "Powered by CoinGecko" and its endpoint table.

> And Method answers how every number is made: the CoinGecko endpoints, the fair-value rules, the units, and the reads from Solana.

## 2:35–2:44 · Close

**Screen:** closing slide: the BasisPoint logo, "Long-Tail Stock Desk" and desk.basispoint.xyz.

> The Long-Tail Stock Desk: where to get filled on tokenized stocks on Solana. Data from the CoinGecko API.

---

## Trading from the desk ($10 test fill)

Any token page on `/fill` has a **Live executable quote** panel:

1. Click **Connect wallet** (top right) and approve in a Wallet Standard wallet (Phantom, Backpack, Solflare, …) holding a little USDC (and SOL for fees). To sell, hold the token.
2. Pick the size on the panel: **$10** (the default), **$100**, or the page's ladder size. Buy or sell follows the page's buy/sell switch.
3. Click **Refresh live quote**. The desk asks Jupiter Ultra for an order for your wallet and shows the router (Metis AMM, JupiterZ RFQ, …), the route and the all-in cost against fair value, including Ultra's fee.
4. Click **Sign … in your wallet**. Your wallet shows the transaction; approve it. The desk only ever asks the wallet to sign, never to sign and send, and never sees your keys.
5. The desk sends the signed transaction to Jupiter's execute endpoint and saves a receipt: quoted price, filled price, fair value, quoted cost, realised cost and slippage in bps, and the transaction on Solscan. It shows on **`/receipts`**.

Only transactions Jupiter actually submitted are recorded, so `/receipts` lists real swaps only.
