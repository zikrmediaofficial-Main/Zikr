import assert from "node:assert/strict";
import { describeUnreadableQueue, SLOT_TITLE_PREFIX, UNREADABLE_TITLE_PREFIX } from "../jobs/publish-stall-guard";

/**
 * A guard that could not read the queue has no verdict, and it must say so in its own name.
 *
 * On 2026-12-18 the queue read aborted while the database answered 522. The script died with
 * "Failed to run: This operation was aborted", the run went red, and nothing else was said: no
 * issue, no annotation, no sentence naming the cause. For that run the alarm was dark, which is
 * worse than a stall - a stall at least has a shape.
 *
 * These assertions are about the sentence and the title that fix it. The wiring is a try/catch
 * around the two reads; this is the part that has to be right.
 */

// The three verdicts have three titles, and none of them can be mistaken for another.
assert.equal(UNREADABLE_TITLE_PREFIX, "STALL: the guard could not read the queue");
assert.equal(SLOT_TITLE_PREFIX, "STALL: a publish slot passed with no row");
assert.notEqual(UNREADABLE_TITLE_PREFIX, SLOT_TITLE_PREFIX);
assert.equal(
  UNREADABLE_TITLE_PREFIX.startsWith("STALL: publishing stopped"),
  false,
  "an unreadable queue must not reuse the publishing-stopped prefix, or closing one would close the other",
);

// The sentence names the guard, the failure, and the fact that it has no verdict.
const message = describeUnreadableQueue("This operation was aborted");
assert.match(message, /could not read the publish queue/);
assert.match(message, /This operation was aborted/);
assert.match(message, /no verdict/);
assert.match(message, /not a stall/);
assert.match(message, /no STALL issue is closed on it/);

// A different transport error reads as itself, not as a stall.
const timeout = describeUnreadableQueue("HTTP 522");
assert.match(timeout, /HTTP 522/);
assert.equal(timeout.includes("publisher is not draining"), false);

console.log("publish stall guard unreadable queue: an unreadable queue says so, in its own name");
