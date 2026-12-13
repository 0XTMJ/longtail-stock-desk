import * as React from "react";

/**
 * CSS-only hover tooltip using the design-system `.tooltip` / `.tooltip-content`
 * classes (see theme globals.css). No JS — safe in Server Components. Used to
 * explain dense table-header metrics, as the standalone apps did.
 *
 * `align` shifts a top/bottom bubble off centre. It matters inside a clipping container
 * which clips (`overflow: hidden`): a centred bubble hung off a narrow anchor
 * near the tile's edge is cut in half rather than overlapping the neighbour, so
 * the last columns of a table want `align="end"` and the first `align="start"`.
 */
export function Tip({
  text,
  side = "top",
  align = "center",
  size = "default",
  children,
}: {
  text: React.ReactNode;
  side?: "top" | "bottom" | "left" | "right";
  align?: "center" | "start" | "end";
  /** `narrow` caps the bubble at 12rem — for tooltips inside a narrow tile. */
  size?: "default" | "narrow";
  children: React.ReactNode;
}) {
  const alignment = align === "center" ? "" : ` tooltip-align-${align}`;
  const width = size === "narrow" ? " tooltip-narrow" : "";
  return (
    <span className="tooltip" tabIndex={0}>
      {children}
      <span className={`tooltip-content tooltip-${side}${alignment}${width}`}>{text}</span>
    </span>
  );
}
