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
        className="flex items-center gap-1.5 rounded-full border border-accent-line bg-accent-fade px-3 py-1 text-xs font-medium text-primary"
      >
        <WalletIcon size={13} aria-hidden />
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
        className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs font-medium hover:border-accent-line"
      >
        <WalletIcon size={13} aria-hidden /> Connect wallet
      </button>
      {open ? (
        <div className="absolute right-0 z-50 mt-2 w-60 rounded-lg border border-border bg-popover p-2 shadow-lift">
          {w.wallets.length === 0 ? (
            <p className="p-2 text-xs text-muted-foreground">No Solana wallet found. Install Phantom, Backpack or Solflare.</p>
          ) : (
            w.wallets.map((x) => (
              <button
                key={x.name}
                type="button"
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-secondary"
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
