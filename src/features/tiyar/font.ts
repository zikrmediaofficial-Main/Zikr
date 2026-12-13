import { Scheherazade_New } from "next/font/google";

/**
 * The feed's scripture face, through the same self-hosting path the rest of the site uses:
 * next/font downloads it at build time and serves a subsetted woff2 with size-adjusted
 * fallbacks, instead of the 318 KB truetype this surface shipped first.
 */
export const scheherazade = Scheherazade_New({
  subsets: ["arabic"],
  weight: ["400"],
  display: "swap",
  variable: "--font-scheherazade-loaded",
  fallback: ["Noto Naskh Arabic", "serif"],
});
