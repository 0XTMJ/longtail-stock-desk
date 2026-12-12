/** CoinGecko attribution, shown on every view that uses CoinGecko data. */
export function CoinGeckoAttribution({ what, className }: { what?: string; className?: string }) {
  return (
    <p className={`mt-2 text-xs text-faint ${className ?? ""}`}>
      {what ? `${what}: ` : ""}data provided by{" "}
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className="link">
        CoinGecko
      </a>
    </p>
  );
}

export function Sources({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 max-w-[110ch] text-xs leading-relaxed text-faint">{children}</p>;
}
