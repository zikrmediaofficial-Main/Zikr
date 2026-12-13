// A page that navigates under the sweep crashed it twice on 2026-12-11 and took the whole
// deploy down with it: the artifact was never written, the net read "cannot vouch", and the
// public Worker rolled back for a flake. A gate that fails on a flake gets disabled by
// whoever is in a hurry, so the rule is: record the page, name it, and fail only when the
// silence is large enough to matter or lands on a page that measured clean before.

import assert from "node:assert/strict";

import { isHtmlDocument, sweepExitCode, sweepOutcome, sweepVerdict } from "../contrast-pixels.mjs";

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

// A route that is not a document is not a page that got worse. /llms.txt is text/plain by
// design, and measuring it failed a pull-request job on 2026-12-12 with "no measurable text".
assert.equal(isHtmlDocument("text/html; charset=utf-8"), true, "an HTML document must be measured");
assert.equal(isHtmlDocument("text/plain; charset=utf-8"), false, "text/plain must not be measured as a page");
assert.equal(isHtmlDocument("application/json"), false, "JSON must not be measured as a page");
assert.equal(isHtmlDocument("application/xhtml+xml"), true, "an XHTML document must be measured");
assert.equal(isHtmlDocument(null), true, "a response with no content type must be measured, not skipped");
assert.equal(isHtmlDocument(""), true, "an empty content type must be measured, not skipped");
assert.equal(isHtmlDocument("application/octet-stream"), true, "an unrecognised content type must be measured, not skipped");

console.log("contrast-sweep-resilience: one flake is named and green, a quarter unread is red, a clean baseline page unread is red, a non-HTML route is skipped rather than failed");

// Three outcomes, not two. A run that could not read the pages and a run that read them and
// found them wrong are different answers, and on 2026-12-13 the log gave the first one the
// second one's word: "FAILED: 13 of 18 pages could not be read", next to a contrast gate that
// had nothing to compare. The verdict is now its own state, and it still fails closed.
const silence = sweepVerdict({ askedPages: asked, unmeasured: asked.slice(0, 5).map((path) => ({ path })), baselinePages: {} });
assert.equal(sweepOutcome({ verdict: silence }), "unmeasured", "pages the host refused are a measurement that did not happen");
assert.equal(sweepExitCode({ verdict: silence }), 2, "unmeasured has its own exit code");
assert.notEqual(sweepExitCode({ verdict: silence }), 0, "unmeasured still fails closed");

// A page that rendered nothing, or an element below the floor, is a measurement that happened.
assert.equal(sweepOutcome({ verdict: silence, failures: 3 }), "fail", "an element below the floor outranks the silence");
assert.equal(sweepExitCode({ verdict: silence, failures: 3 }), 1, "a real finding exits 1, not 2");
assert.equal(sweepOutcome({ verdict: null, emptyPages: ["/kids"] }), "fail", "a page that rendered nothing is a failure");
assert.equal(sweepExitCode({ emptyPages: ["/kids"] }), 1);

// And a clean run is still clean.
assert.equal(sweepOutcome({ verdict: { fail: false, reasons: [] } }), "pass");
assert.equal(sweepExitCode({ verdict: { fail: false, reasons: [] } }), 0);
assert.equal(sweepExitCode({}), 0, "no verdict and nothing measured is the old zero case, unchanged");

console.log("contrast-sweep-resilience: ok");
