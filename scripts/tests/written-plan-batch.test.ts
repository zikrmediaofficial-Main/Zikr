import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  describePlanStatus,
  nextFreePlanSlots,
  parseWrittenPlanSlots,
  planImmediateTimes,
  planTakenIndices,
  planWrittenSlots,
} from "../../src/features/social/services/written-content";

// The owner's cadence: eight a day, two hours apart, inside his audience's waking hours.
const SLOTS = parseWrittenPlanSlots("09:00,11:00,13:00,15:00,17:00,19:00,21:00,23:00");
assert.equal(SLOTS.length, 8);
assert.deepEqual(SLOTS[0], { hour: 9, minute: 0 });
assert.deepEqual(SLOTS[7], { hour: 23, minute: 0 });

// Anything malformed is dropped rather than guessed at: a typo must not become midnight.
assert.deepEqual(parseWrittenPlanSlots("09:00, nope, 25:00, 11:60, 7:5").map((slot) => slot.hour + ":" + slot.minute), ["9:0"]);
assert.deepEqual(parseWrittenPlanSlots(null), []);
// Out of order in, in order out.
assert.deepEqual(parseWrittenPlanSlots("23:00,09:00").map((slot) => slot.hour), [9, 23]);

// 24 posts over 8 slots a day is three days of eight, and the indices are dense and in order.
const plan = planWrittenSlots({ total: 24, slots: SLOTS });
assert.equal(plan.length, 24);
assert.deepEqual(plan.map((slot) => slot.index), Array.from({ length: 24 }, (_, index) => index));
assert.equal(plan[0].dayOffset, 0);
assert.equal(plan[7].dayOffset, 0);
assert.equal(plan[8].dayOffset, 1);
assert.equal(plan[23].dayOffset, 2);
assert.equal(plan.filter((slot) => slot.dayOffset === 0).length, 8, "eight on the first day");
assert.equal(plan.filter((slot) => slot.dayOffset === 1).length, 8, "eight on the second");
assert.equal(plan.filter((slot) => slot.dayOffset === 2).length, 8, "eight on the third");
// Two hours between posts: never twice in a minute.
for (let index = 1; index < plan.length; index += 1) {
  const previous = plan[index - 1];
  const current = plan[index];
  if (previous.dayOffset === current.dayOffset) {
    const gap = (current.hour * 60 + current.minute) - (previous.hour * 60 + previous.minute);
    assert.ok(gap >= 120, "posts on the same day are at least two hours apart");
  }
}
assert.deepEqual(planWrittenSlots({ total: 0, slots: SLOTS }), []);
assert.deepEqual(planWrittenSlots({ total: 3, slots: [] }), []);

// Counting the batch from the rows: flat planIndex is what the queue filters on, the nested copy is
// what a person reads. Junk is ignored rather than counted as slot zero.
assert.deepEqual(
  planTakenIndices([
    { metadata: { planIndex: 0 } },
    { metadata: { planIndex: 1 } },
    { metadata: { plan: { index: 2 } } },
    { metadata: { planIndex: 1 } },
    { metadata: { planIndex: "x" } },
    { metadata: null },
    {},
  ]),
  [0, 1, 2],
);

const free = nextFreePlanSlots({ plan, taken: [0, 1, 2] });
assert.equal(free.length, 21);
assert.equal(free[0].index, 3, "the next run fills the next free slot, not slot zero again");
assert.deepEqual(nextFreePlanSlots({ plan, taken: plan.map((slot) => slot.index) }), [], "a complete batch has nothing free");

// The status a person reads: how many exist, which are missing, and the bypass said out loud.
const status = describePlanStatus({
  batch: "image-24",
  total: 24,
  rows: [
    { status: "published", metadata: { planIndex: 0 } },
    { status: "queued", metadata: { planIndex: 1 } },
    { status: "failed", metadata: { planIndex: 4 } },
  ],
});
const statusText = status.join("\n");
assert.match(statusText, /3 of 24 exist/);
assert.match(statusText, /published: 1, queued: 1, failed: 1/);
assert.match(statusText, /missing slot indices: 2, 3, 5/);
assert.match(statusText, /daily target does not apply to a planned batch/);
const complete = describePlanStatus({
  batch: "image-24",
  total: 2,
  rows: [{ status: "published", metadata: { planIndex: 0 } }, { status: "published", metadata: { planIndex: 1 } }],
}).join("\n");
assert.match(complete, /every slot in the batch exists/);
assert.equal(/missing slot/.test(complete), false);

// Immediate mode: the same batch, the same indices, scheduled inside a window instead of across the
// timetable. The owner overruled the spread on 2027-01-01 and asked for all 24 now.
const start = new Date("2027-01-01T06:00:00.000Z");
const immediate = planImmediateTimes({ total: 24, now: start, windowSeconds: 10 * 60 });
assert.equal(immediate.length, 24);
assert.equal(immediate[0], start.toISOString(), "the first post is due now");
assert.ok(Date.parse(immediate[23]) - start.getTime() <= 10 * 60 * 1000 + 60_000, "the last one lands inside the window");
for (let index = 1; index < immediate.length; index += 1) {
  assert.ok(Date.parse(immediate[index]) > Date.parse(immediate[index - 1]), "in order, never the same second");
}
const tight = planImmediateTimes({ total: 24, now: start, windowSeconds: 24 });
const gaps = tight.slice(1).map((at, index) => Date.parse(at) - Date.parse(tight[index]));
assert.ok(Math.min(...gaps) >= 5_000, "even a one-second-per-post window keeps a five-second floor between calls");
assert.deepEqual(planImmediateTimes({ total: 0, now: start, windowSeconds: 60 }), []);

// The worker's side of it, asserted where it lives so a revert cannot quietly drop the batch mode.
const worker = readFileSync("scripts/jobs/written-content-automation.ts", "utf8");
assert.match(worker, /WRITTEN_CONTENT_PLAN_TOTAL/, "the batch size is configuration, not a constant");
assert.match(worker, /WRITTEN_CONTENT_PLAN_BATCH/);
assert.match(worker, /daily target bypassed for this batch/, "the bypass is said in the run summary");
assert.match(worker, /metadata->>planBatch=eq\./, "the batch is counted from the queue by its own key");
assert.match(worker, /planBatch=options\.plan\.batch/, "every row carries the batch it belongs to");
assert.match(worker, /--plan-status/, "the batch can be asked about without drafting");
assert.match(worker, /WRITTEN_CONTENT_PLAN_WINDOW_MINUTES/, "immediate mode is a dispatch input, not a code change");
assert.match(worker, /immediate mode: the remaining slots are scheduled inside the next/, "and the run says which mode it used");
assert.match(worker, /GITHUB_STEP_SUMMARY/, "and the answer lands in the run's own summary");

console.log("written-plan-batch: all assertions passed");
