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

// Coverage: below the floor there is no ratio, and the element is counted separately.
assert.match(sweep, /MIN_SURFACE_COVERAGE = 0\.6/, "the coverage floor exists");
assert.match(sweep, /if \(sample\.coverage < MIN_SURFACE_COVERAGE\)/, "and it gates the measurement");
const coverageBlock = sweep.slice(sweep.indexOf("if (sample.coverage < MIN_SURFACE_COVERAGE)"), sweep.indexOf("const large = meta.fontSize"));
assert.ok(!/ratio:/.test(coverageBlock), "the low-coverage path must not emit a ratio");
assert.match(coverageBlock, /return true;/, "and it must not fall through to the below-floor counts");

console.log("contrast-three-states: first sighting, below floor and could-not-measure are three names, and only the second fails");
