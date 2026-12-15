import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "@/theme/globals.css";
import { fontVars } from "@/theme/fonts";
import { SiteHeader } from "@/components/site-header";
import PageToc from "@/components/page-toc";
import { WalletProvider } from "@/wallet/provider";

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
          <SiteHeader />
          <PageToc />
          <main className="mx-auto max-w-page px-4 pb-12 pt-6 md:px-8 md:pt-8">{children}</main>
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
