/**
 * A red contrast run must say which of three states each finding is in, and only one of them fails.
 *
 * On 2026-12-21 one deploy was rolled back because a page had no baseline, and the element behind it
 * was a false reading - the net had measured the card around a button rather than the button. So the
 * two lessons are pinned here: a first sighting is not a regression, and a low-coverage sample has no
 * ratio at all.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const gate = readFileSync("scripts/contrast-gate.mjs", "utf8");
const sweep = readFileSync("scripts/contrast-sweep.mjs", "utf8");

// First sighting: its own line, and it does not reach the failing branch.
assert.match(gate, /FIRST\s+\$\{item\.path\}: never measured before/, "a page with no reference is named FIRST");
assert.match(gate, /if \(worse\.length\) \{/, "the failing branch is gated on real regressions");
assert.match(gate, /first sighting only/, "and a run with only first sightings says so instead of failing");

// Coverage: the sweep's own 0.6 floor came out on 2026-12-21, because it refused every small badge
// silently - a 10px label in a 17px pill has its surface on 50% of the rows the measurement samples,
// and the fixture asserted one. The module's SURFACE_COVERAGE_FLOOR is what refuses a sliver, and the
// sweep must not carry a second, stricter one.
assert.ok(!/MIN_SURFACE_COVERAGE/.test(sweep), "the sweep carries no coverage floor of its own");
assert.match(sweep, /SURFACE_COVERAGE_FLOOR/, "the module's floor is the one that applies");
assert.match(sweep, /sample\.lowCoverage/, "and a sliver is still refused through it");
// The three states are still three: a refused sample must not emit a ratio, and must not fall through
// to the below-floor counts.
const unverifiedBlock = sweep.slice(sweep.indexOf("if (sample.verified === false || sample.lowCoverage)"), sweep.indexOf("seen.add(box.idx)"));
assert.ok(!/ratio:/.test(unverifiedBlock), "the refused path must not emit a ratio");
assert.match(unverifiedBlock, /return false;/, "and it must not fall through to the below-floor counts");

console.log("contrast-three-states: first sighting, below floor and could-not-measure are three names, and only the second fails");
