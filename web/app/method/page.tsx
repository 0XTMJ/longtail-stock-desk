import { PageHeader, Tile } from "@/components/ui";
import { ago, compactUsd } from "@/lib/fmt";
import { meteoraCheck } from "@/lib/queries";

export const dynamic = "force-dynamic";

const CG = [
  ["/rwas/markets", "The universe: every tokenized RWA (stocks, ETFs, commodities, pre-IPO), ranked by tokenized 24h volume into tiers A / B / C"],
  ["/rwas/{id}?tokens=true&tokenized_market_data=true&perps_market_data=true", "Each RWA's tokens and Solana mints, issuer, tokenized market cap and volume, perp volume and OI"],
  ["/derivatives", "CEX perp tickers linked to an RWA by rwa_id (Binance, XT, Gate, MEXC, WEEX, …): independent fair-value sources, and hedge venues"],
  ["/onchain/networks/solana/tokens/{mint}/pools", "Every Solana pool of every token: DEX, liquidity, 24h volume, swaps"],
  ["/onchain/networks/solana/pools/multi/{addrs}?include_composition=true", "Pool fee and base/quote liquidity where CoinGecko has them"],
  ["/onchain/networks/solana/pools/{pool}/trades", "Every swap (polled adaptively, deduplicated): the input to LP markouts"],
];

const SRC = [
  ["Hyperliquid HIP-3 (xyz, para, io, cash, km, flx, mkts…)", "Book mid per builder dex; markets without a live book are dropped", "api.hyperliquid.xyz/info"],
  ["Lighter", "Mark price", "mainnet.zklighter.elliot.ai"],
  ["Aster", "Mid of best bid/ask, median across its USDT/USD1 books", "fapi.asterdex.com"],
  ["Pacifica (Solana)", "Mid; dropped when the venue timestamp is > 10 min old", "api.pacifica.fi"],
  ["Ostium", "Oracle mid; only while its market is open", "metadata-backend.ostium.io"],
  ["CEX perps", "Last price per exchange via CoinGecko derivatives; dropped when last trade > 10 min old", "CoinGecko"],
  ["Jupiter stockData", "Reference only, never votes: one feed shared by all issuers' tokens, lags the perps", "lite-api.jup.ag/price/v3"],
];

const pct3 = (v: number | null | undefined) => (v == null || !isFinite(v) ? "–" : `${(v * 100).toFixed(3)}%`);

