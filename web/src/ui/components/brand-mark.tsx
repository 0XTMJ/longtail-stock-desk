import * as React from "react";
import { cn } from "../lib/cn";

/** Standard mark sizes — keep every brand badge on one of these. */
const SIZES = {
  xs: 16,
  sm: 20,
  md: 28,
  lg: 40,
} as const;

export type BrandMarkSize = keyof typeof SIZES;

/**
 * The plate every mark sits on. Deliberately a fixed dark surface in both
 * themes (many marks are white-on-transparent), like an app icon. The colour
 * lives in the theme as `--plate-bg` / `--plate-border` rather than as hex here.
 */
const PLATE_BG = "var(--plate-bg)";
const PLATE_BORDER = "var(--plate-border)";

export interface BrandMarkProps {
  /** Public URL of the mark; when absent, a brand-tinted monogram is drawn. */
  src?: string;
  /** Display name — alt text, and the source of the monogram initial. */
  label: string;
  /** Brand colour, used by the monogram fallback. */
  color: string;
  size?: BrandMarkSize;
  className?: string;
}

/**
 * A brand mark in a standard round plate — the shared rendering behind
 * `VenueLogo` and `EcosystemLogo`.
 *
 * The fallback is decided at render time from a static asset map, never a
 * client-side `onError`, so this stays a server component and never flashes a
 * broken image.
 */
export function BrandMark({ src, label, color, size = "md", className }: BrandMarkProps) {
  const px = SIZES[size];
  const frame = cn(
    "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border",
    className,
  );

  if (!src) {
    return (
      <span
        className={cn(frame, "font-mono font-semibold")}
        style={{
          width: px,
          height: px,
          fontSize: Math.round(px * 0.42),
          // Blend the brand colour toward the theme ink so a near-black brand
          // (e.g. World #111827) stays visible on the dark theme, and a light
          // one stays legible on white.
          color: `color-mix(in srgb, ${color} 65%, hsl(var(--foreground)))`,
          borderColor: `color-mix(in srgb, ${color} 40%, hsl(var(--foreground) / 0.25))`,
          background: `color-mix(in srgb, ${color} 10%, transparent)`,
        }}
        aria-label={label}
        role="img"
      >
        {label.slice(0, 1).toUpperCase()}
      </span>
    );
  }

  return (
    <span
      className={frame}
      style={{ width: px, height: px, borderColor: PLATE_BORDER, background: PLATE_BG }}
    >
      {/* Plain <img>: the marks are pre-sized static assets, so next/image's
          optimiser would only add a round-trip. Padded so round marks and
          full-bleed square tiles read at the same optical weight. */}
      <img
        src={src}
        alt={`${label} logo`}
        width={px}
        height={px}
        loading="lazy"
        decoding="async"
        className="h-full w-full object-contain"
        style={{ padding: Math.max(1, Math.round(px * 0.1)) }}
      />
    </span>
  );
}
