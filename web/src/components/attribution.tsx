/** CoinGecko attribution, shown on every view that uses CoinGecko data. */
export function CoinGeckoAttribution({ what, className }: { what?: string; className?: string }) {
  return (
    <p className={`text-[11px] text-faint ${className ?? ""}`}>
      {what ? `${what}: ` : ""}data provided by{" "}
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">
        CoinGecko
      </a>
    </p>
  );
}

export function Sources({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] leading-relaxed text-faint">{children}</p>;
}
