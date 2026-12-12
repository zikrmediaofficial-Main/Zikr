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

// The verdict's own reasons (too many unread pages) still fail the run.
assert.equal(sweepExitCode({ failures: 0, emptyPages: [], verdict: { fail: true } }), 1, "an unreadable net fails the run");

// Defaults must not throw: an empty call is a clean run.
assert.equal(sweepExitCode(), 0, "no arguments is a clean run");

console.log("contrast sweep exit code contract passed");
