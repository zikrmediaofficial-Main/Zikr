import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { partitionYoutubeDeferralCandidates, uploadQuotaPlan, YOUTUBE_UPLOADS_PER_QUOTA_DAY } from "../../src/features/social/services/youtube-quota-budget";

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

console.log("upload-quota-plan: all checks passed");
