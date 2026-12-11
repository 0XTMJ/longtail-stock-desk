import * as React from "react";
import { BrandMark, type BrandMarkSize } from "./brand-mark";

export type VenueLogoSize = BrandMarkSize;

export interface VenueLogoProps {
  /** Display name: alt text and the monogram initial. */
  name: string;
  /** Brand colour from venue metadata (`VenueInfo.color`); drives the monogram. */
  color?: string;
  /** File name under `/logos/venues/` (`VenueInfo.logo`); omitted → monogram. */
  logo?: string | null;
  size?: VenueLogoSize;
  className?: string;
}

/**
 * A venue's brand mark in a standard round plate.
 *
 * Vendored from BasisPoint `packages/ui`; the original looked venues up in
 * `@basispoint/config` exchange metadata. Here the metadata comes from the API
 * (`GET /v1/meta/venues` → `VenueInfo`), so callers pass name/colour/logo in.
 */
export function VenueLogo({ name, color, logo, size = "md", className }: VenueLogoProps) {
  return (
    <BrandMark
      src={logo ? `/logos/venues/${logo}` : undefined}
      label={name}
      color={color ?? "hsl(var(--accent))"}
      size={size}
      className={className}
    />
  );
}
