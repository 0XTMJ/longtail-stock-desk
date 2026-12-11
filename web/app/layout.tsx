import type { Metadata } from "next";
import Link from "next/link";
import "@/theme/globals.css";
import { Nav } from "@/components/nav";
import { WalletProvider } from "@/wallet/provider";
import { ConnectButton } from "@/wallet/connect-button";

export const metadata: Metadata = {
  title: "Long-Tail Stock Desk",
  description: "Where do you get filled on tokenized stocks on Solana, is the price right, and does LP pay? From NVDA to the long tail.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen">
        <WalletProvider>
          <div className="border-b border-border bg-card/60 backdrop-blur">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
              <Link href="/" className="flex items-center gap-2">
                <span className="text-base font-semibold tracking-tight">Long-Tail Stock Desk</span>
                <span className="hidden rounded-full bg-accent-fade px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary sm:inline">
                  Solana · tokenized stocks
                </span>
              </Link>
              <Nav />
              <ConnectButton />
            </div>
          </div>
          <main className="mx-auto max-w-7xl px-4 py-8">{children}</main>
          <footer className="mx-auto max-w-7xl border-t border-border px-4 py-6 text-xs text-faint">
            <p>
              Market data provided by{" "}
              <a className="font-medium text-primary hover:underline" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
                CoinGecko
              </a>{" "}
              (RWA universe, onchain pools and trades, CEX derivatives). Quotes from Jupiter and Titan; reference prices from
              Hyperliquid HIP-3, Lighter, Aster, Pacifica and Ostium; order books from Manifest; mint state read from Solana.
              Research tool, not investment advice. Quotes are indicative until signed.
            </p>
          </footer>
        </WalletProvider>
      </body>
    </html>
  );
}
