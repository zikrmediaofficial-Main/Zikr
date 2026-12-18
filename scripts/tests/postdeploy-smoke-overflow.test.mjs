#!/usr/bin/env node
/**
 * One failure per event.
 *
 * On 2026-12-17 the post-deploy smoke recorded /settings answering 503 and, in the same sweep,
 * recorded it overflowing at 390 px, naming "SMALL.heading-ray-id" as the widest element. That
 * element exists nowhere in this repository, and /settings measures 390 against 390 on the live
 * build: the smoke was judging an error document as if it were the page, so one transient 503
 * became two reds, the second of them unfindable.
 *
 * The rule now lives in scripts/lib/smoke-overflow.mjs and this test holds it at both ends: a
 * non-200 document is not judged, and a 200 document is judged with exactly the numbers it was
 * judged with before.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { judgeOverflow } from "../lib/smoke-overflow.mjs";

// A document that is not the page is not judged, and says why.
for (const status of [503, 502, 500, 404]) {
  const verdict = judgeOverflow({ status, scrollWidth: 470, clientWidth: 390, viewport: 390 });
  assert.equal(verdict.measured, false, `a ${status} document must not be measured for layout`);
  assert.equal(verdict.failure, null, `a ${status} document must not produce a layout failure`);
  assert.match(verdict.note, new RegExp(String(status)), "the note must name the status it saw");
  assert.match(verdict.note, /not measured for overflow/, "the note must say it was not measured");
}

// The 200 path is untouched: same comparison, same numbers, same sentence.
const overflowing = judgeOverflow({ status: 200, scrollWidth: 470, clientWidth: 390, viewport: 390 });
assert.equal(overflowing.measured, true);
assert.match(
  overflowing.failure,
  /^overflows horizontally at 390px \(scrollWidth 470 > clientWidth 390\)$/,
  "the failure sentence and its numbers are the ones the smoke has always reported",
);

const clean = judgeOverflow({ status: 200, scrollWidth: 390, clientWidth: 390, viewport: 390 });
assert.equal(clean.measured, true);
assert.equal(clean.failure, null, "a page that fits is not a failure");

// One pixel of tolerance, unchanged from the inline comparison it replaced.
const withinTolerance = judgeOverflow({ status: 200, scrollWidth: 391, clientWidth: 390, viewport: 390 });
assert.equal(withinTolerance.failure, null, "a single pixel is still tolerated, as before");
const past = judgeOverflow({ status: 200, scrollWidth: 392, clientWidth: 390, viewport: 390 });
assert.ok(past.failure, "two pixels over is still a failure");

// And the smoke uses it, rather than keeping a second copy of the rule inline.
const smoke = readFileSync("scripts/postdeploy-smoke.mjs", "utf8");
assert.match(smoke, /import \{ judgeOverflow \} from "\.\/lib\/smoke-overflow\.mjs"/, "the smoke must import the rule");
assert.match(smoke, /const overflow = judgeOverflow\(\{/, "the smoke must call it for each route");
assert.match(smoke, /status: documentStatus/, "it must pass the status it actually saw");
assert.match(smoke, /if \(overflow\.failure\) \{/, "a failure must still fail the run");

console.log("post-deploy smoke overflow contract passed.");
