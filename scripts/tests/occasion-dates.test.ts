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
assert.deepEqual(resolveOccasionDate({ kind: "gregorian", date: "20-12-2026" }, from), { date: null, daysAway: null, confidence: "fixed" });

console.log("occasion date tests passed");

// Recurrence kinds beyond the original Hijri pair: an annual Gregorian holiday, a weekly
// day, and the white days, which repeat in every Hijri month.
assert.deepEqual(
  resolveOccasionDate({ kind: "gregorian_annual", month: 1, day: 25 }, new Date("2026-12-02T10:00:00Z")),
  { date: "2027-01-25", daysAway: 54, confidence: "fixed" },
);
assert.deepEqual(
  resolveOccasionDate({ kind: "weekly", weekday: 5 }, new Date("2026-12-02T10:00:00Z")),
  { date: "2026-12-04", daysAway: 2, confidence: "fixed" },
);
// Today counts as the next occurrence, so asking for Wednesday on a Wednesday is today.
assert.deepEqual(
  resolveOccasionDate({ kind: "weekly", weekday: 3 }, new Date("2026-12-02T10:00:00Z")),
  { date: "2026-12-02", daysAway: 0, confidence: "fixed" },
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

// A Hijri date is a calculation until somebody announces it. The calculation is reported as
// calculated, so no caller can print it as settled by accident.
const ramadanCalculated = resolveOccasionDate({ kind: "hijri", hijriMonth: 9, hijriDay: 1 }, from);
assert.equal(ramadanCalculated.confidence, "calculated");

// An announcement replaces the calculation and keeps the calculation alongside it, so the page can
// say what it would otherwise have said.
const ramadanAnnounced = resolveOccasionDate({ kind: "hijri", hijriMonth: 9, hijriDay: 1 }, from, {
  date: "2027-02-09",
  hijriYear: 1448,
});
assert.equal(ramadanAnnounced.confidence, "announced");
assert.equal(ramadanAnnounced.date, "2027-02-09");
assert.equal(ramadanAnnounced.calculatedDate, ramadanCalculated.date);
assert.equal(ramadanAnnounced.daysAway, (ramadanCalculated.daysAway ?? 0) + 1);

// Last year's announcement cannot answer this year's question.
const nextYear = resolveOccasionDate({ kind: "hijri", hijriMonth: 9, hijriDay: 1 }, new Date("2027-03-01T00:00:00Z"), {
  date: "2027-02-09",
  hijriYear: 1448,
});
assert.equal(nextYear.confidence, "calculated");
assert.ok((nextYear.date ?? "") > "2027-03-01");

// An announcement filed against the wrong Hijri year is refused rather than applied.
assert.equal(
  resolveOccasionDate({ kind: "hijri", hijriMonth: 9, hijriDay: 1 }, from, { date: "2027-02-09", hijriYear: 1447 }).confidence,
  "calculated",
);

// Without a Hijri year the announcement still has to be near the calculation it replaces.
assert.equal(
  resolveOccasionDate({ kind: "hijri", hijriMonth: 9, hijriDay: 1 }, from, { date: "2027-02-20", hijriYear: null }).confidence,
  "calculated",
);
assert.equal(
  resolveOccasionDate({ kind: "hijri", hijriMonth: 9, hijriDay: 1 }, from, { date: "2027-02-09", hijriYear: null }).confidence,
  "announced",
);

// Coptic Easter is a rule, not a date, so it survives the year it was written for.
assert.equal(resolveOccasionDate({ kind: "coptic_easter", offsetDays: 0 }, from).date, "2027-05-02");
assert.equal(resolveOccasionDate({ kind: "coptic_easter", offsetDays: 1 }, from).date, "2027-05-03");
assert.equal(
  resolveOccasionDate({ kind: "coptic_easter", offsetDays: 0 }, new Date("2028-01-01T00:00:00Z")).date,
  "2028-04-16",
);
assert.equal(
  resolveOccasionDate(
    occasionDateFromRow({ recurrence: "coptic_easter", hijri_month: null, hijri_day: null, gregorian_date: null, coptic_offset: 1 }),
    from,
  ).date,
  "2027-05-03",
);

console.log("occasion confidence tests passed");
