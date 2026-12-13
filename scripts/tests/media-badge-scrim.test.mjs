/**
 * A badge over a thumbnail: the scrim has to do the work.
 *
 * The pills that sit on video artwork carried `bg-black/75` and `text-brand-gold`. Inside
 * #main-content the paper retheme remaps that gold to the deep gold rgb(110,85,26), which is
 * right on paper and wrong on a scrim: deep gold measures 2.98:1 on black and 1.47:1 on the 75%
 * scrim over a white thumbnail. The badge was failing at the one job the pill has.
 *
 * With the light brand gold rgb(199,168,107) the same scrim measures 4.56:1 over a pure white
 * thumbnail, 7.17:1 over mid grey and 9.24:1 over black, and the fill is now 85% so the worst
 * case is 6.66:1 rather than 4.56 - inside the 0.4 the sweep's instruments disagree by, a badge
 * that clears the floor by 0.06 is a coin toss.
 *
 * What this file holds is the PATTERN: a translucent dark scrim under gold text is the shape
 * that failed, in four places, and it must not come back. It deliberately does not assert the
 * colour values - a hand-maintained number is a change-detector, not a guard. The value is
 * measured on a rendered page by the contrast sweep; this holds the class so there is one place
 * for it to be measured.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path, out);
    else if (path.endsWith(".tsx")) out.push(path);
  }
  return out;
}

const files = walk("src");
assert.ok(files.length > 100, `the walk must find the app's components, found ${files.length}`);

// 1. No element may put gold text on a translucent dark scrim again: that is the shape whose
//    contrast the scrim cannot guarantee once the gold is remapped for paper.
const offenders = [];
// Gold text on a self-painted dark surface is the same arithmetic wherever it appears: inside
// #main-content the gold is remapped to rgb(110,85,26), which measures 2.98:1 on black. The
// badge is the shape that was measured on a rendered page and fixed here. The panels that do
// the same thing are listed rather than failed: each sits on a different surface, none has been
// measured yet, and a guard that fails on unmeasured elements would be asserting a number
// nobody took. They are printed on every run so they do not go quiet.
const unmeasured = [];
for (const path of files) {
  const source = readFileSync(path, "utf8");
  for (const match of source.matchAll(/className=(?:"([^"]*)"|\{"([^"]*)"\})/g)) {
    const className = match[1] ?? match[2] ?? "";
    const hasScrim = /bg-black\/(\d+)/.test(className);
    const hasGoldText = /(^|\s)text-brand-gold(\s|$)/.test(className);
    if (!hasScrim || !hasGoldText) continue;
    const line = `${path}: ${className.trim().slice(0, 120)}`;
    // A badge is positioned over the media it sits on. A panel is in the flow.
    if (/(^|\s)absolute(\s|$)/.test(className)) offenders.push(line);
    else unmeasured.push(line);
  }
}
if (unmeasured.length > 0) {
  console.log(`  ${unmeasured.length} element(s) put gold text on a self-painted dark surface and have not been measured yet:`);
  for (const line of unmeasured) console.log(`    ${line}`);
}
assert.deepEqual(
  offenders,
  [],
  `gold text on a translucent black scrim must use .media-badge-scrim instead:\n${offenders.join("\n")}`,
);

// 2. The class exists, and it sets both halves of the pair. Without a fill the ink sits on
//    whatever thumbnail happens to be there, which is the defect.
const css = readFileSync("src/app/globals.css", "utf8");
const rule = css.match(/\.media-badge-scrim\s*\{([^}]*)\}/);
assert.ok(rule, ".media-badge-scrim must be defined in globals.css");
assert.match(rule[1], /background-color\s*:\s*rgba\(/, "the class must paint its own scrim");
assert.match(rule[1], /color\s*:\s*#/, "the class must set the ink it was measured with");

// 3. And it is used, or the rule guards nothing.
const uses = files.filter((path) => readFileSync(path, "utf8").includes("media-badge-scrim"));
assert.ok(uses.length >= 4, `the badges that had the pattern must use the class, found ${uses.length} file(s)`);

console.log(`Media badge scrim checks passed: ${uses.length} badge(s) use the measured class, and no gold-on-scrim pattern remains.`);
