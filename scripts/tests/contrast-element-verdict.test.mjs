// A page is judged element by element, not by its total.
//
// On 2026-12-13 the count rule failed two unrelated branches on the same two pages with the
// same deltas, down to the element counts: #223 (bidi figures) and #249 (titles), both "/"
// 7 -> 9 and "/en" 8 -> 9, 192 -> 187 and 191 -> 186. Two branches that share no file cannot
// cause the same change, so the total was following the element set the preview rendered.
// These cases pin the rule that replaces it, including the cases where it must refuse to judge.

import assert from "node:assert/strict";

import { compareElements, DEFAULT_TOLERANCE } from "../contrast-elements.mjs";

const el = (key, ratio, threshold = 4.5) => ({ key, ratio, threshold });

// The #223 / #249 signature: two elements crossed the floor during the build, each by less than
// the two instruments disagree on identical text. That is the instruments, not the change.
{
  // The two that cross were above the floor in the baseline, which is why the baseline records
  // every element it measured and not only the failing ones.
  const before = [
    el("hero|title", 3.10),
    el("nav|home", 3.90),
    el("nav|about", 4.10),
    el("main|body", 2.50),
    el("main|lede", 4.50),
    el("footer|note", 4.50),
  ];
  const after = [
    el("hero|title", 3.10),
    el("nav|home", 3.90),
    el("nav|about", 4.10),
    el("main|body", 2.50),
    el("main|lede", 4.32), // was above the floor, crossed by 0.18
    el("footer|note", 4.38), // was above the floor, crossed by 0.12
  ];
  const verdict = compareElements({ before, after });
  assert.equal(verdict.mode, "elements", "a baseline with ratios is judged by element");
  assert.equal(verdict.regressions.length, 0, "a crossing inside the tolerance is not a regression");
  assert.equal(verdict.contested.length, 2, "both crossings are named as contested");
  assert.equal(verdict.contested[0].key, "main|lede", "the contested element is named");
}

// The same two elements, this time crossing by more than the instruments can explain.
{
  const before = [el("hero|title", 3.10), el("main|lede", 4.40)];
  const after = [el("hero|title", 3.10), el("main|lede", 3.05)];
  const verdict = compareElements({ before, after });
  assert.equal(verdict.regressions.length, 1, "a real crossing is a regression");
  assert.equal(verdict.regressions[0].key, "main|lede");
  assert.equal(verdict.contested.length, 0);
}

// Failing before and failing now: the page total moving is not this element getting worse, and
// it must not be counted as one just because the total did.
{
  const before = [el("hero|title", 3.10), el("nav|home", 3.90)];
  const after = [el("hero|title", 3.10), el("nav|home", 3.90), el("main|lede", 3.20)];
  const verdict = compareElements({ before, after });
  assert.equal(verdict.regressions.length, 0, "an unchanged failure is not a regression");
  assert.equal(verdict.addedFailing.length, 1, "a failure the baseline never measured is named");
  assert.equal(verdict.addedFailing[0], "main|lede");
}

// An element that was already below the floor and got materially darker is a regression even
// though the page's total did not move at all.
{
  const before = [el("hero|title", 4.20)];
  const after = [el("hero|title", 2.90)];
  const verdict = compareElements({ before, after });
  assert.equal(verdict.regressions.length, 1, "a failure that worsens is a regression");
  assert.equal(verdict.regressions[0].before, 4.2);
  assert.equal(verdict.regressions[0].after, 2.9);
}

// A baseline failure that is gone is reported, not failed.
{
  const verdict = compareElements({ before: [el("a|one", 3.0), el("b|two", 3.0)], after: [el("a|one", 3.0)] });
  assert.equal(verdict.regressions.length, 0);
  assert.deepEqual(verdict.settled, ["b|two"], "the vanished failure is named as settled");
}

// Every gap falls back to the count rule. A guard that cannot judge must not pass by omission.
{
  assert.equal(compareElements({}).mode, "count", "no data at all is not a pass");
  assert.equal(compareElements({ before: [], after: [el("a|one", 3)] }).mode, "count", "an empty baseline is not a pass");
  assert.equal(compareElements({ before: [el("a|one", 3)], after: [] }).mode, "count", "an empty preview is not a pass");
  assert.equal(compareElements({ before: [{ ratio: 3 }], after: [el("a|one", 3)] }).mode, "count", "a baseline row without a key is not a pass");
  assert.equal(compareElements({ before: [el("a|one", 3)], after: [{ key: "a|one" }] }).mode, "count", "a preview row without a ratio is not a pass");
  assert.equal(compareElements({ before: [el("a|one", Number.NaN)], after: [el("a|one", 3)] }).mode, "count", "a non-finite ratio is not a pass");
}

// The tolerance is the measured disagreement between the two instruments, and it stays under
// what was observed (0.35-0.39), so it never waves through a change larger than the noise.
assert.equal(DEFAULT_TOLERANCE, 0.25, "the tolerance stays under the measured disagreement");
assert.ok(DEFAULT_TOLERANCE < 0.35, "a tolerance at or above the noise would absorb real changes");

console.log("contrast element verdict contract passed");
