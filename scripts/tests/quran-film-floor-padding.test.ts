import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import {
  QURAN_MIN_NARRATION_SECONDS,
  quranFilmFloorSeconds,
} from "../../src/features/videos/services/quran-verse-span";
import { resolveRenderDuration } from "../../src/features/videos/services/render-duration";

// The owner's rule, 23 December: the minute applies to the big surahs, and everything else publishes at
// its own length. In the code that distinction is span versus chapter, because it is the distinction the
// approval gate already makes - a span is held to QURAN_FILM_MIN_SECONDS, a chapter has no floor.

assert.equal(quranFilmFloorSeconds(true), QURAN_MIN_NARRATION_SECONDS, "a span is rendered up to the minute");
assert.equal(quranFilmFloorSeconds(false), 0, "a chapter is not padded at all");

// The renderer adds its own 0.8s end tail to any audio (render-duration.ts: desired = max(..., audio + 0.8,
// floor)). That is the picture not cutting on the last syllable, not a mechanism that reaches a length. So a
// chapter's film is its recitation plus that tail, and the floor never enters.

// Al-Ikhlas is 25.4 seconds. As a chapter it ships at 26.2; asked for the span floor it would be 60.
const ikhlasAsChapter = resolveRenderDuration(25.4, 18, 300, quranFilmFloorSeconds(false));
assert.equal(ikhlasAsChapter, 26.2, "Al-Ikhlas renders as its 25.4s recitation plus the 0.8s end tail");
assert.ok(ikhlasAsChapter < QURAN_MIN_NARRATION_SECONDS, "a short chapter is not padded to the minute");

const ikhlasAsSpan = resolveRenderDuration(25.4, 18, 300, quranFilmFloorSeconds(true));
assert.equal(ikhlasAsSpan, QURAN_MIN_NARRATION_SECONDS, "the same film as a span is still held to the minute");

// A long chapter is unchanged: Al-Fatiha is 58.8 seconds and now ships at 59.6, not topped up to 60.
const fatiha = resolveRenderDuration(58.8, 18, 300, quranFilmFloorSeconds(false));
assert.equal(Math.round(fatiha * 10) / 10, 59.6, "Al-Fatiha renders as its 58.8s recitation plus the end tail");
assert.ok(fatiha < QURAN_MIN_NARRATION_SECONDS, "and it is not topped up to the minute either");

// Al-Masad, one of tonight's films, is 43.5 seconds and would have been a 60-second film with 16.5 seconds
// of frozen picture.
assert.equal(Math.round(resolveRenderDuration(43.5, 18, 300, quranFilmFloorSeconds(false)) * 10) / 10, 44.3);

// And the worker asks this function rather than restating the rule, which is how the padding got there the
// first time. Both directions: the call is present, and the unconditional quran floor is gone.
// Through the comment stripper: a comment saying the floor comes from quranFilmFloorSeconds must not
// satisfy this, which is the rule the source-text ratchet enforces for every guard in the suite.
const worker = stripComments(
  readFileSync(new URL("../../scripts/jobs/template-video-automation.ts", import.meta.url).pathname, "utf8"),
);
assert.ok(worker.includes("quranFilmFloorSeconds("), "the render floor comes from quranFilmFloorSeconds");
assert.ok(
  !worker.includes('request.category === "quran" ? QURAN_MIN_NARRATION_SECONDS : 0'),
  "the unconditional quran floor is gone from the render",
);
