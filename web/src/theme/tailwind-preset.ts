/**
 * Tailwind preset — token names ported from BasisPoint packages/theme so
 * components move between the two apps unchanged. Values live in
 * src/theme/globals.css (light-first here; `.dark` is the optional variant).
 * Never hard-code hex in components: use these token-backed colours.
 */
import type { Config } from "tailwindcss";

// `<alpha-value>` so opacity modifiers (`bg-primary/15`) work on every token.
const hsl = (v: string) => `hsl(var(--${v}) / <alpha-value>)`;

const preset: Partial<Config> = {
  darkMode: ["class"],
  theme: {
    extend: {
      colors: {
        border: hsl("border"),
        input: hsl("input"),
        ring: hsl("ring"),
        background: hsl("background"),
        foreground: hsl("foreground"),
        primary: { DEFAULT: hsl("primary"), foreground: hsl("primary-foreground") },
        secondary: { DEFAULT: hsl("secondary"), foreground: hsl("secondary-foreground") },
        muted: { DEFAULT: hsl("muted"), foreground: hsl("muted-foreground") },
        accent: { DEFAULT: hsl("accent"), foreground: hsl("accent-foreground") },
        destructive: { DEFAULT: hsl("destructive"), foreground: hsl("destructive-foreground") },
        card: { DEFAULT: hsl("card"), foreground: hsl("card-foreground") },
        popover: { DEFAULT: hsl("popover"), foreground: hsl("popover-foreground") },
        chart: {
          positive: hsl("chart-positive"),
          negative: hsl("chart-negative"),
          neutral: hsl("chart-neutral"),
          1: hsl("chart-1"),
          2: hsl("chart-2"),
          3: hsl("chart-3"),
          4: hsl("chart-4"),
          5: hsl("chart-5"),
          6: hsl("chart-6"),
          7: hsl("chart-7"),
          8: hsl("chart-8"),
        },
        "accent-fade": "var(--accent-fade)",
        "accent-line": "var(--accent-line)",
        green: "var(--green)",
        "green-bg": "var(--green-bg)",
        red: "var(--red)",
        "red-bg": "var(--red-bg)",
        faint: "var(--faint)",
        warn: "var(--warn)",
        "warn-bg": "var(--warn-bg)",
        sol: { purple: "var(--sol-purple)", green: "var(--sol-green)", teal: "var(--sol-teal)" },
      },
      backgroundImage: {
        "sol-grad": "var(--sol-grad)",
        "sol-grad-soft": "var(--sol-grad-soft)",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        tile: "var(--tile-radius)",
      },
      fontFamily: {
        sans: ["Helvetica Neue", "Helvetica", "Arial", "sans-serif"],
        // One typeface throughout: numbers use the same family with tabular figures (`.num`).
        mono: ["Helvetica Neue", "Helvetica", "Arial", "sans-serif"],
      },
      boxShadow: {
        tile: "0 1px 2px rgb(16 24 40 / 0.04), 0 1px 3px rgb(16 24 40 / 0.06)",
        lift: "0 8px 24px -8px rgb(16 24 40 / 0.12)",
      },
      keyframes: {
        shimmer: { "0%": { backgroundPosition: "-200% 0" }, "100%": { backgroundPosition: "200% 0" } },
      },
      animation: { shimmer: "shimmer 1.6s infinite" },
    },
  },
};

export default preset;
