import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  AUTO_FILM_MAX_SECONDS,
  AUTO_FILM_MIN_SECONDS,
  QURAN_FILM_MIN_SECONDS,
  declaredLengthClass,
} from "../../src/features/videos/services/video-auto-approval";
import { MEDIA_MAX_LONG_FORM_SECONDS } from "../../src/features/videos/services/video-frame-diversity";

// The gate reads a row's length class, and a row that says nothing is measured against the shorts window -
// which is how a 43-second story was refused at a 30-second ceiling it was never meant to meet. The seeder
// declares the class for every row it writes; the rows the factory has to rebuild were written before it
// did, so the render states the class from the narration it measured, and only when the row says nothing.

// ---- the class is a fact about the length, and its boundary is the shorts ceiling -----------------
assert.equal(declaredLengthClass(20.5, "adhkar"), "short", "a 20-second film is a short");
assert.equal(declaredLengthClass(30, "other"), "short", "exactly at the shorts ceiling is still a short");
assert.equal(declaredLengthClass(30.1, "other"), "long", "past it is long-form");
assert.equal(declaredLengthClass(50, "story"), "long", "a 50-second story is long-form, and was being measured as a short");
assert.equal(declaredLengthClass(0, "adhkar"), null, "an unknown length is not a class");

// ---- the envelopes this change does NOT move -----------------------------------------------------
assert.equal(AUTO_FILM_MIN_SECONDS, 20, "the non-quran shorts floor is 20 since 2027-01-01");
assert.equal(AUTO_FILM_MAX_SECONDS, 30, "and its ceiling is still 30");
assert.equal(QURAN_FILM_MIN_SECONDS, 60, "the quran recitation floor is untouched");
assert.equal(MEDIA_MAX_LONG_FORM_SECONDS, 300, "and the long-form ceiling the gate applies is still 300");
assert.ok(
  AUTO_FILM_MIN_SECONDS < QURAN_FILM_MIN_SECONDS,
  "the shorts floor is below the quran floor: they are different questions, not one number",
);

// ---- the render states the class, and only when the row says nothing ------------------------------
const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
assert.ok(
  worker.includes('typeof request.content?.longForm !== "boolean"'),
  "the render only declares a class the row does not already state",
);
assert.ok(
  worker.includes("longForm: measuredLengthClass === \"long\""),
  "and it declares it from the length it measured, by the same rule the seeder and the studio route use",
);
assert.ok(
  worker.includes("declaredLengthClass(audioDuration + RENDER_AUDIO_TAIL_SECONDS"),
  "the measurement is the narration plus the render's own tail, not an estimate",
);

// ---- a short-family film that cannot reach the floor says so instead of being rendered -------------
assert.ok(
  worker.includes('request.category !== "quran" && request.content?.longForm === false'),
  "every short-family film is held to the window, not only adhkar: a dua has no count to repeat itself to",
);
assert.ok(
  worker.includes("const shortFamilySeconds = audioDuration + RENDER_AUDIO_TAIL_SECONDS;"),
  "and it is measured on the audio the voice produced, not on an estimate",
);

console.log("length-class-at-render: ok (a row that declares nothing is classified by the length the render measured, and a short film that cannot reach the floor says why)");
