import assert from "node:assert/strict";

import {
  ADHKAR_REPETITION_SEPARATOR,
  AdhkarWindowRefusalError,
  adhkarNarrationText,
  adhkarRepetitionsForSeconds,
  adhkarRepetitionsInWindow,
  adhkarWindowRefusalSentence,
} from "../../src/features/videos/services/adhkar-repetition";
import { AUTO_FILM_MAX_SECONDS, AUTO_FILM_MIN_SECONDS } from "../../src/features/videos/services/video-auto-approval";

// The gate's window, both ends. A dhikr's film is the dhikr, so the count that decides its length is the
// only lever the factory has - and until 2027-01-01 the rule read the floor alone. That rule has a
// failure it cannot see: the smallest count that clears 25 seconds is often past the 30-second ceiling,
// because one repetition is a whole dhikr and the step between counts is that dhikr's own length. A dhikr
// of 15.9 seconds has no count inside the window at all - once is 15.9, twice is 31.8 - so the old rule
// chose twice and the gate refused the finished film at 31.8, and on a longer dhikr at 47.6.
const WINDOW = { floorSeconds: AUTO_FILM_MIN_SECONDS, ceilingSeconds: AUTO_FILM_MAX_SECONDS };
const text = (characters: number) => "ا".repeat(characters);

// ---- a dhikr long enough on its own is said once, whatever its count says ------------------------
const long = adhkarRepetitionsInWindow({ text: text(286), statedCount: 100, ...WINDOW });
assert.ok(long.fits, "a 26-second dhikr fits the window in one pass");
assert.equal(long.fits && long.repetitions, 1, "and repeating a dhikr that already fills the film would make a longer film than the dhikr");

// ---- a short dhikr that states a count is repeated only as far as the window needs ----------------
const short = adhkarRepetitionsInWindow({ text: text(150), statedCount: 100, ...WINDOW });
assert.ok(short.fits, "a 13.6-second dhikr that states 100 can be repeated into the window");
assert.equal(short.fits && short.repetitions, 2, "twice is 27.5 seconds, the smallest count that lands inside 25-30");
// seconds is optional now that the owner removed the window the fit measured, so it is narrowed here
// rather than read through a maybe-undefined: the assertion is about the length, and a fit without a
// length has nothing to assert.
const shortSeconds = short.fits ? short.seconds : undefined;
assert.ok(
  shortSeconds !== undefined && shortSeconds >= AUTO_FILM_MIN_SECONDS && shortSeconds <= AUTO_FILM_MAX_SECONDS,
  "and the count it answers really is inside the window",
);

// ---- a dhikr with no count, or whose every count overshoots, is not invented into one -------------
const noCount = adhkarRepetitionsInWindow({ text: text(100), statedCount: null, ...WINDOW });
assert.equal(noCount.fits, false, "a short dhikr that states no count is not repeated: the count is the dhikr's, not ours");
assert.equal(noCount.fits === false && noCount.reason, "no-stated-count");

const overshoot = adhkarRepetitionsInWindow({ text: text(175), statedCount: 3, ...WINDOW });
assert.equal(overshoot.fits, false, "a 15.9-second dhikr has no count inside the window: once is under, twice is 32.1");
assert.equal(overshoot.fits === false && overshoot.reason, "overshoots-ceiling");
assert.ok(overshoot.fits === false && overshoot.shortestSeconds < AUTO_FILM_MIN_SECONDS, "the refusal carries the length it fell short at");
assert.ok(overshoot.fits === false && overshoot.longestSeconds > AUTO_FILM_MAX_SECONDS, "and the length it overshot at");

const tooShort = adhkarRepetitionsInWindow({ text: text(62), statedCount: 3, ...WINDOW });
assert.equal(tooShort.fits, false, "62 characters said three times is 17.5 seconds, under the floor");
assert.equal(tooShort.fits === false && tooShort.reason, "cannot-reach-floor");

assert.equal(adhkarRepetitionsInWindow({ text: "   ", statedCount: 3, ...WINDOW }).fits, false, "no text is no film");

// ---- the same rule on measured audio -------------------------------------------------------------
// The estimate is a rate applied to characters and the voice does not keep it, so the render measures
// the narration it was given and asks the same question again. One pass of 9 seconds fits the window at
// three repetitions and not at two.
const measured = adhkarRepetitionsForSeconds({ onePassSeconds: 9, statedCount: 3, ...WINDOW });
assert.ok(measured.fits);
assert.equal(measured.fits && measured.repetitions, 3);
const measuredSeconds = measured.fits ? measured.seconds : undefined;
assert.ok(
  measuredSeconds !== undefined && measuredSeconds >= AUTO_FILM_MIN_SECONDS && measuredSeconds <= AUTO_FILM_MAX_SECONDS,
);

// A recording that measures 28 seconds fits as it is, and one that measures 15.9 has no count that does.
assert.equal(adhkarRepetitionsForSeconds({ onePassSeconds: 28, statedCount: 5, ...WINDOW }).fits, true);
const measuredOvershoot = adhkarRepetitionsForSeconds({ onePassSeconds: 15.9, statedCount: 3, ...WINDOW });
assert.equal(measuredOvershoot.fits, false);
assert.equal(measuredOvershoot.fits === false && measuredOvershoot.reason, "overshoots-ceiling");

// ---- the refusal is one sentence a person can act on, and it carries its numbers -----------------
const sentence = adhkarWindowRefusalSentence({
  reason: "overshoots-ceiling",
  statedCount: 3,
  shortestSeconds: 15.9,
  longestSeconds: 47.7,
  floorSeconds: AUTO_FILM_MIN_SECONDS,
  ceilingSeconds: AUTO_FILM_MAX_SECONDS,
});
assert.ok(sentence.includes(`${AUTO_FILM_MIN_SECONDS}-${AUTO_FILM_MAX_SECONDS}`), "the sentence names the window: " + sentence);
assert.ok(sentence.includes("15.9"), "and the length it measured: " + sentence);
const refusal = new AdhkarWindowRefusalError({
  reason: "overshoots-ceiling",
  statedCount: 3,
  shortestSeconds: 15.9,
  longestSeconds: 47.7,
  floorSeconds: AUTO_FILM_MIN_SECONDS,
  ceilingSeconds: AUTO_FILM_MAX_SECONDS,
});
assert.equal(refusal.message, sentence, "the error carries the same sentence the row will show");
assert.equal(refusal.reason, "overshoots-ceiling");

// ---- the narration is the dhikr said again, separated so the voice pauses rather than stutters ----
const three = adhkarNarrationText("سبحان الله وبحمده", 3);
assert.equal(three, ["سبحان الله وبحمده", "سبحان الله وبحمده", "سبحان الله وبحمده"].join(ADHKAR_REPETITION_SEPARATOR));
assert.equal(adhkarNarrationText("سبحان الله وبحمده", 1), "سبحان الله وبحمده");
assert.equal(adhkarNarrationText("  سبحان الله وبحمده  ", 1), "سبحان الله وبحمده");

console.log("adhkar-repetition: ok (the count lands inside the gate window or the row says which side it fell off)");
