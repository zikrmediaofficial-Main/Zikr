import assert from "node:assert/strict";
import { occasionDateFromRow, resolveOccasionDate } from "../../src/lib/occasions/dates";

// A one-off Gregorian date resolves exactly and reports whole days away.
const from = new Date("2026-12-02T09:00:00Z");
const oneOff = resolveOccasionDate({ kind: "gregorian", date: "2026-12-20" }, from);
assert.equal(oneOff.date, "2026-12-20");
assert.equal(oneOff.daysAway, 18);

// Today is zero days away, not one.
assert.equal(resolveOccasionDate({ kind: "gregorian", date: "2026-12-02" }, from).daysAway, 0);

// A past one-off keeps a negative distance so the caller can filter it out.
assert.ok((resolveOccasionDate({ kind: "gregorian", date: "2026-11-01" }, from).daysAway ?? 0) < 0);

// A recurring Hijri date resolves forward to a real Gregorian date within one Hijri year.
const ramadan = resolveOccasionDate({ kind: "hijri", hijriMonth: 9, hijriDay: 1 }, from);
assert.match(ramadan.date ?? "", /^\d{4}-\d{2}-\d{2}$/);
assert.ok((ramadan.daysAway ?? 999) >= 0 && (ramadan.daysAway ?? 999) <= 400);
assert.ok(new Date(`${ramadan.date}T00:00:00Z`).getTime() >= from.getTime());

// A month without a day resolves to the first day of that month.
const monthOnly = resolveOccasionDate({ kind: "hijri", hijriMonth: 9, hijriDay: null }, from);
assert.equal(monthOnly.date, ramadan.date);

// Malformed input never throws; it reports "unresolved".
assert.deepEqual(resolveOccasionDate({ kind: "gregorian", date: "20-12-2026" }, from), { date: null, daysAway: null });

console.log("occasion date tests passed");

// Recurrence kinds beyond the original Hijri pair: an annual Gregorian holiday, a weekly
// day, and the white days, which repeat in every Hijri month.
assert.deepEqual(
  resolveOccasionDate({ kind: "gregorian_annual", month: 1, day: 25 }, new Date("2026-12-02T10:00:00Z")),
  { date: "2027-01-25", daysAway: 54 },
);
assert.deepEqual(
  resolveOccasionDate({ kind: "weekly", weekday: 5 }, new Date("2026-12-02T10:00:00Z")),
  { date: "2026-12-04", daysAway: 2 },
);
// Today counts as the next occurrence, so asking for Wednesday on a Wednesday is today.
assert.deepEqual(
  resolveOccasionDate({ kind: "weekly", weekday: 3 }, new Date("2026-12-02T10:00:00Z")),
  { date: "2026-12-02", daysAway: 0 },
);
const whiteDays = resolveOccasionDate({ kind: "hijri_range", dayStart: 13, dayEnd: 15 }, new Date("2026-12-02T10:00:00Z"));
assert.ok(whiteDays.date, "the white days must resolve to a real date");
assert.ok((whiteDays.daysAway ?? -1) >= 0 && (whiteDays.daysAway ?? 999) <= 31, "the next white-day window is within a Hijri month");
assert.equal(resolveOccasionDate({ kind: "weekly", weekday: 9 }, new Date("2026-12-02T10:00:00Z")).date, null);

// A stored row resolves through the column its recurrence kind owns, never through a
// leftover value from another kind.
assert.deepEqual(
  occasionDateFromRow({
    recurrence: "gregorian_annual",
    hijri_month: null,
    hijri_day: null,
    gregorian_date: null,
    gregorian_month: 10,
    gregorian_day: 6,
  }),
  { kind: "gregorian_annual", month: 10, day: 6 },
);
assert.deepEqual(
  occasionDateFromRow({ recurrence: "one_off", hijri_month: null, hijri_day: null, gregorian_date: "2027-03-29" }),
  { kind: "gregorian", date: "2027-03-29" },
);
assert.deepEqual(
  occasionDateFromRow({ hijri_month: 9, hijri_day: 1, gregorian_date: null }),
  { kind: "hijri", hijriMonth: 9, hijriDay: 1 },
);
