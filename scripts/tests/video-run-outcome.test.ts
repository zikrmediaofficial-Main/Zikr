/**
 * A row parked for a missing source is not a failed run.
 *
 * On 2026-12-21 one twelve-day-old quran row with no bundled recitation was claimed at 09:23Z and
 * refused with "verified human recitation audio is unavailable; TTS is never used for Quran". The
 * refusal was right and the row was recorded correctly - but it was counted as a failure, and the run
 * ended "Background jobs completed with 1 fatal failure(s)" after doing its other work. The next run
 * would have done the same, and the one after that.
 *
 * So the distinction lives in one place and is pinned here: a source gap is a skip, a source gap is
 * never re-armed, and the worker keeps using both. The wiring is asserted against the worker's own
 * source because the wiring, not the helper, is what a later edit would drop.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  countsAsRunFailure,
  shouldRearmSlot,
} from "../../src/features/videos/services/video-run-outcome";

// A source gap does not count against the run; every other stopped state does.
assert.equal(countsAsRunFailure("needs_source"), false, "needs_source is parked, not failed");
assert.equal(countsAsRunFailure("failed"), true, "a failed row still fails the run");
assert.equal(countsAsRunFailure("retry_wait"), true, "a row waiting to retry is still a failed item");
assert.equal(countsAsRunFailure(null), true, "an unclassified stop counts against the run");

// A row with no source is not re-armed: re-arming resets its attempt count and repeats the refusal.
assert.equal(shouldRearmSlot("failed"), true, "a slot that dies at the gate still gets its one re-arm");
assert.equal(shouldRearmSlot("needs_source"), false, "a row with no source is not re-armed");
assert.equal(shouldRearmSlot("retry_wait"), false, "a row already waiting is not re-armed");

// The wiring: the worker asks these two functions rather than testing the status inline.
const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
assert.match(
  worker,
  /if \(!countsAsRunFailure\(terminalStatus\)\) \{\s*\n\s*skipped \+= 1;/,
  "the worker counts a parked row as a skip",
);
assert.match(worker, /if \(shouldRearmSlot\(terminalStatus\)\) \{/, "the worker asks shouldRearmSlot");
assert.match(
  worker,
  /if \(countsAsRunFailure\(terminalStatus\)\) \{\s*\n\s*console\.error\(`\[template-video\] Failed/,
  "the worker only prints Failed for a row that counts as one",
);
assert.match(
  worker,
  /needs_source: \$\{parkedForSource\} row\(s\) parked, \$\{skippedForSource\} added by this run\./,
  "the worker prints how many rows are parked in needs_source, every run",
);
