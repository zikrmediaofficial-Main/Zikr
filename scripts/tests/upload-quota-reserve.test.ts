import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RESERVE_MARGIN_UNITS, UPLOAD_RESERVE_MAX_UNITS, UPLOAD_SHARED_QUOTA_UNITS, nextQuotaReset, reserveForUploads } from "../../src/features/social/services/upload-quota-reserve";

// The quota day ends at midnight Pacific, which is 08:00 UTC in winter (PST) and
// 07:00 UTC in summer (PDT). A fixed offset would be an hour wrong for half the
// year, so both sides of the change are asserted.
assert.equal(nextQuotaReset(new Date("2026-12-17T09:00:00Z")).toISOString(), "2026-12-18T08:00:00.000Z", "winter reset is 08:00 UTC");
assert.equal(nextQuotaReset(new Date("2026-07-15T09:00:00Z")).toISOString(), "2026-07-16T07:00:00.000Z", "summer reset is 07:00 UTC");
assert.equal(nextQuotaReset(new Date("2026-12-18T07:59:00Z")).toISOString(), "2026-12-18T08:00:00.000Z", "a minute before the reset is still the same quota day");
assert.equal(nextQuotaReset(new Date("2026-12-18T08:00:01Z")).toISOString(), "2026-12-19T08:00:00.000Z", "after the reset the day rolls over");

// The rows the queue actually held on 17 December 2026, copied from the database
// (ids shortened, everything that decides the reserve kept). Under the old rule -
// every queued row reserves 1,600 - these eight reserved 13,200 units, more than the
// whole shared 10,000, so the repair pass could never run again.
const rowsOn17Dec = [
  // Already uploaded to YouTube (remoteId rNWieog81o8) yet still queued, and
  // scheduled 18 Dec 04:30 UTC - inside today's quota day if you only read the date.
  { id: "76fb0d14", status: "queued", scheduled_at: "2026-12-18T04:30:00+00:00", metadata: { platformResults: { youtube: { ok: true, remoteId: "rNWieog81o8" } } } },
  // Held for the owner's review with the 2099 sentinel schedule.
  { id: "e238ba8f", status: "queued", scheduled_at: "2099-01-01T00:00:00+00:00", metadata: {} },
  // Due 18 Dec 04:30 and 06:00 UTC: both before the 08:00 UTC reset, so both are today's quota.
  { id: "43f888e9", status: "queued", scheduled_at: "2026-12-18T04:30:00+00:00", metadata: {} },
  { id: "b2a5c947", status: "queued", scheduled_at: "2026-12-18T06:00:00+00:00", metadata: {} },
  // Due 18 Dec 14:00 UTC and all of 19 Dec: after the reset, next quota day.
  { id: "974cb90d", status: "queued", scheduled_at: "2026-12-18T14:00:00+00:00", metadata: {} },
  { id: "ba7ca5d0", status: "queued", scheduled_at: "2026-12-19T04:30:00+00:00", metadata: {} },
  { id: "4f329164", status: "queued", scheduled_at: "2026-12-19T06:00:00+00:00", metadata: {} },
  { id: "efdd9f96", status: "queued", scheduled_at: "2026-12-19T16:00:00+00:00", metadata: {} },
];

const now = new Date("2026-12-17T08:45:00Z");
const reserve = reserveForUploads(rowsOn17Dec, now);
assert.equal(reserve.seen, 8);
assert.equal(reserve.reserving, 2, "only the two uploads due before the next Pacific midnight reserve today's quota");
assert.equal(reserve.reservedForUploads, RESERVE_MARGIN_UNITS, "uploads spend none of the shared pool, so the reserve is the margin");
assert.equal(reserve.quotaDayEndsAt, "2026-12-18T08:00:00.000Z");
assert.deepEqual(
  reserve.ignored.find((row) => row.id === "76fb0d14"),
  { id: "76fb0d14", reason: "already-published" },
  "a row that already uploaded must not reserve for an upload that has happened",
);
assert.equal(reserve.ignored.find((row) => row.id === "e238ba8f")?.reason, "due-after-quota-reset", "the 2099 hold sentinel must not reserve");
assert.equal(reserve.ignored.find((row) => row.id === "974cb90d")?.reason, "due-after-quota-reset", "an upload in tomorrow's quota day must not reserve today's");

