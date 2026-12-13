/**
 * Two things the contrast sweep could not do, and what holds them now.
 *
 * 1. It photographed pages that had not finished loading. The same /videos header measured
 *    6.87:1, then 3.06:1, then 2.8:1 across three captures on bytes no branch had changed - a
 *    header over a grid of thumbnails that load asynchronously. The camera now waits for fonts
 *    and the viewport images, and a page that does not settle inside the budget is not measured
 *    at all rather than measured wrong.
 *
 * 2. A delta could not say what it measured against. "6.87 -> 3.06" is a number to guess at;
 *    "6.87 on rgb(19,14,7) -> 3.06 on rgb(40,40,40)" says the backdrop moved, which is a
 *    different finding from the text getting darker.
 *
 * The verdict and the wording are functions, so they are tested as functions. The sweep's use of
 * them is asserted at the end, because a helper nothing calls guards nothing.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describeDelta, settleVerdict } from "../../scripts/contrast-instruments.mjs";
import { compareElements } from "../../scripts/contrast-elements.mjs";

// 1. The camera may not go off while the page is still arriving.
assert.equal(
  settleVerdict({ fontsLoaded: false, pendingImages: 0, waitedMs: 8_000, timeoutMs: 8_000 }).settled,
  false,
  "a page whose fonts have not loaded is not settled",
);
assert.match(
  settleVerdict({ fontsLoaded: false, pendingImages: 0, waitedMs: 8_000, timeoutMs: 8_000 }).reason,
  /fonts/,
  "the reason must name fonts, not just say the page was not ready",
);
assert.equal(
  settleVerdict({ fontsLoaded: true, pendingImages: 2, waitedMs: 8_000, timeoutMs: 8_000 }).settled,
  false,
  "a viewport image still loading is not settled",
);
assert.match(
  settleVerdict({ fontsLoaded: true, pendingImages: 2, waitedMs: 8_000, timeoutMs: 8_000 }).reason,
  /2 image\(s\)/,
  "the reason must say how many images were still loading",
);
assert.equal(
  settleVerdict({ fontsLoaded: true, pendingImages: 0, waitedMs: 320, timeoutMs: 8_000 }).settled,
  true,
  "fonts loaded and no image pending is settled",
);
assert.equal(
  settleVerdict({ fontsLoaded: true, pendingImages: 0, brokenImages: 3, waitedMs: 320, timeoutMs: 8_000 }).settled,
  true,
  "a broken image is complete and cannot change again, so it must not hold the camera",
);
assert.match(
  settleVerdict({ fontsLoaded: true, pendingImages: 0, brokenImages: 3, waitedMs: 320, timeoutMs: 8_000 }).reason,
  /3 broken image\(s\) ignored/,
  "ignoring broken images must be said, not silent",
);

// 2. A delta names the surface it was measured against, on both sides when both are known.
assert.equal(
  describeDelta({ key: "h|title", before: 6.87, after: 3.06, backdrop: [40, 40, 40], backdropBefore: [19, 14, 7] }),
  '"h|title" 6.87 on rgb(19,14,7) -> 3.06 on rgb(40,40,40)',
  "both backdrops must be named when both are recorded",
);
assert.equal(
  describeDelta({ key: "h|title", before: 6.87, after: 3.06, backdrop: [40, 40, 40] }),
  '"h|title" 6.87 -> 3.06 on rgb(40,40,40)',
  "a baseline with no backdrop still names the one measured now",
);
assert.match(
  describeDelta({ key: "h|title", before: 6.87, after: 3.06 }),
  /backdrop not recorded/,
  "a missing backdrop is named as missing, never omitted",
);
assert.match(
  describeDelta({ key: "h|title", before: 6.87, after: 3.06, backdrop: ["x", 1, 2] }),
  /backdrop not recorded/,
  "a malformed backdrop is missing data, not a colour",
);

// 3. The comparison carries the backdrop through, so the gate can print it.
const before = [{ key: "h|title", ratio: 6.87, threshold: 4.5, bg: [19, 14, 7] }];
const after = [{ key: "h|title", ratio: 3.06, threshold: 4.5, bg: [40, 40, 40] }];
const judged = compareElements({ before, after });
assert.equal(judged.mode, "elements", "two measured renders of the same key must be judged element by element");
assert.equal(judged.regressions.length, 1, "6.87 -> 3.06 is a regression on that element");
assert.deepEqual(judged.regressions[0].backdrop, [40, 40, 40], "the regression must carry the surface measured now");
assert.deepEqual(judged.regressions[0].backdropBefore, [19, 14, 7], "the regression must carry the surface measured before");
assert.match(
  describeDelta(judged.regressions[0]),
  /6.87 on rgb\(19,14,7\) -> 3.06 on rgb\(40,40,40\)/,
  "the gate's line for that regression names both surfaces",
);

// A baseline written before this change has no backdrop. The comparison must still work and the
// line must say the old surface is unknown rather than inventing one.
const oldBaseline = compareElements({
  before: [{ key: "h|title", ratio: 6.87, threshold: 4.5 }],
  after: [{ key: "h|title", ratio: 3.06, threshold: 4.5, bg: [40, 40, 40] }],
});
assert.equal(oldBaseline.regressions.length, 1, "an old baseline must still produce the regression");
assert.equal(oldBaseline.regressions[0].backdropBefore, null, "an old baseline has no backdrop to carry");
assert.match(
  describeDelta(oldBaseline.regressions[0]),
  /6\.87 -> 3\.06 on rgb\(40,40,40\)/,
  "the line still names the surface measured now",
);

// 4. A key that matches more than one element is paired by occurrence, in document order.
//    /videos carries one "داخل ذِكر" badge per card under the same section heading, so five
//    elements shared one key and the first version kept the last of them: a header was paired
//    with whichever badge happened to be last, and the delta named a key five times over.
// The values differ per occurrence on purpose: three identical readings cannot tell a
// positional pairing from a last-wins one, and a test that cannot fail is not a guard.
const collidedBefore = [
  { key: "A|b", ratio: 6.87, threshold: 4.5, bg: [255, 255, 255] },
  { key: "A|b", ratio: 6.87, threshold: 4.5, bg: [255, 255, 255] },
  { key: "A|b", ratio: 3.0, threshold: 4.5, bg: [0, 0, 0] },
];
const collidedAfter = [
  { key: "A|b", ratio: 6.9, threshold: 4.5, bg: [255, 255, 255] },
  { key: "A|b", ratio: 3.06, threshold: 4.5, bg: [0, 0, 0] },
  { key: "A|b", ratio: 3.06, threshold: 4.5, bg: [0, 0, 0] },
];
const paired = compareElements({ before: collidedBefore, after: collidedAfter });
assert.equal(paired.mode, "elements", "collided keys are still judged element by element");
assert.deepEqual(paired.collided, ["A|b"], "the comparison must report that the key matches more than one element");
assert.equal(paired.regressions.length, 1, "only the occurrence that fell is a regression");
assert.deepEqual(paired.regressions.map((item) => item.occurrence), [1], "occurrences are paired in document order, first with first");
assert.equal(paired.regressions[0].before, 6.87, "the falling occurrence must be compared with its own prior value, not a sibling's");
assert.equal(
  describeDelta(paired.regressions[0]),
  '"A|b#1" 6.87 on rgb(255,255,255) -> 3.06 on rgb(0,0,0)',
  "the line names the occurrence, so five badges are five lines rather than one repeated",
);
// The first occurrence held: it was 6.87 and it is 6.9. It must not be dragged down by its
// neighbours, which is what last-wins did.
assert.equal(
  paired.regressions.some((item) => item.occurrence === 0),
  false,
  "an occurrence that held must not be reported as a regression because a sibling fell",
);

// A page where every key is unique reports no collision, so "positional" is only said when true.
const unique = compareElements({
  before: [{ key: "x|y", ratio: 6.0, threshold: 4.5 }],
  after: [{ key: "x|y", ratio: 6.0, threshold: 4.5 }],
});
assert.deepEqual(unique.collided, [], "a page with unique keys reports no positional pairing");

// 5. The sweep and the gate actually use them. A helper nothing calls guards nothing.
const sweep = readFileSync("scripts/contrast-sweep.mjs", "utf8");
assert.match(sweep, /import \{[^}]*settleVerdict[^}]*\} from "\.\/contrast-instruments\.mjs"/, "the sweep must import the settle verdict");
assert.match(sweep, /await settle\(\);/, "the sweep must wait for the page to settle before it measures");
assert.match(sweep, /unsettled\.unsettled = true/, "an unsettled page must be marked so it is recorded as unmeasured, not measured");
assert.ok(sweep.indexOf("await settle();") < sweep.indexOf("const record = (box, meta, slice)"), "the settle must happen before any element is recorded");

const gate = readFileSync("scripts/contrast-gate.mjs", "utf8");
assert.match(gate, /\.map\(describeDelta\)/, "the gate's delta lines must go through describeDelta");
assert.match(gate, /positional \$\{page\.path\}/, "the gate must say when a page's pairing is positional");
assert.match(gate, /OFF: \$\{countOnly\.length\}/, "a page judged by count alone must be reported as off, not passed as green");

const writer = readFileSync("scripts/write-contrast-baseline.mjs", "utf8");
assert.match(writer, /\.\.\.\(Array\.isArray\(bg\) \? \{ bg \} : \{\}\)/, "the baseline must keep the backdrop for the next comparison");

console.log("Contrast settle and backdrop checks passed: a page is not photographed before it settles, and every delta names the surface it was measured against.");
