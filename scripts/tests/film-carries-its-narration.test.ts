/**
 * A truncated render and a short script are different faults, and the media gate cannot tell them
 * apart.
 *
 * On 2026-12-23 the 03:21Z run created two adhkar requests and both failed. The gate's own words were
 * "media: 12.3s long" and "media: 10.0s long, first frame luminance 11.8, 40% of frames move", against
 * a floor of AUTO_FILM_MIN_SECONDS = 25 for a film that declares the short length class. Read as a
 * refusal, that sentence says the film is too short. Read as a diagnosis, it says nothing at all:
 * a muxer that stopped early and a dhikr that is three seconds of speech produce the same line, and
 * the difference is the whole of the repair.
 *
 * The rows settle it. From video_generation_requests on 2026-12-23:
 *
 *   adhkar-morning:19   content.audio.durationSeconds 11.496   QA media.durationSeconds 12.3
 *   adhkar-evening:19   content.audio.durationSeconds  3.072   QA media.durationSeconds 10.0
 *
 * 12.3 is 11.496 plus the render's 0.8-second tail, so nothing was cut: the dhikr was 98 characters
 * and narrates in 11.5 seconds. The evening film is 10.0 because the render lifts a very short
 * narration to its own 10-second minimum, and a 10-second film of a three-second dhikr is the dark,
 * near-still picture the gate also refused (luma 11.8, motion 0.4). Both are content faults. Neither
 * is a truncation, and both were invisible as content faults because the gate's sentence was the only
 * thing recorded.
 *
 * So this file pins the two apart:
 *   1. a film shorter than the narration it plays is refused at the render, before upload, by name;
 *   2. a film that is longer than its narration is not refused here, however short the narration is,
 *      because that is the gate's business and the writer's, not the muxer's;
 *   3. the writer can know the floor before a render is spent, and says so.
 */
import assert from "node:assert/strict";

import {
  RENDER_NARRATION_TOLERANCE_SECONDS,
  assertFilmCarriesItsNarration,
  estimatedNarrationClearsFloor,
  estimatedNarrationSeconds,
  resolveRenderDuration,
} from "../../src/features/videos/services/render-duration";

// The two rows this file was written from, measured rather than remembered.
const MORNING_AUDIO_SECONDS = 11.496;
const MORNING_FILM_SECONDS = 12.3;
const EVENING_AUDIO_SECONDS = 3.072;
const EVENING_FILM_SECONDS = 10.0;

// The floor the gate applies to a film that declares the short length class.
const SHORT_FLOOR_SECONDS = 25;

// 1. The film the renderer makes is its narration plus the tail, so the film the row carried is the
//    film the render meant to make. This is the comparison the gate never made.
const resolvedForMorning = resolveRenderDuration(MORNING_AUDIO_SECONDS, 18, 60);
assert.ok(
  Math.abs(resolvedForMorning - (MORNING_AUDIO_SECONDS + 0.8)) < 1e-9,
  "the render's own length for an 11.496s narration is 12.296s, and the film measured 12.3s: the two agree, so nothing was cut",
);
assert.ok(
  Math.abs(resolvedForMorning - MORNING_FILM_SECONDS) < 0.01,
  "and it agrees with the film the QA measured to within a hundredth of a second",
);
assert.doesNotThrow(
  () => assertFilmCarriesItsNarration(MORNING_FILM_SECONDS, MORNING_AUDIO_SECONDS, "adhkar-morning:19"),
  "a 12.3s film carrying 11.496s of narration is a whole film, not a truncated one",
);

// 2. The evening row is the other shape: the film is much LONGER than its narration, because the
//    render lifts a short narration to its 10-second minimum. That is a short script, and this check
//    must not claim it is a truncation - the gate refuses it for the floor and that refusal is right.
assert.doesNotThrow(
  () => assertFilmCarriesItsNarration(EVENING_FILM_SECONDS, EVENING_AUDIO_SECONDS, "adhkar-evening:19"),
  "a 10.0s film carrying 3.072s of narration is longer than its audio, so it is not truncated; it is short because the dhikr is short",
);

// 3. The fault this exists for: a film that stops before its narration does. Same 11.496s narration,
//    a film that lost its last scene. This must throw, and the message must name both numbers so the
//    next reader does not have to go back to the row to know what happened.
assert.throws(
  () => assertFilmCarriesItsNarration(8.0, MORNING_AUDIO_SECONDS, "adhkar-morning:19"),
  (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    assert.match(message, /shorter than its own narration/, "the refusal says what the fault is");
    assert.match(message, /8\.00s/, "it names the film's length");
    assert.match(message, /11\.50s/, "it names the narration's length");
    assert.match(message, /truncated render/, "and it says this is a truncation, not a short script");
    assert.match(message, /adhkar-morning:19/, "and which film it was");
    return true;
  },
  "a film shorter than the audio it carries is refused at the render",
);

// 4. A film that loses only its tail is inside the tolerance, because the tail is 0.8s of fade and
//    container rounding is measured in tenths. The check has to be quiet about that or it becomes a
//    false alarm on every render.
assert.doesNotThrow(
  () => assertFilmCarriesItsNarration(MORNING_AUDIO_SECONDS, MORNING_AUDIO_SECONDS, "a film that lost only its tail"),
  "a film at exactly its narration's length is not a truncation",
);
assert.ok(RENDER_NARRATION_TOLERANCE_SECONDS >= 0.25 && RENDER_NARRATION_TOLERANCE_SECONDS <= 1,
  "the tolerance is a rounding allowance, not a licence to lose a second of speech");
assert.throws(
  () => assertFilmCarriesItsNarration(MORNING_AUDIO_SECONDS - 1, MORNING_AUDIO_SECONDS, "one second short"),
  /truncated render/,
  "a full second short is outside the tolerance and is refused",
);

// 5. A film with no narration to compare against is not this check's refusal: the audio gate refuses
//    a film with no audio of its own, and inventing a second refusal here would hide which gate spoke.
assert.doesNotThrow(
  () => assertFilmCarriesItsNarration(12.3, 0, "a film the audio gate will judge"),
  "no audio duration to compare against is the audio gate's case, not this one",
);

// 6. And the writer half: a script that cannot reach the floor is knowable before a render is spent.
//    The two dhikr that failed were 98 and 30 characters, which at the factory's measured rate are
//    8.9 and 2.7 seconds - both under the 25-second floor, so both were films that could not pass by
//    construction. A script that clears the floor is not skipped.
assert.ok(
  !estimatedNarrationClearsFloor("س".repeat(98), SHORT_FLOOR_SECONDS),
  "a 98-character dhikr is 8.9 seconds of narration against a 25-second floor: it cannot become a film that passes",
);
assert.ok(
  !estimatedNarrationClearsFloor("س".repeat(30), SHORT_FLOOR_SECONDS),
  "a 30-character dhikr is 2.7 seconds of narration: the same answer, and further from the floor",
);
assert.ok(
  estimatedNarrationClearsFloor("س".repeat(300), SHORT_FLOOR_SECONDS),
  "a 300-character script is 27.3 seconds and clears the floor, so the rule does not skip work that would have passed",
);
assert.ok(
  Math.abs(estimatedNarrationSeconds("س".repeat(98)) - 98 / 11) < 1e-9,
  "the estimate is the same measured rate the ceiling uses, so the two halves of the envelope cannot drift",
);