// The regression this exists to stop, kept as a date: on 20 December 2026 the queue owed seven
// uploads inside the quota day and the old arithmetic reserved 7 x 1,600 + 400 = 11,600 against a
// 9,000 budget, so the pass stood down before it could list the channel.
const budget = 9_000;
const sevenOwed = Array.from({ length: 7 }, (_, index) => ({ id: "owed-" + index, status: "queued", scheduled_at: null, metadata: {} }));
const sevenReserve = reserveForUploads(sevenOwed, now);
assert.equal(sevenReserve.reserving, 7, "all seven are owed inside this quota day");
assert.equal(sevenReserve.reservedForUploads, RESERVE_MARGIN_UNITS, "and they reserve none of the shared budget");
assert.ok(Math.floor(Math.max(0, budget - sevenReserve.reservedForUploads) / 50) > 0, "so the pass runs: six owed uploads must no longer block it");
assert.equal(Math.floor(Math.max(0, budget - (7 * 1_600 + RESERVE_MARGIN_UNITS)) / 50), 0, "the old rule starved it completely, which is the defect");

// The guard is pointed at the right thing, not removed: the pass still cannot spend past its budget.
const spendable = Math.max(0, budget - sevenReserve.reservedForUploads);
assert.equal(Math.floor(spendable / 50), 172, "9,000 less the 400 margin is 172 description updates");
assert.equal(Math.max(0, budget - (spendable + RESERVE_MARGIN_UNITS)), 0, "and what is left after the reserve and the updates is nothing");

// The ceiling binds the day the per-upload cost stops being zero, which is the change that caused this.
assert.equal(UPLOAD_SHARED_QUOTA_UNITS, 0, "videos.insert spends none of the shared pool");
const expensive = reserveForUploads(sevenOwed, now, { unitsPerUpload: 1_600 });
assert.equal(expensive.reservedForUploads, UPLOAD_RESERVE_MAX_UNITS, "a non-zero per-upload cost is capped, not multiplied into the whole budget");
assert.ok(Math.floor(Math.max(0, budget - expensive.reservedForUploads) / 50) > 0, "and even then the pass still has room to run");

// A processing row is spending quota right now, whatever its schedule says.
assert.equal(reserveForUploads([{ id: "p1", status: "processing", scheduled_at: "2099-01-01T00:00:00+00:00" }], now).reserving, 1);

// No schedule means "as soon as the publisher reaches it": today's quota.
assert.equal(reserveForUploads([{ id: "n1", status: "queued", scheduled_at: null }], now).reserving, 1);

// An unreadable schedule is not evidence the upload is far away.
assert.equal(reserveForUploads([{ id: "b1", status: "queued", scheduled_at: "not a date" }], now).reserving, 1);

// The margin is always held, even with nothing to reserve.
assert.equal(reserveForUploads([], now).reservedForUploads, RESERVE_MARGIN_UNITS);

// The job must use this rule rather than counting rows itself.
const job = readFileSync("scripts/jobs/repair-channel-links.ts", "utf8");
assert.ok(job.includes("reserveForUploads("), "the repair job must call the reserve rule");
assert.ok(!/pendingUploadCount/.test(job), "the row-counting reserve must be gone, not left beside the new rule");
assert.ok(job.includes("uploadsReservingQuota") && job.includes("quotaDayEndsAt"), "the run must print what it reserved and when the quota day ends");

console.log("Upload quota reserve contracts passed.");

// One run may touch forty descriptions, whatever the quota allows: a bound a person can check, and a
// failure that costs forty rather than a hundred. The job must carry both bounds and report which one
// stopped it, so a short run is readable without guessing.
assert.ok(job.includes("REPAIR_EDITS_PER_RUN = 40"), "the per-run edit cap must exist and be forty");
assert.ok(
  job.includes("Math.min(Math.floor(spendable / UPDATE_QUOTA_UNITS), REPAIR_EDITS_PER_RUN)"),
  "the run must take the smaller of the quota bound and the edit cap, not the larger",
);
assert.ok(job.includes("editCap: REPAIR_EDITS_PER_RUN"), "the summary must say which ceiling applied");
assert.ok(
  Math.min(Math.floor(8_600 / 50), 40) === 40,
  "with 8,600 spendable the quota allows 172 and the cap holds the run to 40",
);
assert.ok(
  Math.min(Math.floor(200 / 50), 40) === 4,
  "and a nearly-spent budget still wins over the cap when it is the smaller bound",
);
