import assert from "node:assert/strict";
import { clockLabel, slotOccurrences, uncoveredSlots } from "../jobs/publish-stall-guard";

/**
 * The second alarm: a slot that passed with nothing scheduled for it.
 *
 * This is the failure of 2026-12-18, when the Friday 16:00 Cairo slot produced nothing, no row was
 * overdue, and the guard was green. The lateness rule asks "was something due and not published".
 * These assertions are about the other question, "was anything due at all", and they are kept apart
 * from it on purpose: one verdict could not tell the two apart, which is how the slot went missing
 * under a green light.
 */

// The schedule as video_publish_slots holds it: minute_of_day in Africa/Cairo, Friday-only for three.
const slots = [
  { hour: 6, minute: 30 }, // daily 06:30 Cairo
  { hour: 8, minute: 0 }, // daily 08:00 Cairo
  { hour: 18, minute: 0 }, // daily 18:00 Cairo
  { hour: 20, minute: 0 }, // daily 20:00 Cairo
  { hour: 11, minute: 30, daysOfWeek: [5] }, // Friday 11:30 Cairo
  { hour: 13, minute: 30, daysOfWeek: [5] }, // Friday 13:30 Cairo
  { hour: 16, minute: 0, daysOfWeek: [5] }, // Friday 16:00 Cairo
];

// Friday 18 December 2026, ten minutes after the 16:00 Cairo slot would have published.
const now = Date.parse("2026-12-18T14:10:00Z");
const from = now - 24 * 3_600_000;
const timeZone = "Africa/Cairo";

// Cairo is UTC+2 in December, so the slots land on the half hours and the hours we expect.
const occurrences = slotOccurrences(slots, from, now, timeZone);
assert.deepEqual(
  occurrences.map((occurrence) => new Date(occurrence.at).toISOString()),
  [
    "2026-12-17T16:00:00.000Z", // Thu 18:00 Cairo
    "2026-12-17T18:00:00.000Z", // Thu 20:00 Cairo
    "2026-12-18T04:30:00.000Z", // Fri 06:30 Cairo
    "2026-12-18T06:00:00.000Z", // Fri 08:00 Cairo
    "2026-12-18T09:30:00.000Z", // Fri 11:30 Cairo
    "2026-12-18T11:30:00.000Z", // Fri 13:30 Cairo
    "2026-12-18T14:00:00.000Z", // Fri 16:00 Cairo
  ],
  "the window holds every slot that passed, and the Friday-only ones only on the Friday",
);

// The Friday-only 13:30 slot must not appear on the Thursday: a slot that lost its day list would.
assert.equal(
  occurrences.some((occurrence) => occurrence.at === Date.parse("2026-12-17T11:30:00Z")),
  false,
  "a Friday-only slot does not occur on a Thursday",
);

// The day itself: three rows published, and the 16:00 slot had none.
const rows = [
  { id: "published-0800", scheduled_at: "2026-12-18T06:00:00Z", status: "published" },
  { id: "published-1130", scheduled_at: "2026-12-18T09:30:00Z", status: "published" },
  { id: "published-1330", scheduled_at: "2026-12-18T11:30:00Z", status: "published" },
];
const uncovered = uncoveredSlots({ slots, rows, fromMs: from, toMs: now, timeZone });

assert.deepEqual(
  uncovered.map((slot) => slot.at),
  [
    "2026-12-17T16:00:00.000Z",
    "2026-12-17T18:00:00.000Z",
    "2026-12-18T04:30:00.000Z",
    "2026-12-18T14:00:00.000Z",
  ],
  "the slots with no row at all are the empty ones, and a published row still covers its slot",
);

// The alarm is about the most recent slot, not about any empty slot in the window: an old gap must
// not keep an issue open forever, or the alarm becomes background noise.
const latest = occurrences[occurrences.length - 1];
assert.equal(new Date(latest.at).toISOString(), "2026-12-18T14:00:00.000Z");
assert.equal(
  uncovered.some((slot) => slot.at === new Date(latest.at).toISOString()),
  true,
  "the most recent slot is the uncovered one, so the alarm fires",
);

// THE REAL DAY, and the assertion the first version failed. On 2026-12-18 three slots published and
// the guard called all seven empty, because it read scheduled_at and a publish happens minutes after
// the slot: 5eOaBL7H0jg published at 06:16:26Z for the 06:00Z slot. A row that published in the
// window after a slot covers it, whatever its scheduled_at now says.
const publishedLate = uncoveredSlots({
  slots,
  rows: [
    { id: "maun", scheduled_at: null, published_at: "2026-12-18T06:16:26Z", status: "published" },
    { id: "jumuah-1", scheduled_at: null, published_at: "2026-12-18T09:31:49Z", status: "published" },
    { id: "jumuah-2", scheduled_at: null, published_at: "2026-12-18T11:32:20Z", status: "published" },
  ],
  fromMs: from,
  toMs: now,
  timeZone,
});
assert.equal(
  publishedLate.some((slot) => slot.at === "2026-12-18T06:00:00.000Z"),
  false,
  "the 06:00Z slot is covered by a publish at 06:16:26Z - this is the bug the first version shipped",
);
assert.equal(publishedLate.some((slot) => slot.at === "2026-12-18T09:30:00.000Z"), false, "09:30Z covered by 09:31:49Z");
assert.equal(publishedLate.some((slot) => slot.at === "2026-12-18T11:30:00.000Z"), false, "11:30Z covered by 11:32:20Z");
// And the slot that genuinely produced nothing still reads empty, or the rule cannot tell them apart.
assert.equal(
  publishedLate.some((slot) => slot.at === "2026-12-18T14:00:00.000Z"),
  true,
  "the 16:00 Cairo slot published nothing, so it stays empty",
);

