import assert from "node:assert/strict";
import { coveringRowFor, slotAlreadyRecorded } from "../jobs/publish-stall-guard";

/**
 * The slot alarm is about the transition, not the condition.
 *
 * A slot that passed empty stays empty forever. Alarming on the condition makes the guard red every
 * hour until the next slot fills - five red runs for one fact already sitting in an open issue - and a
 * guard that is red about the same known fact is a guard people stop reading. So a run is red only when
 * the slot is not already recorded; otherwise it says where the fact lives and stays green.
 *
 * The pair that has to be distinguishable: the slot on the open issue (already known) and a slot that
 * is not on it (news). These assertions are that pair, plus the closing comment's ability to say what
 * filled a slot rather than only that it filled.
 */

const body = [
  "A publish slot passed and no row was ever scheduled for it, at 2026-12-18T22:01:34.490Z.",
  "",
  "- Slot that passed empty: 20:00 Cairo on 2026-12-18 (2026-12-18T18:00:00.000Z)",
  "Empty slots in the last 24 hours, oldest first:",
  "  - 2026-12-18T14:00:00.000Z  16:00 Cairo - cause not determined",
  "  - 2026-12-18T18:00:00.000Z  20:00 Cairo - cause not determined",
].join("\n");

// The slot already on the issue is not news.
assert.equal(slotAlreadyRecorded(body, "2026-12-18T18:00:00.000Z"), true);
assert.equal(slotAlreadyRecorded(body, "2026-12-18T14:00:00.000Z"), true);

// A slot that is not on it is news, and must turn the run red.
assert.equal(slotAlreadyRecorded(body, "2026-12-19T04:30:00.000Z"), false);

// No issue, or an unreadable body, is not a pass: the caller treats null as "not recorded" and stays red.
assert.equal(slotAlreadyRecorded(null, "2026-12-18T18:00:00.000Z"), false);
assert.equal(slotAlreadyRecorded("", "2026-12-18T18:00:00.000Z"), false);
assert.equal(slotAlreadyRecorded(body, ""), false);

// The closing comment names the row that filled the slot, and only a row can fill it. Since
// 2026-12-19 a publish never closes a slot: closing on the outcome while the plan was missing is
// exactly how #1128 closed on a row that published 1m51s after its slot.
const slot = Date.parse("2026-12-18T18:00:00Z");
assert.equal(
  coveringRowFor(slot, [{ id: "row-published", scheduled_at: null, published_at: "2026-12-18T18:03:04Z" }]),
  null,
  "a publish with no row scheduled for the slot does not close it",
);

const bySchedule = coveringRowFor(slot, [{ id: "row-queued", scheduled_at: "2026-12-18T17:58:00Z", published_at: null }]);
assert.deepEqual(bySchedule, { id: "row-queued", how: "scheduled", at: "2026-12-18T17:58:00.000Z" });

// A row scheduled AFTER the slot was not planned for it, so it closes nothing either.
assert.equal(coveringRowFor(slot, [{ id: "row-written-late", scheduled_at: "2026-12-18T18:01:00Z", published_at: null }]), null);

// A publish an hour and a half later is a different slot's outcome, and a row for tomorrow covers nothing.
assert.equal(coveringRowFor(slot, [{ id: "late", scheduled_at: null, published_at: "2026-12-18T19:45:00Z" }]), null);
assert.equal(coveringRowFor(slot, [{ id: "tomorrow", scheduled_at: "2026-12-19T18:00:00Z", published_at: null }]), null);

console.log("publish stall guard slot transition: a known empty slot is not news, and a filled one names its filler");
