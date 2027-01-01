import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { partitionYoutubeDeferralCandidates, selectYoutubeDeferralRows, uploadQuotaPlan, YOUTUBE_UPLOADS_PER_QUOTA_DAY } from "../../src/features/social/services/youtube-quota-budget";

// The cap does not move; the order it is spent in does. Slots that have not arrived yet are counted
// before the backlog is allowed to spend anything.
assert.equal(YOUTUBE_UPLOADS_PER_QUOTA_DAY, 5, "the cap is still five");

// 20 December, 11:20Z: nothing spent, two slots still ahead inside the window (16:00Z and 18:00Z).
const morning = uploadQuotaPlan({ used: 0, slotsStillAhead: 2 });
assert.deepEqual(morning, { remaining: 5, reservedForSlots: 2, backlogBudget: 3 }, "two slots reserved, three left for the backlog");

// A catch-up pass that has already spent four: one upload left, and it belongs to the slots.
const afternoon = uploadQuotaPlan({ used: 4, slotsStillAhead: 2 });
assert.equal(afternoon.backlogBudget, 0, "with one upload left and two slots ahead, the backlog gets nothing");

// The cap spent: still nothing for the backlog, and the slots are what the next window must carry.
assert.equal(uploadQuotaPlan({ used: 5, slotsStillAhead: 2 }).backlogBudget, 0);
// Yesterday's shape - eight spent against a cap of five - leaves the backlog nothing at all.
assert.equal(uploadQuotaPlan({ used: 8, slotsStillAhead: 2 }).backlogBudget, 0);
// With no slots ahead the whole remaining budget is the backlog's, which is the late-evening case.
assert.equal(uploadQuotaPlan({ used: 0, slotsStillAhead: 0 }).backlogBudget, 5);
// More slots than budget never reserves more than there is.
assert.equal(uploadQuotaPlan({ used: 4, slotsStillAhead: 9 }).reservedForSlots, 1);

// The split: a row due later inside the window is a slot; no time or a past time is backlog.
const now = new Date("2026-12-20T11:20:00Z");
const windowEnds = new Date("2026-12-21T08:00:00Z");
const badr = { id: "badr", scheduled_at: "2026-12-20T18:00:00Z" };
const sixteen = { id: "sixteen", scheduled_at: "2026-12-20T16:00:00Z" };
const backlogNoTime = { id: "no-time", scheduled_at: null };
const backlogPast = { id: "past", scheduled_at: "2026-12-20T05:16:53Z" };
const tomorrow = { id: "tomorrow", scheduled_at: "2026-12-21T09:00:00Z" };
const split = partitionYoutubeDeferralCandidates([badr, sixteen, backlogNoTime, backlogPast, tomorrow], now, windowEnds);
assert.deepEqual(split.slots.map((row) => row.id), ["badr", "sixteen"], "the two slots still to come are the slots");
assert.deepEqual(split.backlog.map((row) => row.id), ["no-time", "past", "tomorrow"], "no time, a past time and beyond the window are all backlog");

// The point of the whole change, stated as the day it happened: at 11:20Z on 20 December with nothing
// spent, Badr at 18:00Z is inside the cap with room to spare, and a catch-up pass can only defer the
// backlog down to the three uploads the cap can still pay for.
assert.ok(morning.backlogBudget > 0, "a catch-up pass may still spend three uploads");
assert.ok(split.slots.some((row) => row.id === "badr"), "and Badr is one of the uploads the budget is held for");

// The worker must use the plan and the split rather than its own arithmetic.
const worker = readFileSync("scripts/jobs/social-publishing.ts", "utf8");
assert.ok(worker.includes("countYoutubeLegsDueInsideWindow("), "the worker must count the slots still to come");
assert.ok(worker.includes("uploadQuotaPlan({ used, slotsStillAhead })"), "and take its budget from the plan");
assert.ok(worker.includes("keepBacklogAtMost: plan.backlogBudget"), "the deferral must keep the backlog the budget can pay for");
assert.ok(
  worker.includes("${deferred.moved} backlog row(s) deferred to") && worker.includes("${deferred.keptForSlots} slot(s) still to come left alone"),
  "and the run must print both numbers, so the line says which side was deferred",
);
assert.ok(!worker.includes("if (youtubeUploadsRemaining({ used }) > 0) return;"), "the old all-or-nothing guard must be gone, not shadowed");


// The boundary the cap got wrong on 1 January: with a cap of five, two slots still ahead and nothing
// spent, the budget is three, and three backlog rows must all go out - not be deferred. The old guard
// compared that budget to the cap, which can never be true while a slot is ahead, so the deferral ran
// every pass and pushed films to the next quota day with nothing spent.
const slotA = { id: "slot-a", scheduled_at: "2026-12-20T16:00:00Z" };
const slotB = { id: "slot-b", scheduled_at: "2026-12-20T18:00:00Z" };
const backlog = (n: number) =>
  Array.from({ length: n }, (_, index) => ({ id: "backlog-" + index, scheduled_at: "2026-12-20T0" + (index + 1) + ":00:00Z" }));

const morningBudget = uploadQuotaPlan({ used: 0, slotsStillAhead: 2 }).backlogBudget;
assert.equal(morningBudget, 3, "nothing spent and two slots ahead leaves three for the backlog");

const threeOfThree = selectYoutubeDeferralRows([...backlog(3), slotA, slotB], now, windowEnds, morningBudget);
assert.deepEqual(threeOfThree.deferred.map((row) => row.id), [], "three backlog rows fit the budget of three, so none is deferred");

const fiveOfThree = selectYoutubeDeferralRows([...backlog(5), slotA, slotB], now, windowEnds, morningBudget);
assert.deepEqual(
  fiveOfThree.deferred.map((row) => row.id),
  ["backlog-3", "backlog-4"],
  "five backlog rows against a budget of three defer the two latest, and the three earliest still go",
);

// Three already spent: one upload left and two slots ahead, so the backlog budget is zero and every
// backlog row waits. A patch that simply deletes the guard fails here.
const spentBudget = uploadQuotaPlan({ used: 3, slotsStillAhead: 2 }).backlogBudget;
assert.equal(spentBudget, 0, "with three spent and two slots ahead the backlog gets nothing");
const noneOfThree = selectYoutubeDeferralRows([...backlog(3), slotA, slotB], now, windowEnds, spentBudget);
assert.deepEqual(noneOfThree.deferred.map((row) => row.id), ["backlog-0", "backlog-1", "backlog-2"], "a spent budget defers the whole backlog");

// And the kept set cannot move between passes: the same rows in another order give the same answer,
// which is what the queue query's missing ORDER BY broke on 1 January.
const shuffled = selectYoutubeDeferralRows([slotB, ...backlog(5).reverse(), slotA], now, windowEnds, morningBudget);
assert.deepEqual(shuffled.deferred.map((row) => row.id), ["backlog-3", "backlog-4"], "the deferred set does not depend on the order the rows arrive in");

assert.ok(
  !worker.includes("plan.backlogBudget >= YOUTUBE_UPLOADS_PER_QUOTA_DAY && plan.remaining >= YOUTUBE_UPLOADS_PER_QUOTA_DAY"),
  "the guard that could only fire when no slot was ahead must be gone, not left beside the new rule",
);

console.log("upload-quota-plan: all checks passed");
