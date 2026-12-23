/**
 * A khatmah run the plan itself says cannot reach the floor must not become a film.
 *
 * planKhatmahSurahRuns groups adjacent surahs until a run clears the one-minute floor, and it returns two
 * kinds of run that do not: `no-bundled-recording` (the chapter has no recording to measure) and
 * `short-cannot-extend` (the run reached the end of the mushaf still short). It returns them rather than
 * dropping them on purpose, "so the caller can mark it" - and until 23 December no caller did, because the
 * khatmah planner had no production caller at all.
 *
 * That is the gap this file pins. A chapter has no floor at the render (quranFilmFloorSeconds(false) is 0,
 * which is the recorded decision of 23 December and is not changed here) and the approval gate measures a
 * quran chapter against the ceiling alone (min 0). So a run of short surahs that failed to clear the floor
 * would render at its own length, pass the gate, and publish under a one-minute rule with every check green.
 * The plan knew; nothing enforced it.
 *
 * The rule is refusal, not re-grouping: a run that cannot reach the floor is refused as the plan built it,
 * because the grouping is a content decision and merging a neighbour in to reach a number would change what
 * the viewer is shown. Both halves are asserted below.
 */
import assert from "node:assert/strict";

import {
  khatmahExceptions,
  khatmahRunRefusal,
  partitionKhatmahRuns,
  planKhatmahSurahRuns,
  type KhatmahSurahRun,
} from "../../src/features/videos/services/quran-khatmah-runs";

const FLOOR = 60;

// Measured lengths in the shape the planner receives them. The real manifest supplies these; the numbers
// here are the planner's inputs, not a claim about the recordings.
const MEASURED: Record<number, number | null> = {
  108: 26.6, // Al-Kawthar
  109: 40.0, // Al-Kafirun
  110: 30.0, // An-Nasr
  112: 25.4, // Al-Ikhlas
  113: 15.0, // Al-Falaq
  114: 20.0, // An-Nas
};
const durationSecondsOf = (surahId: number) => (surahId in MEASURED ? MEASURED[surahId] : null);

// 1. A run that clears the floor is filmable, and its refusal is null.
const grouped = planKhatmahSurahRuns({ surahIds: [108, 109], durationSecondsOf, floorSeconds: FLOOR });
assert.equal(grouped.length, 1, "26.6 + 40.0 is one unit of two, not two units");
assert.equal(grouped[0].reason.kind, "clears-floor");
assert.equal(
  khatmahRunRefusal(grouped[0], FLOOR),
  null,
  "a run that clears the floor is not refused",
);

// 2. A run that reached the end of the mushaf still short is refused, and the refusal names both numbers.
const shortTail = planKhatmahSurahRuns({ surahIds: [113, 114], durationSecondsOf, floorSeconds: FLOOR });
assert.equal(shortTail.length, 1, "the two are contiguous, so they are one run");
assert.equal(shortTail[0].reason.kind, "short-cannot-extend", "15 + 20 is 35 seconds against a 60-second floor");
assert.equal(khatmahExceptions(shortTail).length, 1, "the plan already labels it an exception");
const shortRefusal = khatmahRunRefusal(shortTail[0], FLOOR);
assert.ok(shortRefusal, "and it must be refused rather than filmed short");
assert.match(shortRefusal!, /35\.0s of recitation/, "the refusal names the recitation length");
assert.match(shortRefusal!, /60s floor/, "and the floor it missed");
assert.match(shortRefusal!, /refused rather than published short/, "and says it is refused, not adjusted");

// 3. A chapter with no recording cannot be shown to reach the floor, so it is refused too.
const unmeasured = planKhatmahSurahRuns({ surahIds: [109, 111], durationSecondsOf, floorSeconds: FLOOR });
const unmeasuredRun = unmeasured.find((run) => run.reason.kind === "no-bundled-recording");
assert.ok(unmeasuredRun, "surah 111 has no recording in this map, so the plan keeps it as a unit of one");
assert.match(khatmahRunRefusal(unmeasuredRun!, FLOOR) ?? "", /cannot be measured/, "an unmeasurable run is refused by name");

// 4. The floor in force is re-checked, not taken on trust from the label: a run labelled clears-floor by a
//    plan built against a lower floor is still refused against this one.
const lenientPlan = planKhatmahSurahRuns({ surahIds: [113, 114], durationSecondsOf, floorSeconds: 30 });
assert.equal(lenientPlan[0].reason.kind, "clears-floor", "35 seconds clears a 30-second floor");
assert.equal(
  khatmahRunRefusal(lenientPlan[0], 30),
  null,
  "the same run under the floor it was planned with is filmable",
);
assert.match(
  khatmahRunRefusal(lenientPlan[0], FLOOR) ?? "",
  /refused rather than published short/,
  "and the same run under the 60-second floor in force is refused, because the label is not the measurement",
);

// 5. The tail hold is the only allowance: a run 2 seconds under the floor may be a film (the last frame is
//    held), a run 25 seconds under may not.
const nearFloor: KhatmahSurahRun = { surahs: [1], seconds: 58.8, reason: { kind: "clears-floor" } };
assert.equal(khatmahRunRefusal(nearFloor, FLOOR, 2), null, "Al-Fatiha at 58.8s is 1.2s under and the tail hold covers it");
assert.ok(khatmahRunRefusal(nearFloor, FLOOR, 0), "without the tail hold the recitation itself must clear the floor");
assert.ok(
  khatmahRunRefusal({ surahs: [112], seconds: 25.4, reason: { kind: "clears-floor" } }, FLOOR, 2),
  "25.4 seconds is not a tail hold away from 60 and is refused",
);

// 6. Partition keeps both halves and the reason, so a caller records the refusal instead of dropping it.
const plan = planKhatmahSurahRuns({ surahIds: [108, 109, 113, 114], durationSecondsOf, floorSeconds: FLOOR });
const { filmable, refused } = partitionKhatmahRuns(plan, FLOOR);
assert.equal(plan.length, 2, "the plan is still two runs, unchanged by the refusal rule");
assert.equal(filmable.length, 1, "the first run clears the floor");
assert.equal(refused.length, 1, "the second does not");
assert.equal(refused[0].run.surahs.join(","), "113,114", "and the refused run is the one the plan built, not a re-grouped one");
assert.ok(refused[0].why.length > 0, "the refusal carries a sentence a person can read");

// 7. The grouping is untouched: the refusal rule decides what may be filmed, never what the plan groups.
assert.deepEqual(
  plan.map((run) => run.surahs),
  [[108, 109], [113, 114]],
  "the plan's own grouping is the same before and after the refusal rule",
);
