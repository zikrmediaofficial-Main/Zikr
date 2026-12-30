import assert from "node:assert/strict";
import { LAYL_EPISODES, LAYL_MAX_DURATION_SECONDS } from "../../src/features/videos/data/layl-program";
import {
  HADY_BEATS,
  LAYL_BEATS,
  NARRATION_WORDS_PER_MINUTE,
  buildHadySectionSheet,
  buildLaylBeatSheet,
  movementPlan,
  wordsToSeconds,
} from "../../src/features/videos/services/programme-beats";

// The rate is the measured one now, and this assertion used to pin 90 - a number nothing recorded a
// reason for, that matched neither the render budget (120) nor the Hady show (150).
assert.equal(NARRATION_WORDS_PER_MINUTE, 120, "the beat sheet must read the measured rate the duration contract uses");
assert.equal(wordsToSeconds(120), 60);

// Hadi's budgets are the owner's numbers, not ours to drift.
assert.deepEqual(HADY_BEATS.map((beat) => beat.words), [[24, 48], [55, 90], [105, 160], [34, 62], [18, 38]]);

// Every Layl episode must produce a complete five-beat sheet that fits the programme ceiling.
// The ceiling is read from the programme source, not restated here: layl-program.ts moved it
// to three minutes on 2026-12-22, and a literal 120 in this test would fail every episode
// the programme deliberately lengthened to reach two minutes of real narration.
for (const episode of LAYL_EPISODES) {
  const sheet = buildLaylBeatSheet(episode.script);
  assert.equal(sheet.beats.length, LAYL_BEATS.length);
  assert.ok(sheet.paragraphCount >= 3, `episode ${episode.number} must report how its paragraphs map to beats`);
  assert.ok(
    sheet.totalSeconds <= LAYL_MAX_DURATION_SECONDS,
    `episode ${episode.number} beat sheet is ${sheet.totalSeconds}s, over the ${LAYL_MAX_DURATION_SECONDS}s programme ceiling`,
  );
  // Every beat that has no text says why. Episodes written to the five-beat shape report
  // complete; the six that are still one block report where the missing part is.
  assert.ok(sheet.beats.every((beat) => beat.count > 0 || Boolean(beat.note)), `episode ${episode.number} has an unexplained empty beat`);
}

// A section that has no documented material stays empty and says so, rather than being filled.
const empty = buildHadySectionSheet({ hook: "افتتاحية قصيرة", advice: "", story: "", reflection: "", closing: "" });
assert.equal(empty.beats[1].count, 0);
assert.match(empty.beats[1].note ?? "", /فاضي بقصد/);
assert.match(empty.beats[0].note ?? "", /أقصر من الحد/);

// The movement plan is what decides whether a still can carry the episode.
const plan = movementPlan(LAYlOrHady());
function LAYlOrHady() { return LAYL_BEATS; }
assert.deepEqual(plan.still.map((beat) => beat.id), ["story"], "only the story beat may be rendered as a still");
assert.ok(plan.moving.some((beat) => beat.movement === "lantern"), "the source beat must lift the lantern, not stand still");

console.log("Programme beat sheet contract tests passed.");
