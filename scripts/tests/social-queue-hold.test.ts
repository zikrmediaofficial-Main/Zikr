import assert from "node:assert/strict";
import {
  LIVE_STATUSES,
  holdMessage,
  holdRefusal,
  parseHoldArgs,
} from "../../src/features/social/services/social-queue-hold-policy";

// The safety property of the hold, as values.
//
// The case: queue row bc1732c1, «سورة الإخلاص — الآيات ١-٤», queued for 06:30 on 2026-12-31 with film
// hash 3d3601bf..., where the same hash was already published on 23 December as NAAt4mB6wbs. The hold
// exists because nothing else could stop it, so the two things that must never happen are: a hold that
// lands on a row somebody else is publishing, and a hold whose record does not say why.

const PROJECT = "ntflviervzcsrxndbpuk";
const ROW = "bc1732c1-0000-4000-8000-000000000000";
const HASH = "3d3601bfc0f7cf3ffa1754c747a165ca0ad7e0b33595571b67637f0eb1a1f84f";

// RED: a row that is not queued is not this script's to touch. `processing` is the dangerous one - a
// publisher has claimed it and is mid-publish.
assert.equal(holdRefusal({ status: "processing", updated_at: "2026-12-30T20:00:00Z" }), "status is processing, not queued");
assert.match(String(holdRefusal({ status: "published", updated_at: "x" })), /not queued/);
assert.match(String(holdRefusal({ status: "retired", updated_at: "x" })), /not queued/);
assert.match(String(holdRefusal({ status: null, updated_at: "x" })), /status is null/);

// RED: no version to write against means the write could land on a row that changed since the read.
assert.equal(holdRefusal({ status: "queued", updated_at: null }), "no updated_at to version the write against");

// GREEN: the row this was written for.
assert.equal(holdRefusal({ status: "queued", updated_at: "2026-12-30T20:00:00Z" }), null);

// The statuses that count as "already out" - the ones the dry run reports and the hold is decided on.
assert.deepEqual([...LIVE_STATUSES], ["published", "processing", "partial"]);

// The message names the hash and the row that got there first, because a retired row with no
// explanation is indistinguishable from one that broke.
const message = holdMessage({
  filmHash: HASH,
  twins: [
    {
      id: "8c3e1b40-0000-4000-8000-000000000000",
      status: "published",
      published_at: "2026-12-23T07:00:00Z",
      target_platforms: ["youtube", "facebook_reels"],
      title: "سورة الإخلاص — الآيات ١-٤",
    },
  ],
  reason: "Owner held it on 2026-12-30.",
});
assert.ok(message.includes(HASH), "the record carries the film hash");
assert.ok(message.includes("8c3e1b40-0000-4000-8000-000000000000"), "and the row that published it first");
assert.ok(message.includes("2026-12-23"), "and when that row published");
assert.ok(message.includes("youtube, facebook_reels"), "and where");
assert.ok(message.includes("Owner held it on 2026-12-30."), "and the reason the caller gave");
assert.ok(!/publish this|publish it again/i.test(message), "the record does not read as an instruction");

// A row whose request carries no hash says so rather than implying the film is unique.
const noHash = holdMessage({ filmHash: null, twins: [], reason: "" });
assert.ok(noHash.includes("carries no film hash"), "a missing hash is stated, not implied");

// THE CONFIRMATION. An apply without the exact string does not run, and the count is the count of
// distinct ids, so a repeated id cannot make the string say two while one row is written.
assert.throws(
  () => parseHoldArgs(["--ids", ROW, "--apply"], PROJECT),
  /Refusing to write without the exact confirmation\. Type: HOLD_SOCIAL_QUEUE 1 ntflviervzcsrxndbpuk/,
  "apply without the confirmation string is refused",
);
assert.throws(
  () => parseHoldArgs(["--ids", ROW, "--apply", "--confirmation", "HOLD_SOCIAL_QUEUE 2 ntflviervzcsrxndbpuk"], PROJECT),
  /Refusing to write/,
  "a confirmation naming the wrong count is refused",
);
assert.throws(
  () => parseHoldArgs(["--ids", ROW, "--apply", "--confirmation", "HOLD_SOCIAL_QUEUE 1 wrongprojectref"], PROJECT),
  /Refusing to write/,
  "a confirmation naming another project is refused",
);

const applied = parseHoldArgs(
  ["--ids", `${ROW},${ROW}`, "--apply", "--confirmation", "HOLD_SOCIAL_QUEUE 1 ntflviervzcsrxndbpuk", "--reason", "dup"],
  PROJECT,
);
assert.deepEqual(applied.ids, [ROW], "a repeated id is one row, and the confirmation counted one");
assert.equal(applied.apply, true);
assert.equal(applied.reason, "dup");

// A dry run needs no confirmation - that is the point of it - and still refuses a malformed id.
assert.equal(parseHoldArgs(["--ids", ROW], PROJECT).apply, false);
assert.throws(() => parseHoldArgs(["--ids", "not-a-uuid"], PROJECT), /Not a queue row id/);
assert.throws(() => parseHoldArgs([], PROJECT), /Pass --ids/);

console.log("social queue hold: refuses non-queued rows, names the twin, requires the exact confirmation");
