/**
 * Wallet Standard discovery (Phantom, Backpack, Solflare and any other wallet
 * that registers itself). We only ever ask a wallet to connect, sign a SIWS
 * message and sign transactions; never to sign-and-send, so the bytes the API
 * receives are exactly the bytes the browser checked.
 */
import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import {
  SolanaSignIn,
  SolanaSignMessage,
  SolanaSignTransaction,
  type SolanaSignInFeature,
  type SolanaSignMessageFeature,
  type SolanaSignTransactionFeature,
} from "@solana/wallet-standard-features";
import {
  StandardConnect,
  StandardDisconnect,
  StandardEvents,
  type StandardConnectFeature,
  type StandardDisconnectFeature,
  type StandardEventsFeature,
} from "@wallet-standard/features";

export const SOLANA_MAINNET = "solana:mainnet" as const;

export type { Wallet, WalletAccount };

/** A wallet we can use: connect, sign transactions, and sign in or sign messages. */
export function isUsable(w: Wallet): boolean {
  const f = w.features;
  return (
    StandardConnect in f &&
    SolanaSignTransaction in f &&
    (SolanaSignIn in f || SolanaSignMessage in f) &&
    (w.chains.length === 0 || w.chains.some((c) => c.startsWith("solana:")))
  );
}

export function usableWallets(): Wallet[] {
  return getWallets().get().filter(isUsable);
}

/** Subscribe to wallets registering or leaving; returns the unsubscribe. */
export function onWalletsChanged(cb: () => void): () => void {
  const api = getWallets();
  const a = api.on("register", cb);
  const b = api.on("unregister", cb);
  return () => {
    a();
    b();
  };
}

type F = Wallet["features"];

export async function connect(w: Wallet, silent = false): Promise<WalletAccount | null> {
  const feature = (w.features as F & StandardConnectFeature)[StandardConnect];
  const { accounts } = await feature.connect(silent ? { silent: true } : undefined);
  return accounts.find((a) => a.chains.length === 0 || a.chains.includes(SOLANA_MAINNET)) ?? accounts[0] ?? null;
}

export async function disconnect(w: Wallet): Promise<void> {
  const f = (w.features as F & Partial<StandardDisconnectFeature>)[StandardDisconnect];
  await f?.disconnect();
}

/**
 * The wallet's own, current account object for `account.address`. Some wallets
 * (Solflare) compare the `account` they are given by identity with their
 * internal one and answer "Invalid account" otherwise, and they re-create that
 * object on reconnects and change events. So every request uses the live object
 * from `wallet.accounts`, never one kept from an earlier connect.
 */
export function liveAccount(w: Wallet, account: WalletAccount): WalletAccount {
  return w.accounts.find((a) => a.address === account.address) ?? account;
}

export function onAccountsChange(w: Wallet, cb: (accounts: readonly WalletAccount[]) => void): () => void {
  const f = (w.features as F & Partial<StandardEventsFeature>)[StandardEvents];
  if (!f) return () => {};
  return f.on("change", (props) => {
    if (props.accounts) cb(props.accounts);
  });
}

export interface SiwsFields {
  domain: string;
  address: string;
  statement: string;
  uri: string;
  version: string;
  chain_id: string;
  nonce: string;
  issued_at: string;
  expiration_time: string;
  message: string;
}

/** Look-alike and proxy guard (S26): the server binds the SIWS message to the
 * site it is served from. If this page is on any other host (a look-alike domain,
 * or a phishing proxy in front of ours), refuse before the wallet is asked, so
 * the user is never shown a sign-in for a site they are not on. Wallets that
 * implement `solana:signIn` run the same check themselves. */
export function siwsDomainProblem(c: Pick<SiwsFields, "domain" | "uri">, loc: { host: string; origin: string }): string | null {
  let uriOrigin = "";
  try {
    uriOrigin = new URL(c.uri).origin;
  } catch {
    return "The sign-in request is malformed.";
  }
  if (c.domain !== loc.host || uriOrigin !== loc.origin) {
    return `This page (${loc.host}) is not the site this sign-in is for (${c.domain}). Nothing was signed.`;
  }
  return null;
}

/** Sign in: `solana:signIn` when offered (the wallet shows its SIWS screen), else
 * `signMessage` over the exact text the API issued. Returns the signed bytes. */
export async function signIn(
  w: Wallet,
  stale: WalletAccount,
  c: SiwsFields,
): Promise<{ signedMessage: Uint8Array; signature: Uint8Array }> {
  const account = liveAccount(w, stale);
  const f = w.features as F & Partial<SolanaSignInFeature> & Partial<SolanaSignMessageFeature>;
  const sin = f[SolanaSignIn];
  if (sin) {
    const [out] = await sin.signIn({
      domain: c.domain,
      address: c.address,
      statement: c.statement,
      uri: c.uri,
      version: c.version,
      chainId: SOLANA_MAINNET,
      nonce: c.nonce,
      issuedAt: c.issued_at,
      expirationTime: c.expiration_time,
    });
    if (!out || out.account.address !== account.address) throw new Error("The wallet signed in with a different account.");
    return { signedMessage: out.signedMessage, signature: out.signature };
  }
  const sm = f[SolanaSignMessage];
  if (!sm) throw new Error("This wallet can't sign in.");
  const [out] = await sm.signMessage({ account, message: new TextEncoder().encode(c.message) });
  if (!out) throw new Error("The wallet returned no signature.");
  return { signedMessage: out.signedMessage, signature: out.signature };
}

export async function signTransactions(w: Wallet, stale: WalletAccount, txs: Uint8Array[]): Promise<Uint8Array[]> {
  const account = liveAccount(w, stale);
  const f = (w.features as F & SolanaSignTransactionFeature)[SolanaSignTransaction];
  const out = await f.signTransaction(...txs.map((transaction) => ({ account, transaction, chain: SOLANA_MAINNET })));
  if (out.length !== txs.length) throw new Error("The wallet returned the wrong number of transactions.");
  return out.map((o) => o.signedTransaction);
}

/** Sign off-chain messages (S19 message steps). Returns one signature per message. */
export async function signMessages(w: Wallet, stale: WalletAccount, msgs: Uint8Array[]): Promise<Uint8Array[]> {
  const account = liveAccount(w, stale);
  const f = (w.features as F & Partial<SolanaSignMessageFeature>)[SolanaSignMessage];
  if (!f) throw new Error("This wallet can't sign messages.");
  const out = await f.signMessage(...msgs.map((message) => ({ account, message })));
  if (out.length !== msgs.length) throw new Error("The wallet returned the wrong number of signatures.");
  return out.map((o, i) => {
    // A wallet must sign the bytes it was given, unchanged.
    const same = o.signedMessage.length === msgs[i]!.length && o.signedMessage.every((b, j) => b === msgs[i]![j]);
    if (!same) throw new Error("The wallet signed different bytes than the plan.");
    return o.signature;
  });
}

/** Did the user decline in the wallet (vs. a wallet error)? Wallets differ;
 * most use EIP-1193's 4001 or say "rejected"/"denied"/"cancelled". */
export function isUserRejection(e: unknown): boolean {
  const err = e as { code?: unknown; message?: unknown; name?: unknown } | null;
  if (err?.code === 4001) return true;
  const text = `${String(err?.name ?? "")} ${String(err?.message ?? "")}`;
  return /reject|denied|declin|cancel/i.test(text);
}
