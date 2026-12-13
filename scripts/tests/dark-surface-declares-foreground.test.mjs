import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A surface that owns its text declares which foreground it wants.
 *
 * The detail hero is a dark green band at the top of every detail page. It was not
 * declaring a foreground, so gold-as-type fell through from the light surface and the
 * page title rendered rgb(116,85,26) on rgb(14,75,69): 1.45:1, a title that is
 * effectively invisible. Fixing the one hero would leave the next dark band free to
 * make the same mistake, so this asserts the rule: every dark surface we ship declares
 * a gold that actually passes on it.
 *
 * The pair is read out of the CSS and measured here, so a future palette change cannot
 * quietly reintroduce a failing combination.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const CSS = readFileSync(join(root, "src/app/globals.css"), "utf8");

/** The dark surfaces that render gold type inside #main-content. */
const DARK_SURFACES = [
  { name: "the .on-dark panel", selector: "#main-content .on-dark", background: [14, 75, 69] },
  { name: "the detail hero", selector: "#main-content header.hero-dark", background: [14, 75, 69] },
];

/** Every declaration block for a selector, joined: a surface may be declared in parts. */
function block(selector) {
  const rules = [];
  let from = 0;
  for (;;) {
    const at = CSS.indexOf(selector + " {", from);
    if (at === -1) break;
    const open = CSS.indexOf("{", at);
    const close = CSS.indexOf("}", open);
    rules.push(CSS.slice(open + 1, close));
    from = close;
  }
  return rules.length ? rules.join("\n") : null;
}

function channel(value) {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance([r, g, b]) {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

const failures = [];
for (const surface of DARK_SURFACES) {
  const rules = block(surface.selector);
  if (rules === null) {
    failures.push(surface.name + ": no rule found, so it declares nothing");
    continue;
  }
  const declared = /--surface-gold:\s*([\d]+),\s*([\d]+),\s*([\d]+)/.exec(rules);
  if (!declared) {
    failures.push(surface.name + ": does not declare --surface-gold");
    continue;
  }
  const gold = [Number(declared[1]), Number(declared[2]), Number(declared[3])];
  const ratio = contrast(gold, surface.background);
  if (ratio < 4.5) {
    failures.push(
      surface.name +
        ": --surface-gold rgb(" +
        gold.join(",") +
        ") is " +
        ratio.toFixed(2) +
        ":1 on its own background, below the 4.5:1 floor small type needs",
    );
  }
}

assert.deepEqual(
  failures,
  [],
  "a dark surface does not own its foreground:\n  " + failures.join("\n  "),
);

console.log("dark-surface-declares-foreground: ok (" + DARK_SURFACES.length + " dark surfaces declare a passing gold)");
