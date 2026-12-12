"use client";

import * as React from "react";
import { LogOut, Wallet as WalletIcon } from "lucide-react";
import { useWallet } from "./provider";

export function ConnectButton() {
  const w = useWallet();
  const [open, setOpen] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  if (w.address) {
    return (
      <button
        type="button"
        onClick={() => void w.disconnect()}
        title="Disconnect"
        className="flex items-center gap-1.5 rounded-sm border border-rule-strong px-2.5 py-1 text-xs text-foreground hover:border-foreground"
      >
        <WalletIcon size={13} strokeWidth={1.5} aria-hidden />
        <span className="num">{w.address.slice(0, 4)}…{w.address.slice(-4)}</span>
        <LogOut size={12} aria-hidden />
      </button>
    );
  }
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm border border-rule-strong px-2.5 py-1 text-xs text-muted-foreground hover:border-foreground hover:text-foreground"
      >
        <WalletIcon size={13} strokeWidth={1.5} aria-hidden /><span>Connect<span className="hidden sm:inline"> wallet</span></span>
      </button>
      {open ? (
        <div className="absolute right-0 z-50 mt-2 w-60 rounded-sm border border-rule-strong bg-card p-1">
          {w.wallets.length === 0 ? (
            <p className="p-2 text-xs text-muted-foreground">No Solana wallet found. Install Phantom, Backpack or Solflare.</p>
          ) : (
            w.wallets.map((x) => (
              <button
                key={x.name}
                type="button"
                className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-secondary"
                onClick={async () => {
                  setErr(null);
                  try {
                    await w.connect(x);
                    setOpen(false);
                  } catch (e) {
                    setErr(e instanceof Error ? e.message : String(e));
                  }
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={x.icon} alt="" width={18} height={18} className="rounded" />
                {x.name}
              </button>
            ))
          )}
          {err ? <p className="p-2 text-xs text-red">{err}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