// A publish an hour and a half after the slot is not that slot's outcome: the cover window is bounded.
const tooLate = uncoveredSlots({
  slots,
  rows: [{ id: "late", scheduled_at: null, published_at: "2026-12-18T15:45:00Z", status: "published" }],
  fromMs: from,
  toMs: now,
  timeZone,
});
assert.equal(tooLate.some((slot) => slot.at === "2026-12-18T14:00:00.000Z"), true, "105 minutes later is not the slot");

// THE BOUNDARY, and the reason the window is a deadline rather than a radius. The 06:30 and 08:00
// Cairo slots are exactly 90 minutes apart - 04:30Z and 06:00Z - so a radius of 90 minutes would let
// one publish cover both. Each publish covers the latest slot at or before it and no other.
const twoSlotsNinetyApart = [
  { hour: 6, minute: 30 },
  { hour: 8, minute: 0 },
];
const boundary = uncoveredSlots({
  slots: twoSlotsNinetyApart,
  rows: [{ id: "on-time", scheduled_at: null, published_at: "2026-12-18T06:00:00Z", status: "published" }],
  fromMs: Date.parse("2026-12-18T04:00:00Z"),
  toMs: Date.parse("2026-12-18T09:00:00Z"),
  timeZone,
});
assert.equal(
  boundary.some((slot) => slot.at === "2026-12-18T06:00:00.000Z"),
  false,
  "a publish at 06:00Z covers the 06:00Z slot",
);
assert.equal(
  boundary.some((slot) => slot.at === "2026-12-18T04:30:00.000Z"),
  true,
  "and it does not cover the 04:30Z slot ninety minutes earlier - that slot produced nothing",
);

// A publish exactly at the deadline covers its own slot and only its own slot.
const atDeadline = uncoveredSlots({
  slots: twoSlotsNinetyApart,
  rows: [{ id: "at-deadline", scheduled_at: null, published_at: "2026-12-18T07:30:00Z", status: "published" }],
  fromMs: Date.parse("2026-12-18T04:00:00Z"),
  toMs: Date.parse("2026-12-18T09:00:00Z"),
  timeZone,
});
assert.equal(
  atDeadline.some((slot) => slot.at === "2026-12-18T06:00:00.000Z"),
  false,
  "90 minutes after the 06:00Z slot is still that slot's outcome",
);
assert.equal(
  atDeadline.some((slot) => slot.at === "2026-12-18T04:30:00.000Z"),
  true,
  "and it is still not the 04:30Z slot's",
);

// Fill it, and the same window goes quiet: this is the assertion that keeps the alarm honest.
const filled = uncoveredSlots({
  slots,
  rows: [...rows, { id: "queued-1600", scheduled_at: "2026-12-18T14:00:00Z", status: "queued" }],
  fromMs: from,
  toMs: now,
  timeZone,
});
assert.equal(
  filled.some((slot) => slot.at === "2026-12-18T14:00:00.000Z"),
  false,
  "a row scheduled for the slot covers it, whatever its status",
);

// A row scheduled late for the same slot still counts: the publisher may write the row minutes in.
const late = uncoveredSlots({
  slots,
  rows: [{ id: "queued-late", scheduled_at: "2026-12-18T14:03:00Z", status: "queued" }],
  fromMs: from,
  toMs: now,
  timeZone,
});
assert.equal(late.some((slot) => slot.at === "2026-12-18T14:00:00.000Z"), false, "three minutes late is still the slot");

// And a row for a different time does not cover it.
const elsewhere = uncoveredSlots({
  slots,
  rows: [{ id: "queued-tomorrow", scheduled_at: "2026-12-19T14:00:00Z", status: "queued" }],
  fromMs: from,
  toMs: now,
  timeZone,
});
assert.equal(elsewhere.some((slot) => slot.at === "2026-12-18T14:00:00.000Z"), true, "another day's row covers nothing");

// The title reads like a clock, because the issue is read by a person at 18:00 Cairo.
assert.equal(clockLabel(960), "16:00");
assert.equal(clockLabel(690), "11:30");
assert.equal(clockLabel(0), "00:00");

console.log("publish stall guard slot coverage: a slot that passed empty is its own alarm, and a filled one is not");
