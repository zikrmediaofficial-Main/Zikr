import assert from "node:assert/strict";

import { allTypeModes, programmeModeType } from "../../src/features/videos/services/studio-slot-schedule";
import {
  SERIES_SLOT_FALLBACK_MODES,
  describeSlotTypeFallback,
  intendedModeForPublishMinute,
  slotTypeFallbackCandidates,
} from "../../src/features/videos/services/slot-type-fallback";

// The programme's four minutes, in the order the worker holds them (PROGRAM_PUBLISH_SLOTS).
const PROGRAMME_MINUTES = [8 * 60, 6 * 60 + 30, 20 * 60, 18 * 60];
const MODES = allTypeModes(true);

assert.deepEqual(MODES, [0, 3, 0, 3], "the series programme makes Quran and adhkar on four positions");

const modeAt = (minuteOfDay: number) =>
  intendedModeForPublishMinute({ minuteOfDay, programmeMinutes: PROGRAMME_MINUTES, modes: MODES });

// 08:00 and 20:00 are the Quran slots; 06:30 and 18:00 are the adhkar ones. The evening adhkar slot is
// the one that has no supply on 2026-12-28, so this mapping is the difference between a fallback and an
// empty slot - and it is the mapping a dispatched run used to ignore by always making position 0.
assert.equal(programmeModeType(modeAt(480) ?? -1), "quran");
assert.equal(programmeModeType(modeAt(390) ?? -1), "adhkar");
assert.equal(programmeModeType(modeAt(1200) ?? -1), "quran");
assert.equal(programmeModeType(modeAt(1080) ?? -1), "adhkar");
assert.equal(modeAt(13 * 60), null, "a minute the programme does not hold has no type");

// The chain never offers the type the slot already is: a fallback that re-tries the empty pool is the
// empty slot with extra reads.
assert.deepEqual(slotTypeFallbackCandidates(3), [0]);
assert.deepEqual(slotTypeFallbackCandidates(0), [3]);
assert.deepEqual(slotTypeFallbackCandidates(3, SERIES_SLOT_FALLBACK_MODES), [0]);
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
