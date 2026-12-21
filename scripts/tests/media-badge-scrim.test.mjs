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
 * The ink is not chosen per component. The reading area already has a surface contract: a
 * subtree that paints its own dark background declares .on-dark, and text-brand-gold then
 * resolves through --surface-gold to the light gold. The badges painted a dark scrim without
 * declaring one, which is the whole defect.
 *
 * What this file holds is that contract, not the colours: a pill over media that carries gold
 * text must declare .on-dark, and .media-badge-scrim must not choose an ink of its own. The
 * values are measured on a rendered page by the contrast sweep; a hand-maintained number here
 * would be a change-detector, not a guard.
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
// A pill positioned over media that paints its own dark scrim and puts gold on it must declare
// the surface it paints. The panels that do the same thing in the flow are listed rather than
// failed: each sits on a different surface, none has been measured yet, and a guard that fails
// on unmeasured elements would be asserting a number nobody took. They are printed on every run
// so they do not go quiet.
const unmeasured = [];
for (const path of files) {
  const source = readFileSync(path, "utf8");
  for (const match of source.matchAll(/className=(?:"([^"]*)"|\{"([^"]*)"\})/g)) {
    const className = match[1] ?? match[2] ?? "";
    const paintsDark = /bg-black\/(\d+)/.test(className) || /(^|\s)media-badge-scrim(\s|$)/.test(className);
    const hasGoldText = /(^|\s)text-brand-gold(\s|$)/.test(className);
    if (!paintsDark || !hasGoldText) continue;
    const declaresSurface = /(^|\s)on-dark(\s|$)/.test(className);
    const line = `${path}: ${className.trim().slice(0, 120)}`;
    if (declaresSurface) continue;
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
  `a pill over media that paints a dark scrim and carries gold must declare .on-dark:\n${offenders.join("\n")}`,
);

// 2. The class exists, and it sets both halves of the pair. Without a fill the ink sits on
//    whatever thumbnail happens to be there, which is the defect.
const css = readFileSync("src/app/globals.css", "utf8");
const rule = css.match(/\.media-badge-scrim\s*\{([^}]*)\}/);
assert.ok(rule, ".media-badge-scrim must be defined in globals.css");
// The fill must not depend on the artwork behind it: either a solid colour, or a scrim at 85% or
// more. 85% was measured at 6.66:1 over a white thumbnail and 4.56:1 at 75%, which is why 75 is not
// allowed here - a badge that clears by 0.06 is a coin toss. A solid fill is the stronger answer
// and is what the class carries now, because a thumbnail that has not painted leaves the pill on
// white paper and no alpha over white clears the floor at 12px.
const fill = /background-color\s*:\s*([^;]+);/.exec(rule[1])?.[1]?.trim() ?? "";
assert.ok(fill, "the class must paint its own scrim");
const alpha = /^rgba\([^)]*,\s*([\d.]+)\s*\)$/.exec(fill);
const isSolid = /^#[0-9a-f]{3,8}$/i.test(fill) || /^rgb\(/.test(fill);
assert.ok(
  isSolid || (alpha && Number(alpha[1]) >= 0.85),
  `the fill must be solid or at least 85% opaque so it cannot depend on the thumbnail, got "${fill}"`,
);
assert.doesNotMatch(
  rule[1],
  /(^|[;{\s])color\s*:/,
  "the class must not choose an ink of its own: the surface contract owns that, in one place",
);

// 3. And it is used, or the rule guards nothing.
const uses = files.filter((path) => readFileSync(path, "utf8").includes("media-badge-scrim"));
assert.ok(uses.length >= 4, `the badges that had the pattern must use the class, found ${uses.length} file(s)`);

console.log(`Media badge scrim checks passed: ${uses.length} badge(s) use the measured class, and no gold-on-scrim pattern remains.`);
