import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The page and the tab bar clear each other by growing together.
 *
 * The shell's bottom padding is calc(5rem + env(safe-area-inset-bottom)) and the bar's own
 * inner grid is pb-[max(0.5rem, env(safe-area-inset-bottom))]. Both sides grow by the inset,
 * so on a phone with a 34px home-indicator area the padding goes 80px → 114px and the bar
 * 77px → 103px, and the clearance between the last content and the bar rises from 3px to
 * 11px instead of going negative.
 *
 * Measured on the live site at 390x844 at maximum scroll: /mushaf/1, /quran, /adhkar and
 * /prayer-times all report padding minus bar height = 3px, and 11px with the inset applied.
 *
 * The rule is the pair, not the value: 5rem is a design choice and may change, but if one
 * side stops accounting for the safe area the pair breaks and the last row on every page
 * ends up under the bar on the device most readers are holding. This asserts the pair.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SHELL = readFileSync(join(root, "src/components/layout/shell-frame.tsx"), "utf8");
const NAV = readFileSync(join(root, "src/components/layout/mobile-nav.tsx"), "utf8");

// A bottom-padding utility that grows with the safe-area inset, whatever its value.
const SAFE_BOTTOM_PADDING = /pb-\[[^\]]*env\(\s*safe-area-inset-bottom\s*\)[^\]]*\]/;

assert.match(
  SHELL,
  SAFE_BOTTOM_PADDING,
  "the shell frame no longer gives the page a bottom padding that grows with env(safe-area-inset-bottom) — " +
    "the last row on every page will sit under the tab bar on a phone with a home indicator",
);

assert.match(
  NAV,
  SAFE_BOTTOM_PADDING,
  "the tab bar no longer gives itself a bottom padding that grows with env(safe-area-inset-bottom) — " +
    "it will cover the page's last row on a phone with a home indicator",
);

// The bar must be the fixed element the shell is clearing; if it stops being fixed the
// padding above is no longer the thing that keeps content clear of it.
assert.match(
  NAV,
  /className="fixed inset-x-0 bottom-0[^"]*lg:hidden"/,
  "the mobile nav is no longer a fixed bottom bar hidden on desktop — the shell's bottom padding " +
    "was sized against it, so this pairing needs re-checking rather than silently passing",
);

console.log("safe-area-pair: ok (shell padding and tab bar padding both grow with the safe-area inset)");
