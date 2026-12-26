import assert from "node:assert/strict";

import {
  ADHKAR_REPETITION_SEPARATOR,
  adhkarNarrationText,
  adhkarRepetitionsToClearFloor,
} from "../../src/features/videos/services/adhkar-repetition";
import { AUTO_FILM_MIN_SECONDS } from "../../src/features/videos/services/video-auto-approval";

const FLOOR = AUTO_FILM_MIN_SECONDS;
// The pool's real dhikr, by the characters the estimator counts.
const TAWHID = "لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ".repeat(1);
const SAYYID_AL_ISTIGHFAR = "ا".repeat(286);
const SHORT_WITH_NO_COUNT = "ا".repeat(102);

// A dhikr long enough on its own is said once, whatever its count says: repeating a dhikr that
// already fills the film would make a longer film than the dhikr, which is not what a count means.
assert.equal(adhkarRepetitionsToClearFloor({ text: SAYYID_AL_ISTIGHFAR, statedCount: 1, floorSeconds: FLOOR }), 1);
assert.equal(adhkarRepetitionsToClearFloor({ text: SAYYID_AL_ISTIGHFAR, statedCount: 100, floorSeconds: FLOOR }), 1);

// A short dhikr that states a count is repeated to that count, and only as far as the floor needs.
const tawhid = adhkarRepetitionsToClearFloor({ text: TAWHID, statedCount: 100, floorSeconds: FLOOR });
assert.ok(tawhid !== null && tawhid > 1, "the tawhid dhikr is short and states 100, so it repeats: " + String(tawhid));
assert.ok(
  TAWHID.trim().length * (tawhid as number) / 11 >= FLOOR,
  "the repetitions must actually clear the floor",
);
assert.ok(
  TAWHID.trim().length * ((tawhid as number) - 1) / 11 < FLOOR,
  "and must be the smallest number that does, so the film is not longer than it needs to be",
);

// A short dhikr with no stated count is not repeated and is not invented into one.
assert.equal(
  adhkarRepetitionsToClearFloor({ text: SHORT_WITH_NO_COUNT, statedCount: null, floorSeconds: FLOOR }),
  null,
  "a dhikr that states no count must not be repeated: the count is the dhikr's, not ours",
);
assert.equal(adhkarRepetitionsToClearFloor({ text: SHORT_WITH_NO_COUNT, statedCount: 1, floorSeconds: FLOOR }), null);

// A stated count that cannot reach the floor is still a no, rather than a film the gate refuses.
assert.equal(
  adhkarRepetitionsToClearFloor({ text: "ا".repeat(62), statedCount: 3, floorSeconds: FLOOR }),
  null,
  "62 characters said three times is 16.9s, under the floor: the answer is no, not a refused render",
);

// The narration is the dhikr said again, separated so the voice pauses rather than stutters.
const three = adhkarNarrationText("سبحان الله وبحمده", 3);
assert.equal(three, ["سبحان الله وبحمده", "سبحان الله وبحمده", "سبحان الله وبحمده"].join(ADHKAR_REPETITION_SEPARATOR));
assert.equal(adhkarNarrationText("سبحان الله وبحمده", 1), "سبحان الله وبحمده");
assert.equal(adhkarNarrationText("  سبحان الله وبحمده  ", 1), "سبحان الله وبحمده");

console.log("adhkar-repetition: ok (the count is the dhikr's own, and the film says it that many times)");
