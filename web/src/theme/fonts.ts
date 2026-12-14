/**
 * One family for every piece of text (plans/type-spec.md, revised 14 Dec): Newsreader, a variable serif with an
 * optical-size axis. Headings, body, nav, tables, figures, chart ticks and addresses all use it; figures in data
 * use lining tabular numerals (globals.css). Self-hosted by next/font at build time: no runtime requests to Google.
 */
import { Newsreader } from "next/font/google";

export const display = Newsreader({
  subsets: ["latin"],
  axes: ["opsz"],
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});

export const fontVars = display.variable;
