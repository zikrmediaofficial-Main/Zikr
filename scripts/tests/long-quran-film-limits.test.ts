/**
 * A film is measured against the ceiling it was given, and a film that is longer than the
 * short-format envelope says so on its own row.
 *
 * Until 2026-12-18 three places compared a film's length against the constant 135: the storyboard
 * builder, the caption builder, and the publish-side envelope. That was a stand-in for the longest
 * film the factory could make, not a fact about storyboards or captions, and it stopped being true
 * when the quran ceiling went to 300. These tests hold both directions: a 285-second quran film is
 * admitted where it is given that ceiling, and a 285-second adhkar film is still refused. Without
 * the second half, deleting the guards would pass.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { buildVideoStoryboard, DEFAULT_STORYBOARD_MAX_SECONDS } from "../../src/features/videos/services/video-storyboard";
import { buildVerifiedVideoCaptionTrack, DEFAULT_CAPTION_MAX_SECONDS } from "../../src/features/videos/services/video-audio-policy";
import { envelopeForRender } from "../../src/features/videos/services/legacy-render-envelope";
import { MEDIA_MAX_DURATION_SECONDS, MEDIA_MAX_LONG_FORM_SECONDS } from "../../src/features/videos/services/video-frame-diversity";
import { BUNDLED_QURAN_AUDIO, bundledQuranDurationSeconds } from "../../src/features/videos/services/bundled-quran-audio";

const AYAH = "مَثَلُ ٱلَّذِينَ حُمِّلُوا۟ ٱلتَّوْرَىٰةَ ثُمَّ لَمْ يَحْمِلُوهَا كَمَثَلِ ٱلْحِمَارِ يَحْمِلُ أَسْفَارًۢا";
const COMPOSITION = { lineChars: 26, linesPerPage: 3 };

// --- the storyboard ---

const storyboardInput = {
  requestId: "probe-long-quran",
  category: "quran",
  audience: "general" as const,
  durationSeconds: 285.848,
  assetTopic: "quran",
  templateAssetKey: null,
  visualTheme: null,
};

assert.throws(
  () => buildVideoStoryboard(storyboardInput as never),
  /Storyboard duration must be between 1 and 135 seconds/,
  "a caller that names no ceiling keeps the short-format bound",
);
assert.doesNotThrow(
  () => buildVideoStoryboard({ ...storyboardInput, maxDurationSeconds: 300 } as never),
  "a quran film given a 300-second ceiling builds its storyboard",
);
assert.throws(
  () => buildVideoStoryboard({ ...storyboardInput, category: "adhkar", maxDurationSeconds: 135 } as never),
  /Storyboard duration must be between 1 and 135 seconds/,
  "an adhkar film given its own 135-second ceiling still refuses a 285-second film",
);
assert.equal(DEFAULT_STORYBOARD_MAX_SECONDS, 135, "the default bound is unchanged for every caller that passes none");

// --- the captions ---

const captionInput = {
  approvedText: AYAH,
  audioDurationSeconds: 285.048,
  composition: COMPOSITION,
};

assert.throws(
  () => buildVerifiedVideoCaptionTrack(captionInput as never),
  /Caption audio duration must be greater than zero and no more than 135 seconds/,
  "a caller that names no ceiling keeps the short-format bound",
);
assert.doesNotThrow(
  () => buildVerifiedVideoCaptionTrack({ ...captionInput, maxDurationSeconds: 300 } as never),
  "a quran film given a 300-second ceiling builds its captions",
);
assert.throws(
  () => buildVerifiedVideoCaptionTrack({ ...captionInput, maxDurationSeconds: 135 } as never),
  /no more than 135 seconds/,
  "an adhkar film given its own 135-second ceiling still refuses a 285-second film",
);
assert.throws(
  () => buildVerifiedVideoCaptionTrack({ ...captionInput, audioDurationSeconds: 0, maxDurationSeconds: 300 } as never),
  /greater than zero/,
  "a corrupt zero is still refused whatever the ceiling",
);
assert.equal(DEFAULT_CAPTION_MAX_SECONDS, 135, "the default bound is unchanged for every caller that passes none");

// --- the publish-side envelope reads a fact about the film ---

assert.equal(
  envelopeForRender({ template_version: null, content: { longForm: true } }).maxDurationSeconds,
  MEDIA_MAX_LONG_FORM_SECONDS,
  "a film that says it is long-form is measured against the long-form envelope",
);
assert.equal(
  envelopeForRender({ template_version: "quran-short", content: { surahId: 62 } }).maxDurationSeconds,
  MEDIA_MAX_DURATION_SECONDS,
  "and a film that does not say so gets the stricter envelope, whatever its category",
);
assert.equal(
  envelopeForRender({ template_version: "quran-short", content: { surahId: 62 } }).lengthClass,
  "unknown",
  "which is recorded as undeclared rather than filed as a short",
);

// --- the quran row says which it is, from the chapter's own measured duration ---

const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
// The class is declared in one place now, at the writer, for every category: the quran branch no longer
// sets it inline, and the declaration's quran threshold is the same 135 the render applies to a
// short-format render. Two places declaring one fact is how they drift.
assert.doesNotMatch(
  worker,
  /longForm: true \}/,
  "the quran branch no longer declares the class on its own",
);
assert.match(
  worker,
  /const lengthClass = declaredLengthClass\(intendedSeconds, String\(payload\.category\)\);/,
  "the writer declares the class from the length it intends to be",
);
assert.match(
  worker,
  /longForm: lengthClass === "long"/,
  "and the row is written with that declaration, not with a default",
);
assert.match(
  worker,
  /maxDurationSeconds,\n\s+textScreen,/,
  "and the technical QA measurement is given the film's ceiling",
);
// The call gained arguments after the ceiling (the look override and the resolved bookends), so the
// literal tail that used to follow it no longer describes the call. What has to hold is that the
// ceiling is still handed over, immediately after the row it belongs to; a caller that drops it
// measures the audio against a constant that predates long chapters.
assert.match(
  worker,
  /request,\n\s+maxDurationSeconds,/,
  "makeAss carries the ceiling to the caption builder",
);

// The chapters this is for, taken from the bundle rather than typed, so the test follows the list:
// every bundled chapter over the short-format bound must fit the quran ceiling and mark itself long-form.
const longChapters = BUNDLED_QURAN_AUDIO.filter((surah) => surah.durationSeconds > DEFAULT_CAPTION_MAX_SECONDS);
assert.ok(longChapters.length > 0, "the bundle holds chapters longer than the short-format bound");
for (const surah of longChapters) {
  assert.ok(
    surah.durationSeconds <= 300,
    `surah ${surah.surahId} is over the short-format bound and inside the quran ceiling`,
  );
  assert.equal(
    bundledQuranDurationSeconds(surah.surahId),
    surah.durationSeconds,
    `surah ${surah.surahId}: the duration the row flag is set from is the bundled one`,
  );
}

console.log(`long quran film limits: ${longChapters.length} bundled chapters over 135 s build a storyboard, build captions, and mark themselves long-form; a 285 s adhkar film is still refused at both`);
