import type { Config } from "tailwindcss";
import preset from "./src/theme/tailwind-preset";

export default {
  presets: [preset],
  content: ["./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
} satisfies Config;
