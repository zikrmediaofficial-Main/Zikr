import assert from "node:assert/strict";

import { allTypeModes, programmeModeType } from "../../src/features/videos/services/studio-slot-schedule";
import { familyForMode } from "../../src/features/videos/services/video-day-grid";
import {
  SERIES_SLOT_FALLBACK_MODES,
  describeSlotTypeFallback,
  intendedModeForPublishMinute,
  slotTypeFallbackCandidates,
} from "../../src/features/videos/services/slot-type-fallback";

const MODES = allTypeModes(true);

assert.deepEqual(MODES, [0, 3, 0, 3], "the series programme makes Quran and adhkar on four positions");

// The family is a property of the minute AND the weekday, and this test used to assert a positional
// table instead: four minutes in the worker's own order, indexed against allTypeModes(). That is the
// mapping the change removed, so these assertions moved with it rather than being deleted. The evening
// slot is the one that has no supply on 2026-12-28, so the mapping is the difference between a fallback
// and an empty slot.
const modeAt = (minuteOfDay: number, weekday: number) =>
  intendedModeForPublishMinute({ minuteOfDay, weekday });

// Sunday: 06:30 adhkar, 08:00 quran, 16:00 kids, 18:00 hadith, 20:00 layl.
assert.equal(programmeModeType(modeAt(390, 0) ?? -1), "adhkar");
assert.equal(programmeModeType(modeAt(480, 0) ?? -1), "quran");
// Kids is the one family with no studio type row - PROGRAMME_MODE_TYPES maps its mode to null -
// so the honest name comes from the family, which is the same fallback the sentence builder makes.
assert.equal(familyForMode(modeAt(960, 0) ?? -1), "kids");
assert.equal(programmeModeType(modeAt(1080, 0) ?? -1), "hadith");
// 20:00 on Sunday is the Layl slot since Layl moved to Sunday and Wednesday. Like kids, Layl has no
// studio type row - PROGRAMME_MODE_TYPES maps its mode to null - so the family is the honest name.
assert.equal(familyForMode(modeAt(1200, 0) ?? -1), "layl");

// Friday: 11:30 hadith, 13:30 dua, 16:00 kids, 18:00 dua, 20:00 quran.
assert.equal(programmeModeType(modeAt(690, 5) ?? -1), "hadith");
assert.equal(programmeModeType(modeAt(810, 5) ?? -1), "dua");
assert.equal(familyForMode(modeAt(960, 5) ?? -1), "kids");
assert.equal(programmeModeType(modeAt(1080, 5) ?? -1), "dua");
assert.equal(programmeModeType(modeAt(1200, 5) ?? -1), "quran");

// The same minute is a different family on a different day. This is the assertion no positional table
// could make, and it is the reason the mapping was replaced.
assert.notEqual(modeAt(1080, 0), modeAt(1080, 5), "18:00 is hadith on Sunday and dua on Friday");
assert.notEqual(modeAt(1200, 0), modeAt(1200, 5), "20:00 is dua on Sunday and quran on Friday");

// A minute the grid does not name has no type, on every day of the week.
for (let weekday = 0; weekday < 7; weekday += 1) {
  assert.equal(modeAt(13 * 60, weekday), null, `13:00 has no type on weekday ${weekday}`);
}

// The chain never offers the type the slot already is: a fallback that re-tries the empty pool is the
// empty slot with extra reads.
// The chain is every family the grid publishes now, not the two the series used to be.
assert.deepEqual([...SERIES_SLOT_FALLBACK_MODES].sort((left, right) => left - right), [0, 1, 2, 3, 4, 5]);
// And the order a slot is offered is its own: the family next door first, wrapping, with Quran last. A
// hadith slot (1) asks dua, adhkar, story, kids, then Quran - not Quran first, which is what a chain
// handed out unrotated did and what the comment above the chain says must not happen.
assert.deepEqual(slotTypeFallbackCandidates(0), [1, 2, 3, 4, 5], "a quran slot is offered every other family before wrapping to itself");
assert.deepEqual(slotTypeFallbackCandidates(1), [2, 3, 4, 5, 0], "a hadith slot asks dua first and Quran last");
assert.deepEqual(slotTypeFallbackCandidates(3), [4, 5, 0, 1, 2], "an adhkar slot asks story first and dua last");
assert.deepEqual(slotTypeFallbackCandidates(5), [0, 1, 2, 3, 4], "the last family in the chain wraps to the first");
// The rotation is the chain's order applied to the slot, so a caller that passes its own chain keeps that
// chain's order - only the starting point moves.
assert.deepEqual(slotTypeFallbackCandidates(3, SERIES_SLOT_FALLBACK_MODES), [4, 5, 0, 1, 2]);
assert.deepEqual(slotTypeFallbackCandidates(2, [0, 3]), [0, 3], "a chain that does not hold the slot's own mode is offered unchanged");
for (const mode of SERIES_SLOT_FALLBACK_MODES) {
  assert.ok(!slotTypeFallbackCandidates(mode).includes(mode), `mode ${mode} is not its own fallback`);
}

const adhkarToQuran = describeSlotTypeFallback({
  fromMode: 3,
  toMode: 0,
  fromReasonAr: "كل أذكار هذه الفتحة (12) لها فيلم بالفعل",
});
assert.equal(adhkarToQuran.fromType, "adhkar");
assert.equal(adhkarToQuran.toType, "quran");
assert.ok(adhkarToQuran.reasonAr.includes("adhkar"), "the record names the type the slot was for");
assert.ok(adhkarToQuran.reasonAr.includes("quran"), "the record names the type that filled it");
assert.ok(
  adhkarToQuran.reasonAr.includes("كل أذكار هذه الفتحة"),
  "the record carries the branch's own reason for the shortage, so a reader needs one row and not two",
);
assert.ok(adhkarToQuran.reasonAr.length <= 600, "video_branch_skips.reason_ar is capped at 600 characters");

// A reason long enough to overflow the column is cut, not rejected: a truncated reason is still a reason,
// and a row that fails to insert is a slot nobody can explain.
const long = describeSlotTypeFallback({ fromMode: 3, toMode: 0, fromReasonAr: "س".repeat(900) });
assert.ok(long.reasonAr.length <= 600, "a cut reason still fits the column");
assert.ok(long.reasonAr.length > 500, "a cut reason keeps as much of the sentence as the column allows");
assert.ok(long.reasonAr.endsWith("…"), "a cut reason says it was cut");

// An unknown mode is named rather than dropped, so a future programme cannot produce a record that says
// the slot fell back from nothing.
const unknown = describeSlotTypeFallback({ fromMode: 7, toMode: 0, fromReasonAr: "" });
assert.equal(unknown.fromType, "mode-7");
assert.ok(unknown.reasonAr.length >= 3);

console.log("slot-type-fallback: ok");
