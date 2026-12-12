/**
 * Tailwind preset: token-backed colours (values in src/theme/globals.css) and the three type families
 * (src/theme/fonts.ts). Never hard-code hex in components, except the fixed venue palette in src/lib/venues.ts.
 */
import type { Config } from "tailwindcss";

const hsl = (v: string) => `hsl(var(--${v}) / <alpha-value>)`;

const preset: Partial<Config> = {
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
          1: hsl("chart-1"), 2: hsl("chart-2"), 3: hsl("chart-3"), 4: hsl("chart-4"),
          5: hsl("chart-5"), 6: hsl("chart-6"), 7: hsl("chart-7"), 8: hsl("chart-8"),
        },
        ink: { DEFAULT: "var(--ink)", 2: "var(--ink-2)", 3: "var(--ink-3)" },
        rule: { DEFAULT: "var(--rule)", strong: "var(--rule-strong)" },
        paper: "var(--paper)",
        "accent-fade": "var(--accent-fade)",
        "accent-line": "var(--accent-line)",
        green: "var(--green)",
        "green-bg": "var(--green-bg)",
        red: "var(--red)",
        "red-bg": "var(--red-bg)",
        faint: "var(--faint)",
        warn: "var(--warn)",
        "warn-bg": "var(--warn-bg)",
      },
      borderRadius: {
        lg: "4px",
        md: "3px",
        sm: "2px",
        tile: "0px",
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      boxShadow: {
        tile: "none",
        lift: "none",
      },
      maxWidth: {
        page: "1200px",
      },
      keyframes: {
        shimmer: { "0%": { backgroundPosition: "-200% 0" }, "100%": { backgroundPosition: "200% 0" } },
      },
      animation: { shimmer: "shimmer 1.6s infinite" },
    },
  },
};

export default preset;
