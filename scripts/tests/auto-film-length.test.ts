/**
 * The auto-film length cap, and the three rules that keep it from becoming a truncation.
 *
 * On 2026-12-17 the views measurement put length first: across twenty factory films, films of 25
 * seconds or less had a median of 28.5 views and films longer than 25 a median of 3.0, and that
 * day's own batch differed in length alone (30/41/49 seconds against 345/120/72 views). So the
 * ceiling becomes a parameter the render reads rather than a constant buried in it.
 *
 * Three things this file pins down:
 *   1. the parameter exists, defaults to 60 since 2026-12-20, and cannot be set to something
 *      absurd by a typo;
 *   2. a narration that does not fit is REFUSED, with both numbers in the message - never cut;
 *   3. it is not the quran ceiling. A chapter film is 90 seconds for a different reason, and the
 *      two must not be collapsed into one number.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  AUTO_FILM_MAX_SECONDS_DEFAULT,
  MAX_AUTO_VIDEO_SECONDS,
  QURAN_MAX_VIDEO_SECONDS,
  autoFilmMaxSeconds,
  resolveRenderDuration,
} from "../../src/features/videos/services/render-duration";

// --- the parameter ---

assert.equal(AUTO_FILM_MAX_SECONDS_DEFAULT, 60, "the auto-film ceiling is 60 seconds by default since 2026-12-20");
assert.equal(autoFilmMaxSeconds(undefined), 60, "no setting means the default");
assert.equal(autoFilmMaxSeconds("25"), 25, "the cap is a parameter: 25 is honoured");
assert.equal(autoFilmMaxSeconds(30), 30, "and so is the old 30, for a caller that asks for it");
assert.equal(autoFilmMaxSeconds("9"), 60, "a typo below the floor falls back to the default");
assert.equal(autoFilmMaxSeconds("120"), 60, "and so does one above the standard ceiling: a typo must not make a two-minute film");
assert.equal(autoFilmMaxSeconds("abc"), 60);
assert.ok(AUTO_FILM_MAX_SECONDS_DEFAULT <= MAX_AUTO_VIDEO_SECONDS, "the auto cap cannot exceed the 60-second standard ceiling");

// The refusal rule below is tested against an explicit 30, not against the default: what has to
// hold is that a cap refuses rather than truncates, whichever number the cap carries.
const SHORT_CAP = 30;

// --- the cap applies, and it refuses rather than truncates ---

assert.ok(Math.abs(resolveRenderDuration(20, 18, AUTO_FILM_MAX_SECONDS_DEFAULT) - 20.8) < 1e-9, "a 20-second narration fits and keeps its tail");
assert.ok(Math.abs(resolveRenderDuration(10, 18, AUTO_FILM_MAX_SECONDS_DEFAULT) - 10.8) < 1e-9, "a short narration keeps its own length plus the tail, not the target");
assert.ok(Math.abs(resolveRenderDuration(29.1, 18, SHORT_CAP) - 29.9) < 1e-9, "29.1 seconds of speech fits under a 30-second cap");
assert.ok(Math.abs(resolveRenderDuration(44.3, 18, AUTO_FILM_MAX_SECONDS_DEFAULT) - 45.1) < 1e-9, "a 44.3-second narration, the prophets episode that failed on 2026-12-20, fits under the 60-second default");

// The rule that matters: a narration that does not fit fails the render. Cutting it would cut a
// verse mid-ayah, which is the same class of defect as publishing an unlicensed recording.
const tooLong = (() => {
  try {
    resolveRenderDuration(29.5, 18, SHORT_CAP);
    return null;
  } catch (error) {
    return error as Error;
  }
})();
assert.ok(tooLong, "29.5 seconds of speech needs 30.3 and must be refused, not trimmed to fit");
assert.match(tooLong.message, /30\.0/, "the refusal names the ceiling");
assert.match(tooLong.message, /30\.3/, "and the length the audio actually needs");
assert.match(tooLong.message, /لا يُقص الصوت/, "and says plainly that the audio is not cut");
assert.throws(() => resolveRenderDuration(49, 18, SHORT_CAP), /التعليق أطول/, "a 49-second film is refused under a 30-second cap");
assert.throws(() => resolveRenderDuration(61, 18, AUTO_FILM_MAX_SECONDS_DEFAULT), /التعليق أطول/, "and a 61-second film is refused under the 60-second default");
assert.ok(Math.abs(resolveRenderDuration(49, 18, MAX_AUTO_VIDEO_SECONDS) - 49.8) < 1e-9, "and the same film is allowed where the ceiling is 60, so the cap is the only thing that changed");

// --- the two ceilings are different numbers for different reasons ---

assert.notEqual(QURAN_MAX_VIDEO_SECONDS, AUTO_FILM_MAX_SECONDS_DEFAULT, "the quran ceiling is not the auto ceiling");
assert.equal(QURAN_MAX_VIDEO_SECONDS, 300, "the quran ceiling admits the long licensed chapters");
assert.ok(Math.abs(resolveRenderDuration(85, 18, QURAN_MAX_VIDEO_SECONDS) - 85.8) < 1e-9, "a whole chapter at 85 seconds still films under the quran ceiling");
assert.ok(Math.abs(resolveRenderDuration(285.048, 18, QURAN_MAX_VIDEO_SECONDS) - 285.848) < 1e-9, "Al-Jumu'ah at 285.048 s films under the quran ceiling");
assert.throws(() => resolveRenderDuration(285.048, 18, AUTO_FILM_MAX_SECONDS_DEFAULT), /التعليق أطول/, "and the same chapter is still refused under the 30-second auto ceiling, so the two ceilings did not merge");
assert.throws(() => resolveRenderDuration(301, 18, QURAN_MAX_VIDEO_SECONDS), /التعليق أطول/, "a chapter past 300 s is still refused: the quran ceiling is a ceiling");

const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
// The ceiling is no longer a ladder of literals in the worker: it comes from the duration table by
// class, which is the only place a number may be written (see duration-ceilings.test.ts, which fails
// on a literal anywhere else). This asserts the worker still reads it there rather than restating it.
assert.match(
  worker,
  /const maxDurationSeconds = renderEnvelopeSeconds\(resolveVideoDurationClass\(\{/,
  "the worker picks the ceiling by class from the duration table, and the auto ceiling is the parameter rather than a literal",
);
assert.ok(
  worker.includes("autoFilmMaxSeconds()"),
  "the auto ceiling is read through the parameter, so it can move without editing the render",
);

console.log("auto film length: the cap is a parameter, it refuses rather than truncates, and it is not the quran ceiling.");
