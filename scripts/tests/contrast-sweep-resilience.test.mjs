// A page that navigates under the sweep crashed it twice on 2026-12-11 and took the whole
// deploy down with it: the artifact was never written, the net read "cannot vouch", and the
// public Worker rolled back for a flake. A gate that fails on a flake gets disabled by
// whoever is in a hurry, so the rule is: record the page, name it, and fail only when the
// silence is large enough to matter or lands on a page that measured clean before.

import assert from "node:assert/strict";

import { sweepVerdict } from "../contrast-pixels.mjs";

const asked = ["/", "/en", "/en/quran", "/en/sections", "/en/videos", "/quran", "/sections", "/videos", "/kids", "/hadith"];

// One page that navigated under the sweep: named, recorded, and the run stays green.
const oneFlake = sweepVerdict({ askedPages: asked, unmeasured: [{ path: "/ramadan", error: "Execution context was destroyed" }], baselinePages: {} });
assert.equal(oneFlake.fail, false, "a single unreadable page must not fail the run on its own");
assert.deepEqual(oneFlake.unmeasured, ["/ramadan"], "the unreadable page must be named in the verdict");

// A quarter of the pages unread is the net losing sight of the site, not a flake.
const quarter = sweepVerdict({ askedPages: asked, unmeasured: asked.slice(0, 3).map((path) => ({ path })), baselinePages: {} });
assert.equal(quarter.fail, true, "losing a quarter of the pages must fail the run");
assert.match(quarter.reasons.join(" "), /above the \d+-page tolerance/, "the reason must say the tolerance was passed");

// The tenth-of-the-pages boundary: ten pages tolerate one, eleven tolerate one, two is over.
const ten = sweepVerdict({ askedPages: asked, unmeasured: [{ path: "/ramadan" }, { path: "/kids" }], baselinePages: {} });
assert.equal(ten.fail, true, "two unreadable pages out of ten is above the tenth-page tolerance");

// A page that measured clean in the baseline cannot be read now: that silence is not a flake.
const cleanBefore = { "/en/quran": [{ label: "a", ratio: 7.1 }], floor: 4.5 };
const lostClean = sweepVerdict({ askedPages: asked, unmeasured: [{ path: "/en/quran" }], baselinePages: cleanBefore });
assert.equal(lostClean.fail, true, "a page that measured clean before and cannot be read now must fail");
assert.match(lostClean.reasons.join(" "), /measured clean in the baseline/, "the reason must name the baseline page");

// A page that was already known to be below floor is not a page the net has lost.
const dirtyBefore = { "/en/sections": [{ label: "a", ratio: 2.1 }], floor: 4.5 };
const lostDirty = sweepVerdict({ askedPages: asked, unmeasured: [{ path: "/en/sections" }], baselinePages: dirtyBefore });
assert.equal(lostDirty.fail, false, "a page already known to be below floor must not fail again for being unread");

console.log("contrast-sweep-resilience: one flake is named and green, a quarter unread is red, a clean baseline page unread is red");

// The deploy net compares two sweeps measured in a runner: the build that just shipped and the
// sweep the last successful deploy recorded of its own build. The converter must carry an
// unread page as unmeasured, never as a baseline of zero, or every later run on that page
// passes against nothing.
const { execFileSync } = await import("node:child_process");
const { mkdtempSync, writeFileSync, readFileSync } = await import("node:fs");
const { tmpdir } = await import("node:os");
const { join } = await import("node:path");
const dir = mkdtempSync(join(tmpdir(), "contrast-baseline-"));
const sweepPath = join(dir, "sweep.json");
const baselinePath = join(dir, "baseline.json");
writeFileSync(
  sweepPath,
  JSON.stringify({
    floor: 4.5,
    pages: [
      { path: "/", elements: 192, below: 8, axeBelow: 22 },
      { path: "/en", elements: 0, below: 0, unmeasured: true, error: "navigation" },
    ],
    unmeasured: [{ path: "/en", error: "navigation" }],
  }),
);
execFileSync(process.execPath, ["scripts/contrast-baseline-from-sweep.mjs", "--in", sweepPath, "--out", baselinePath]);
const converted = JSON.parse(readFileSync(baselinePath, "utf8"));
assert.deepEqual(converted.pages, { "/": 8 }, "only measured pages become baseline rows");
assert.deepEqual(converted.elements, { "/": 192 });
assert.deepEqual(converted.axe, { "/": 22 });
assert.deepEqual(converted.unmeasured.map((entry) => entry.path), ["/en"], "an unread page stays unmeasured, never a zero baseline");
assert.equal(converted.unmeasured.length, 1, "an unread page listed twice is recorded once");

console.log("contrast-baseline: measured pages carry over, unread pages stay unmeasured");
