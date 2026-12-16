import assert from "node:assert/strict";
import { nextOccurrence } from "../../src/features/admin/video-control/control-centre";

// Which day a slot next runs is what the card cannot say by itself: «06:30» read at 18:30 is tomorrow's run,
// and a schedule page that leaves that to the reader is the page making him do the arithmetic. So the day is
// derived from the Cairo clock, honouring the slot's own weekdays, and asserted here rather than trusted.

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
// 15 December 2026 is a Tuesday, and Cairo is UTC+2 in winter: 16:30Z is 18:30 there.
const TUESDAY_EVENING = new Date("2026-12-15T16:30:00Z");

assert.deepEqual(nextOccurrence(21 * 60 + 30, EVERY_DAY, TUESDAY_EVENING), { offset: 0, labelAr: "اليوم" }, "21:30 seen at 18:30 is tonight");
assert.deepEqual(nextOccurrence(6 * 60 + 30, EVERY_DAY, TUESDAY_EVENING), { offset: 1, labelAr: "غدًا" }, "06:30 seen at 18:30 is tomorrow");
assert.deepEqual(nextOccurrence(13 * 60, EVERY_DAY, TUESDAY_EVENING), { offset: 1, labelAr: "غدًا" }, "13:00 seen at 18:30 is tomorrow");

// A time that has already passed today runs tomorrow: it must not be called «اليوم» for another day.
assert.deepEqual(nextOccurrence(18 * 60 + 30, EVERY_DAY, TUESDAY_EVENING), { offset: 1, labelAr: "غدًا" }, "a slot at exactly now has already gone");

// The weekday list is honoured: a Friday-only slot on a Tuesday evening is not «غدًا», it is Friday.
assert.deepEqual(nextOccurrence(21 * 60 + 30, [5], TUESDAY_EVENING), { offset: 3, labelAr: "الجمعة" }, "a Friday slot is named by its weekday, not by tomorrow");

// The clock is Cairo's, not the server's. At 00:30 in Cairo the date has turned over while UTC is still on
// the 15th; a page that asked the server for the hour would call 06:30 tomorrow when it is this morning.
const WEDNESDAY_JUST_AFTER_MIDNIGHT = new Date("2026-12-15T22:30:00Z");
assert.deepEqual(nextOccurrence(6 * 60 + 30, EVERY_DAY, WEDNESDAY_JUST_AFTER_MIDNIGHT), { offset: 0, labelAr: "اليوم" }, "06:30 at 00:30 Cairo is this morning");

// And the same instant read in UTC would disagree, which is the defect the zone is there to prevent.
assert.equal(
  nextOccurrence(6 * 60 + 30, EVERY_DAY, WEDNESDAY_JUST_AFTER_MIDNIGHT).labelAr,
  "اليوم",
  "the Cairo date, not the UTC date, decides the day",
);

console.log("control centre: a slot's day label comes from the Cairo clock and honours its weekdays.");
