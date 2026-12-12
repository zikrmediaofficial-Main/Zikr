/**
 * The install banner must never sit on the bottom tab bar.
 *
 * On 2026-12-11 it did: at 390px the banner was pinned to `bottom: 0` and covered the tab bar
 * at y=767, so the navigation was unreadable and untappable while the offer was up. The fix
 * measures the bar's own height and offsets the banner by it, and the live chrome guard checks
 * the geometry in a browser when the banner mounts.
 *
 * A browser run only sees the banner when the browser offers an install prompt, which a runner
 * usually does not, so the live check can report "never mounted" and judge nothing. This test is
 * the half that always runs: it fails if the component stops deriving its offset from the tab
 * bar, which is the exact regression that shipped.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../../src/components/layout/install-prompt.tsx", import.meta.url), "utf8");

test("the banner measures the tab bar instead of guessing it", () => {
  assert.match(
    source,
    /document\.querySelector<HTMLElement>\('\[data-mobile-nav\]'\)/,
    "install-prompt must read [data-mobile-nav] to know how tall the tab bar is",
  );
  assert.match(source, /ResizeObserver/, "the tab bar can change height (safe-area inset), so it must be observed");
});

test("the banner's bottom edge is the tab bar's height plus a gap", () => {
  assert.match(
    source,
    /bottom:\s*`calc\(\$\{tabBarHeight\}px \+ max\(0\.75rem, env\(safe-area-inset-bottom\)\)\)`/,
    "the banner must be offset by tabBarHeight; a fixed bottom: 0 is what covered the bar",
  );
});

test("the banner never pins itself to the bottom edge", () => {
  const styles = source.match(/bottom:\s*[^,\n]+/g) ?? [];
  assert.ok(styles.length > 0, "expected at least one bottom offset");
  for (const style of styles) {
    assert.doesNotMatch(style, /bottom:\s*['"]?0(px)?['"]?\s*,?$/, `found a zero bottom offset: ${style}`);
  }
});

test("the page reserves the banner's height so it does not cover the last row of content", () => {
  assert.match(source, /document\.body\.style\.paddingBottom/, "the banner must reserve space on the body while it is up");
});
