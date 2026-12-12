import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "@/theme/globals.css";
import { fontVars } from "@/theme/fonts";
import { Nav } from "@/components/nav";
import { WalletProvider } from "@/wallet/provider";
import { ConnectButton } from "@/wallet/connect-button";

export const metadata: Metadata = {
  title: "Long-Tail Stock Desk · BasisPoint",
  description: "Where do you get filled on tokenized stocks on Solana, is the price right, and does LP pay? From NVDA to the long tail.",
};

export const viewport: Viewport = { themeColor: "#FAF8F4" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const snapshot = new Date().toISOString().replace("T", " ").slice(0, 16);
  return (
    <html lang="en" className={fontVars}>
      <body className="min-h-screen">
        <WalletProvider>
          <header className="border-b border-rule">
            <div className="mx-auto max-w-page px-4 md:px-8">
              <div className="flex items-center justify-between gap-3 pb-3 pt-5">
                <Link href="/" className="flex items-baseline gap-2.5" aria-label="Long-Tail Stock Desk, home">
                  <span className="font-sans text-sm font-semibold tracking-tight text-foreground md:text-[0.9375rem]">BasisPoint</span>
                  <span className="h-4 w-px self-center bg-rule-strong" aria-hidden />
                  <span className="display whitespace-nowrap text-[1.125rem] leading-none text-foreground md:text-[1.375rem]">Long-Tail Stock Desk</span>
                </Link>
                <ConnectButton />
              </div>
              <Nav />
            </div>
          </header>
          <main className="mx-auto max-w-page px-4 pb-16 pt-10 md:px-8 md:pt-12">{children}</main>
          <footer className="border-t border-rule">
            <div className="mx-auto grid max-w-page gap-4 px-4 py-8 text-xs leading-relaxed text-faint md:grid-cols-[2fr_1fr] md:px-8">
              <p className="max-w-[80ch]">
                <span className="font-medium text-foreground">Data: </span>
                <a className="link" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko API</a>{" "}
                (RWA universe, onchain pools and trades, CEX derivatives and spot tickers). Quotes from Jupiter and Titan; reference prices from
                Hyperliquid HIP-3, Lighter, Aster, Pacifica and Ostium; order books from Manifest; mint state read from Solana.
              </p>
              <p className="md:text-right">
                <Link className="link" href="/method">Method and sources</Link> · snapshot <span className="num">{snapshot}</span> UTC
                <br />
                Research tool, not investment advice. Quotes are indicative until signed.
              </p>
            </div>
          </footer>
        </WalletProvider>
      </body>
    </html>
  );
}
