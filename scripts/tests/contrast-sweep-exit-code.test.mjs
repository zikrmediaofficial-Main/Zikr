// A run that saves its artifact must still fail when it measured a failure.
//
// The sweep once wrote the below-floor verdict after the artifact and reachable only when no
// artifact was asked for, so every run that saved its numbers reported success while it had
// measured pages below the floor. Whether a run is green is now one exported decision, and
// these cases pin it so a change to the artifact write cannot quietly restore the old shape.

import assert from "node:assert/strict";

import { sweepExitCode } from "../contrast-pixels.mjs";

// Clean run: nothing below the floor, no unreadable page, verdict clean.
assert.equal(sweepExitCode({ failures: 0, emptyPages: [], verdict: { fail: false } }), 0, "a clean run exits 0");

// The case that shipped: an artifact was written and elements were below the floor.
assert.equal(sweepExitCode({ failures: 1, emptyPages: [], verdict: { fail: false } }), 1, "a saved artifact does not excuse a below-floor element");
assert.equal(sweepExitCode({ failures: 250, emptyPages: [], verdict: { fail: false } }), 1, "any count above zero fails the run");

// A page that rendered nothing is a broken measurement, not a pass.
assert.equal(sweepExitCode({ failures: 0, emptyPages: ["/en"], verdict: { fail: false } }), 1, "a page with no measurable text fails the run");

// An empty page is unmeasured, not a regression, when the same sweep was refused pages.
//
// On 2026-12-22 run 51105379564 took two 503s from the host and found /en/videos with zero text
// elements; nothing was below the floor. The empty page read as a measured regression, the
// rollback fired, and production lost the newest code over a page nobody had measured. The
// property pinned here: with the host already refusing pages, a page that rendered nothing is
// the refusal wearing a 200 - it fails the run with the unmeasured code and nothing rolls back.
assert.equal(
  sweepExitCode({ failures: 0, emptyPages: ["/en/videos"], unreadPages: ["/en/prophets", "/en/ramadan"], verdict: { fail: false } }),
  2,
  "an empty page while the host refused pages is unmeasured, not a regression",
);
// The same empty page on a sweep the host answered everywhere is still a broken measurement.
assert.equal(
  sweepExitCode({ failures: 0, emptyPages: ["/en/videos"], unreadPages: [], verdict: { fail: false } }),
  1,
  "an empty page on a sweep that read every other page is still a failure",
);
// A below-floor element is a measurement, so it fails whether or not pages were refused.
assert.equal(
  sweepExitCode({ failures: 3, emptyPages: ["/en/videos"], unreadPages: ["/en/prophets"], verdict: { fail: false } }),
  1,
  "a measured regression fails even when the host also refused pages",
);

// An empty page is unmeasured, not a regression, when the same sweep was refused pages.
//
// On 2026-12-22 run 51105379564 took two 503s from the host and found /en/videos with zero text
// elements; nothing was below the floor. The empty page read as a measured regression, the
// rollback fired, and production lost the newest code over a page nobody had measured. The
// property pinned here: with the host already refusing pages, a page that rendered nothing is
// the refusal wearing a 200 - it fails the run with the unmeasured code and nothing rolls back.
assert.equal(
  sweepExitCode({ failures: 0, emptyPages: ["/en/videos"], unreadPages: ["/en/prophets", "/en/ramadan"], verdict: { fail: false } }),
  2,
  "an empty page while the host refused pages is unmeasured, not a regression",
);
// The same empty page on a sweep the host answered everywhere is still a broken measurement.
assert.equal(
  sweepExitCode({ failures: 0, emptyPages: ["/en/videos"], unreadPages: [], verdict: { fail: false } }),
  1,
  "an empty page on a sweep that read every other page is still a failure",
);
// A below-floor element is a measurement, so it fails whether or not pages were refused.
assert.equal(
  sweepExitCode({ failures: 3, emptyPages: ["/en/videos"], unreadPages: ["/en/prophets"], verdict: { fail: false } }),
  1,
  "a measured regression fails even when the host also refused pages",
);

// The verdict's own reasons (too many unread pages) still fail the run, with their own code.
//
// This assertion used to read 1. It was updated on 2026-12-13 because folding "could not
// measure" into "measured, and it is worse" is what made a host refusal read as a contrast
// regression in the log. The property it protects is unchanged: an unreadable net is not green.
assert.equal(sweepExitCode({ failures: 0, emptyPages: [], verdict: { fail: true } }), 2, "an unreadable net fails the run with the unmeasured code");
assert.notEqual(sweepExitCode({ failures: 0, emptyPages: [], verdict: { fail: true } }), 0, "an unreadable net is never green");

// Defaults must not throw: an empty call is a clean run.
assert.equal(sweepExitCode(), 0, "no arguments is a clean run");

console.log("contrast sweep exit code contract passed");
