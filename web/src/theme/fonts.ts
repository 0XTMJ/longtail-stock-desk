/**
 * Three families, one job each (plans/design-direction.md). Self-hosted by next/font at build time:
 * no runtime requests to Google.
 *   Newsreader    display: page titles, section heads, lead numbers
 *   IBM Plex Sans text and UI
 *   IBM Plex Mono figures: every number in tables and KPIs, addresses
 */
import { IBM_Plex_Mono, IBM_Plex_Sans, Newsreader } from "next/font/google";

export const display = Newsreader({
  subsets: ["latin"],
  axes: ["opsz"],
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});

export const sans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-sans",
  display: "swap",
});

export const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono",
  display: "swap",
});

export const fontVars = `${display.variable} ${sans.variable} ${mono.variable}`;
