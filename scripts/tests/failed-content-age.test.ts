import assert from "node:assert/strict";

import { failedRowsOverAge } from "../jobs/publish-stall-guard";

// The one rung that turns a green run red: a refused publish that has stopped being news.
//
// A refused row is not a stall, so the guard files its own issue and stays green while the issue does
// the work. What it must not do is stay green for ever: a film that has been refused for a day inside a
// green pipeline is the same silence this guard exists to break.
const NOW = Date.parse("2026-12-31T19:00:00Z");
const row = (id: string, updated_at: string | null) => ({ id, updated_at } as { id: string; updated_at: string | null });

assert.deepEqual(failedRowsOverAge([], NOW), [], "no rows, nothing over the line");
assert.deepEqual(
  failedRowsOverAge([row("fresh", "2026-12-31T18:00:00Z")], NOW).map((r) => r.id),
  [],
  "an hour old is inside the window",
);
assert.deepEqual(
  failedRowsOverAge([row("just-under", "2026-12-31T18:30:00Z")], NOW).map((r) => r.id),
  [],
  "23.5 hours is still inside a 24-hour window",
);
assert.deepEqual(
  failedRowsOverAge([row("at-the-line", "2026-12-30T19:00:00Z")], NOW).map((r) => r.id),
  ["at-the-line"],
  "exactly 24 hours is over the line, not one second later",
);
assert.deepEqual(
  failedRowsOverAge([row("old", "2026-12-28T19:00:00Z"), row("fresh", "2026-12-31T18:59:00Z")], NOW).map((r) => r.id),
  ["old"],
  "only the rows past the threshold are named",
);
assert.deepEqual(
  failedRowsOverAge([row("no-clock", null)], NOW),
  [],
  "a row with no updated_at has an unknown age, and unknown is not over the line - the issue says unknown",
);
assert.deepEqual(
  failedRowsOverAge([row("garbage", "not a date")], NOW),
  [],
  "an unparseable timestamp is unknown too, rather than being read as infinitely old",
);
assert.deepEqual(
  failedRowsOverAge([row("custom", "2026-12-31T16:00:00Z")], NOW, 2).map((r) => r.id),
  ["custom"],
  "the threshold is a parameter, so the rule can be read at any age",
);

console.log("failed rows over age: the line is where it says it is, and an unknown age is not over it");
