/**
 * The install banner must never sit on the bottom tab bar.
 *
 * It did, twice. On 2026-12-11 it was pinned to `bottom: 0` and covered the bar at y=767 on a
 * 390px viewport. The fix measured the bar by searching the DOM for `[data-mobile-nav]` for two
 * seconds after the banner appeared and then settled for whatever it had found, which is zero if
 * the bar had not mounted yet. On 2026-12-13 the owner's screen recording showed the banner over
 * the bar again on /videos: the offer arrives before a slow chunk finishes hydrating, the search
 * window closes with nothing in it, and the banner is back on the bottom edge.
 *
 * So the height is no longer searched for. The bar publishes its own height as a custom property
 * the moment it exists, and the banner reads that property in CSS. There is no window to miss and
 * nothing to re-measure: when the bar appears, or grows for a safe-area inset, the property
 * changes and the banner moves.
 *
 * The live chrome guard measures the geometry in a browser, but only when the browser offers an
 * install prompt, which a runner usually does not. These assertions are the half that always runs,
 * and they fail in both directions: a return to the DOM search fails, and so does dropping the
 * publish from the bar.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const banner = readFileSync(new URL("../../src/components/layout/install-prompt.tsx", import.meta.url), "utf8");
const nav = readFileSync(new URL("../../src/components/layout/mobile-nav.tsx", import.meta.url), "utf8");

test("the tab bar publishes its own height", () => {
  assert.match(
    nav,
    /setProperty\(\s*["']--zikr-mobile-nav-h["']/,
    "mobile-nav must publish --zikr-mobile-nav-h so fixed elements can sit above it",
  );
  assert.match(nav, /ResizeObserver/, "the bar grows with the safe-area inset, so its height must be observed");
  assert.match(
    nav,
    /removeProperty\(\s*["']--zikr-mobile-nav-h["']\s*\)/,
    "the property must not outlive the bar: it is route-dependent",
  );
});

test("the banner reads the published height instead of searching the DOM", () => {
  assert.match(
    banner,
    /var\(--zikr-mobile-nav-h,\s*0px\)/,
    "the banner's offset must come from the published property",
  );
  assert.doesNotMatch(
    banner,
    /querySelector[^\n]*data-mobile-nav/,
    "the banner must not search for the tab bar: a search that runs before the bar mounts settles for zero",
  );
});

test("the banner's bottom edge clears the bar and a gap", () => {
  assert.match(
    banner,
    /bottom:\s*["'`]calc\(var\(--zikr-mobile-nav-h,\s*0px\)\s*\+\s*max\(0\.75rem,\s*env\(safe-area-inset-bottom\)\)\)["'`]/,
    "the banner must be offset by the bar's height plus a gap",
  );
  const styles = banner.match(/bottom:\s*[^,\n]+/g) ?? [];
  assert.ok(styles.length > 0, "expected at least one bottom offset");
  for (const style of styles) {
    assert.doesNotMatch(style, /bottom:\s*["'`]?0(px)?["'`]?\s*,?$/, `found a zero bottom offset: ${style}`);
  }
});

test("the page reserves the banner's height so it does not cover the last row of content", () => {
  assert.match(banner, /document\.body\.style\.paddingBottom/, "the banner must reserve space on the body while it is up");
  assert.match(
    banner,
    /paddingBottom\s*=\s*["'`]calc\(5\.5rem \+ var\(--zikr-mobile-nav-h/,
    "the reserved space must include the bar's published height",
  );
});