/** Live calibration of the fee model against Meteora's own numbers (the one venue whose variable fee we cannot read onchain). */
async function FeeCheck() {
  const rows = await meteoraCheck();
  if (!rows.length) return null;
  const judged = rows.filter((r) => r.base_lp && r.eff_lp != null && (r.vol_meteora ?? 0) >= 5000);
  const ratio = (r: (typeof rows)[number]) => (r.base_lp && r.eff_lp != null ? r.eff_lp / r.base_lp : null);
  const within = judged.filter((r) => Math.abs((ratio(r) ?? 0) - 1) <= 0.05).length;
  const lifted = judged.filter((r) => (ratio(r) ?? 0) > 1.05).sort((a, b) => (ratio(b) ?? 0) - (ratio(a) ?? 0));
  return (
    <Tile title="Fee model check: Meteora DLMM">
      <p className="mb-4 max-w-[80ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
        Onchain we can read a DLMM pool&apos;s base fee, not its variable fee. Meteora&apos;s data API reports what LPs earned. On {within} of{" "}
        {judged.length} pools with at least $5k of 24h volume, the base fee is within 5% of Meteora&apos;s figure
        {lifted.length ? <>; the variable fee adds more than 5% on {lifted.length} (largest: {lifted[0]!.name}, {((ratio(lifted[0]!)! - 1) * 100).toFixed(0)}% more)</> : null}.
        Where it adds more than 2%, the pool&apos;s fees use Meteora&apos;s 24h rate. Net LP results never depended on this: markouts use executed
        prices, which include every fee the trader paid.
      </p>
      <div className="table-frame"><table className="btst-table">
        <thead><tr><th>Pool</th><th>Base LP fee (onchain)</th><th>LP fees ÷ volume (Meteora)</th><th>Ratio</th><th>Rate used</th><th>24h vol, Meteora</th><th>CoinGecko</th><th>Collected trades</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const x = ratio(r);
            return (
              <tr key={r.pool}>
                <td>{r.name ?? r.pool.slice(0, 6)}</td>
                <td>{pct3(r.base_lp)}</td>
                <td>{pct3(r.eff_lp)}</td>
                <td className={x != null && Math.abs(x - 1) > 0.05 ? "text-warn" : ""}>{x != null ? `${x.toFixed(2)}×` : "–"}</td>
                <td>{pct3(r.used_lp)}{r.used_src?.includes("effective") ? " (Meteora)" : ""}</td>
                <td>{compactUsd(r.vol_meteora)}</td>
                <td>{compactUsd(r.vol_cg)}</td>
                <td>{compactUsd(r.vol_collected)}</td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
      <p className="mt-2 text-xs text-faint">Source: dlmm.datapi.meteora.ag/pools/&#123;pool&#125;, hourly · updated {ago(rows[0]!.updated_at)}. CoinGecko and collected volume are the screen&apos;s volume check.</p>
    </Tile>
  );
}

export default async function Method() {
  return (
    <div className="space-y-8">
      <PageHeader title="Method" kicker="Every formula, every source">
        Everything on this site is computed from public data by the open-source collector in this repository. Each number has a source and a
        timestamp; quotes are proven by signed receipts.
      </PageHeader>

      <Tile title="Powered by CoinGecko">
        <p className="mb-4 max-w-[80ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
          CoinGecko data drives the universe, the tiers, the pool and trade data behind every LP number, and the CEX perps that make the fair
          value independent of any one venue. Data provided by{" "}
          <a className="link" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko</a>.
        </p>
        <div className="table-wide"><table className="btst-table">
          <thead><tr><th>Endpoint</th><th className="!text-left">What it drives</th></tr></thead>
          <tbody>{CG.map(([e, w]) => <tr key={e}><td className="!static w-[45%] !whitespace-normal break-all !font-mono !text-xs">{e}</td><td className="whitespace-normal text-left">{w}</td></tr>)}</tbody>
        </table></div>
      </Tile>

      <Tile toc="Fair value" title="Fair value: a consensus that does not trust any single source">
        <ol className="max-w-[80ch] list-decimal space-y-2 pl-5 text-[0.9375rem] leading-relaxed text-muted-foreground marker:font-mono marker:text-faint">
          <li>One price per independent source and minute (table below). Venues without a live two-sided book, or with stale timestamps, are dropped.</li>
          <li>Collision filter: a price more than 3× away from the underlying&apos;s stock price (Jupiter&apos;s stock reference, which never votes) is a
            different asset with the same ticker, such as a crypto coin listed as F, ON, LIT or SUI. Then a price outside [median ÷ 1.5, median × 1.5]
            of the rest is another asset sharing the ticker or a dead market.</li>
          <li>MAD filter: drop prices further than max(5 × 1.4826 × MAD, 50 bps) from the median of the survivors.</li>
          <li>Liquidity-weighted median of the survivors, weight = log10(1 + 24h notional volume).</li>
          <li>Confidence: high with ≥ 3 survivors, low with 1–2. Costs in bps are only shown against a high-confidence FV ("unknown, never 0").</li>
          <li>Band = interquartile range of survivors (full range under 4), in bps of FV.</li>
          <li>CEX perps: every exchange listing the RWA (linked by rwa_id) is folded into one volume-weighted source at CoinGecko&apos;s 5-minute snapshots. Ostium drops out while its market is closed; issuer prices never vote.</li>
          <li>Tiers by tokenized 24h volume from CoinGecko RWA data: A = top 12 underlyings, B = next 40, C = every other name with a Solana token.</li>
          <li>Cross-issuer gaps: executable mid = average of the best $1k buy and best $1k sell across all quoted routes in the latest 15 minutes, per share (per troy ounce for gram-gold tokens) using the token-to-share ratio checked against Jupiter&apos;s price. A gap is only an opportunity if the buy cost on the cheap token plus the sell cost on the rich one is smaller than the gap. Gaps are scored only against a high-confidence FV, and a best buy or sell below 0.5× or above 2× FV is never shown as a gap.</li>
          <li>Weekend scoreboard: error = |source price ÷ Monday open − 1|, where the Monday open is the consensus FV averaged over 09:31–09:46 ET; direction hit = the source moved the same way from Friday&apos;s close as the open did. The naive predictor is Friday&apos;s close.</li>
        </ol>
        <div className="table-wide mt-6"><table className="btst-table">
          <thead><tr><th>Source</th><th className="!text-left">Price used</th><th className="!text-left">Endpoint</th></tr></thead>
          <tbody>{SRC.map(([a, b, c]) => <tr key={a}><td className="!static min-w-[10rem] !whitespace-normal">{a}</td><td className="min-w-[14rem] whitespace-normal text-left">{b}</td><td className="text-left !font-mono !text-xs text-muted-foreground">{c}</td></tr>)}</tbody>
        </table></div>
        <p className="mt-3 text-xs text-faint">Pyth Hermes equity feeds return 401 without a key, so the fair value does not depend on Pyth.</p>
      </Tile>

      <Tile toc="Units" title="Units: getting the token amount right">
        <ul className="max-w-[80ch] list-disc space-y-2 pl-5 text-[0.9375rem] leading-relaxed text-muted-foreground marker:text-rule-strong">
          <li>Tokenized stocks are Token-2022 mints with a scaled-UI-amount extension. We read it onchain (getMultipleAccounts) every hour: UI amount = raw × multiplier ÷ 10^decimals, using the new multiplier once its effective time has passed. One UI token = one share.</li>
          <li>We never assume a multiplier of 1.0: a mint whose state is unknown gets no cost.</li>
          <li>CoinGecko onchain trade amounts and prices for these tokens are per raw (pre-scaled) unit: NVDAx (multiplier 1.0028) trades show +29 bps against FV before the correction and +1 bps after; MCDx (1.026) +279 bps before.</li>
          <li>Jupiter Ultra&apos;s outAmount is net of its 10 bps fee; Metis quotes carry no fee. Both are shown all-in and ex-fee.</li>
          <li>Unit ratio: a token whose price is not within 15% of FV (or of FV ÷ 31.1 for gram-gold tokens) is flagged and not costed.</li>
        </ul>
      </Tile>

      <Tile title="Fill costs (Q1)">
        <ul className="max-w-[80ch] list-disc space-y-2 pl-5 text-[0.9375rem] leading-relaxed text-muted-foreground marker:text-rule-strong">
          <li>Ladder: $1k / $25k / $100k / $250k, buy (USDC → token) and sell, every 10 minutes for tier A, hourly for B, twice a day for C (every Solana token in the CoinGecko RWA universe).</li>
          <li>Routes: Jupiter Metis (AMM aggregation), Jupiter Ultra (records the winning router: JupiterZ RFQ, Metis, OKX, …), Titan DART, Titan Gateway (when a key is set), Manifest order book (walked for the size).</li>
          <li>All-in price = USDC in or out ÷ UI tokens; cost = price ÷ FV − 1 for buys, 1 − price ÷ FV for sells, in bps.</li>
          <li>Fillable size = largest ladder size within 25 / 50 / 100 bps. Crossover = smallest size where JupiterZ beats Metis.</li>
          <li>Sessions in New York time: regular 9:30–16:00, extended 4:00–9:30 and 16:00–20:00, overnight 20:00–4:00, weekend Fri 20:00 → Sun 20:00 (holidays not modelled).</li>
          <li>Overview by issuer: the latest quote per token and route (13-hour window); costs are medians over tokens with a high-confidence FV and a route within 1,000 bps; &ldquo;thin only&rdquo; = tokens whose best $25k buy costs more than that (a pool too small for the order).</li>
          <li>Titan against Jupiter: tier A. Each Titan Gateway request (best of its providers) is paired with the nearest Jupiter Ultra and Metis quote for the same token, side and size within 3 minutes. Titan&apos;s RFQ providers (Ondo, Sunrise) are not enabled on our key yet, so this is AMM routing against AMM + RFQ.</li>
          <li>RFQ against the AMM (fill page): from the latest Jupiter Metis and Ultra quotes, all-in (Ultra includes its 10 bps fee).</li>
          <li>Off Solana (fill page): CoinGecko ticker snapshots are a few minutes old, so &ldquo;last vs FV&rdquo; includes some staleness. Estimate = last price vs FV + half the quoted spread + 100 bps × size ÷ ±2% depth (linear book). Withdrawing to Solana adds the venue&apos;s fee and time.</li>
        </ul>
      </Tile>

      <Tile title="LP economics (Q3) and the screen (Q4)">
        <ul className="max-w-[80ch] list-disc space-y-2 pl-5 text-[0.9375rem] leading-relaxed text-muted-foreground marker:text-rule-strong">
          <li>For each swap, dir = +1 if the trader bought the token. LP P&L marked at horizon h = dir × qty × (trade price − FV(t+h)) − notional × protocol fee share. h = 0 is spread + fee captured; the drift to h = 1 hour is adverse selection.</li>
          <li>Fees read onchain: Orca Whirlpool fee_rate and protocol share, Raydium CLMM AmmConfig trade/protocol/fund rates, Meteora DLMM base fee (base_factor × bin_step), replaced by Meteora&apos;s reported 24h LP fees ÷ volume where the variable fee lifts it by more than 2% (table below). Fees affect the fees / adverse-selection split and fee APR only; net markouts use executed prices, which include every fee paid. Raydium AMM v4 and PumpSwap use their published fixed fees.</li>
          <li>Verdict: 90% bootstrap CI of the summed 1-hour markouts; rewarded if the CI is above 0, not rewarded if below, break-even otherwise; no verdict under 30 marked trades.</li>
          <li>Returns are pool-level (all LPs aggregated) and per $ of average liquidity, annualised over the observed window.</li>
          <li>Only venues with LPs count: bonding curves (pump.fun, Raydium LaunchLab, Meteora DBC, StonkFun, LetsBonk), order books (Manifest) and proprietary market makers (ZeroFi, HadronFi, HumidiFi, whose pools quote around a price their operator pushes onchain) are left out of the LP counts, the scoreboard and the screen, and their trades are not polled (from 13 Dec), which leaves the trades budget to pools with LPs.</li>
          <li>Scoreboard: pools with a verdict, grouped by DEX, latest liquidity or pool age (CoinGecko pool creation time). &ldquo;Ahead&rdquo; = summed 1-hour markout above zero (point estimate, no interval); median, p10, p90, worst and best of net markout ÷ pool volume, in bps.</li>
          <li>LP vs holding (pool page): a $1k / $10k / $100k deposit split 50/50 at the first pool snapshot of the marked-trade window and valued at the last, with CoinGecko pool-snapshot prices for both tokens. Full-range constant-product equivalent: LP value = hold × 2√r/(1+r), r = change in the price of one token in the other; fees = deposit ÷ (average liquidity + deposit) × LP fee × marked trade volume. The hedged view is the same share of the summed 1-hour markouts.</li>
          <li>By day: the same LP P&L per UTC day; &ldquo;days ahead&rdquo; counts days with 10+ marked trades whose net 1-hour markout was above zero.</li>
          <li>Fee APR (screen) = 24h volume × 365 × LP fee ÷ liquidity: the headline a pool page shows, before adverse selection. Net APR is after markouts.</li>
          <li>Volume check (screen): CoinGecko&apos;s 24h pool volume vs the trades we collected over the same 24 hours (ending at the last pool snapshot before our latest trade poll). Flagged when they differ by more than 2×. We store every trade the feed returns (adaptive polling of the latest 300), so a gap has one of two causes, both seen on 13 Dec. Bursts: for RBLX/USDC on Meteora, Meteora&apos;s own data ($120k) agrees with CoinGecko&apos;s reported $119k, but $112k of it printed in a four-hour burst on 12 Dec while we were polling the quiet pool every 6 hours, so the latest 300 trades we hold add up to $15k; trade polling now steps up as soon as a newer pool snapshot shows 200 or more extra trades since the last poll. Steady pools: on TSLAx/USDC on Raydium CLMM the feed&apos;s latest 300 trades span 11.5 hours and add up to the same as CoinGecko&apos;s own candles, while Raydium reports about twice that for the day, so the feed itself is missing trades there, which polling cannot fix. Markouts for flagged pools cover only part of their flow. Flags only; categories are unchanged.</li>
          <li>LVR = σ²/8 per year of pool value (constant product, Milionis et al. 2022), σ from minute FV returns; concentrated pools lose more for the same σ, so this is a floor. Capacity = liquidity that could be added before fee APR falls to 10%. Hedge venue = deepest perp or CEX perp with ≥ $1M daily volume.</li>
          <li>Directional exposure is hedgeable risk, not return, and is excluded. Pool-level results aggregate all LPs: an individual CLMM position depends on its range, and earns more fees and loses more to divergence than the full-range equivalent.</li>
        </ul>
      </Tile>

      <FeeCheck />

      <Tile title="Solana">
        <ul className="max-w-[80ch] list-disc space-y-2 pl-5 text-[0.9375rem] leading-relaxed text-muted-foreground marker:text-rule-strong">
          <li>Wallet Standard connect (Phantom, Backpack, Solflare, …). The fill desk gets a Jupiter Ultra order for your wallet, prices it against FV, asks your wallet to sign, submits the signed bytes and stores a receipt with the executed amounts. Keys never leave the wallet.</li>
          <li>Onchain reads: Token-2022 scaled-UI multipliers for every mint; pool fee configs for Orca, Raydium CLMM and Meteora DLMM.</li>
          <li>Manifest (Solana CLOB) books for every universe market; Pacifica (Solana perp DEX) as a fair-value source and hedge venue.</li>
        </ul>
      </Tile>
    </div>
  );
}
