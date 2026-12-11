"use client";

/** Minimal wallet-standard context: discover wallets, connect, sign transactions. Nothing is ever sent by the
 * wallet itself: we ask it to sign, then submit the signed bytes ourselves so the quote we checked is the one sent. */
import * as React from "react";
import {
  connect as stdConnect,
  disconnect as stdDisconnect,
  onAccountsChange,
  onWalletsChanged,
  signTransactions,
  usableWallets,
  type Wallet,
  type WalletAccount,
} from "./standard";

type Ctx = {
  wallets: Wallet[];
  wallet: Wallet | null;
  account: WalletAccount | null;
  address: string | null;
  connect: (w: Wallet) => Promise<void>;
  disconnect: () => Promise<void>;
  signTx: (tx: Uint8Array) => Promise<Uint8Array>;
};

const WalletCtx = React.createContext<Ctx | null>(null);
const LAST = "ltsd.wallet";

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [wallets, setWallets] = React.useState<Wallet[]>([]);
  const [wallet, setWallet] = React.useState<Wallet | null>(null);
  const [account, setAccount] = React.useState<WalletAccount | null>(null);

  React.useEffect(() => {
    const refresh = () => setWallets(usableWallets());
    refresh();
    return onWalletsChanged(refresh);
  }, []);

  // silent reconnect to the last wallet
  React.useEffect(() => {
    const name = typeof window !== "undefined" ? window.localStorage.getItem(LAST) : null;
    if (!name || wallet) return;
    const w = wallets.find((x) => x.name === name);
    if (!w) return;
    stdConnect(w, true)
      .then((a) => {
        if (a) {
          setWallet(w);
          setAccount(a);
        }
      })
      .catch(() => {});
  }, [wallets, wallet]);

  React.useEffect(() => {
    if (!wallet) return;
    return onAccountsChange(wallet, (accs) => setAccount(accs[0] ?? null));
  }, [wallet]);

  const value: Ctx = {
    wallets,
    wallet,
    account,
    address: account?.address ?? null,
    connect: async (w) => {
      const a = await stdConnect(w);
      setWallet(w);
      setAccount(a);
      window.localStorage.setItem(LAST, w.name);
    },
    disconnect: async () => {
      if (wallet) await stdDisconnect(wallet).catch(() => {});
      window.localStorage.removeItem(LAST);
      setWallet(null);
      setAccount(null);
    },
    signTx: async (tx) => {
      if (!wallet || !account) throw new Error("Connect a wallet first.");
      const [signed] = await signTransactions(wallet, account, [tx]);
      if (!signed) throw new Error("The wallet returned no transaction.");
      return signed;
    },
  };
  return <WalletCtx.Provider value={value}>{children}</WalletCtx.Provider>;
}

export function useWallet(): Ctx {
  const c = React.useContext(WalletCtx);
  if (!c) throw new Error("useWallet outside WalletProvider");
  return c;
}
