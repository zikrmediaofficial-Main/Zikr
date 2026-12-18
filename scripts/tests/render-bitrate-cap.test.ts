import assert from "node:assert/strict";
import {
  RENDER_SIZE_CEILING_BYTES,
  resolveRenderDuration,
  resolveRenderVideoBitrateCap,
} from "../../src/features/videos/services/render-duration";

// A short automated clip keeps the full quality ceiling; the derived budget must
// never push quality below it for content that already fits the storage ceiling.
assert.equal(resolveRenderVideoBitrateCap(18, true), 8_000_000);
assert.equal(resolveRenderVideoBitrateCap(18, false), 10_000_000);
assert.equal(resolveRenderVideoBitrateCap(45, true), 8_000_000);

// A two-minute Layl episode cannot spend 8 Mbps and still fit under 50 MiB, so the
// ceiling drops to whatever the storage ceiling allows for its own length.
const longEpisode = resolveRenderVideoBitrateCap(120, true);
assert.ok(longEpisode < 8_000_000, "a two-minute render must not keep the short-form ceiling");
assert.ok(
  (longEpisode * 120) / 8 <= RENDER_SIZE_CEILING_BYTES,
  "the derived ceiling must keep a two-minute render inside the storage ceiling",
);

// Degenerate durations must not produce a zero or negative encoder rate.
assert.equal(resolveRenderVideoBitrateCap(0, true), 8_000_000);
assert.equal(resolveRenderVideoBitrateCap(Number.NaN, true), 8_000_000);
assert.ok(resolveRenderVideoBitrateCap(600, false) >= 400_000);

// The file is video PLUS audio, and the ceiling applies to the file. A 285.9-second film encoded at
// 1,408,650 bps - the budget this function used to return for that length - arrived at 54,318,200 bytes
// against a 50 MiB object limit, because the audio was never in the sum and the 1.2 Mbps floor overrode
// the arithmetic on any long film. Every length now has to leave room for both tracks and for a real
// encoder overshooting on a hard scene.
const OBJECT_LIMIT_BYTES = 50 * 1024 * 1024;
for (const seconds of [18, 45, 120, 285.9, 300, 600]) {
  for (const vertical of [true, false]) {
    const video = resolveRenderVideoBitrateCap(seconds, vertical);
    const fileBytes = ((video + 128_000) * seconds) / 8;
    assert.ok(
      fileBytes <= OBJECT_LIMIT_BYTES,
      `${seconds}s ${vertical ? "vertical" : "wide"} would be ${(fileBytes / 1048576).toFixed(1)} MiB, over the ${OBJECT_LIMIT_BYTES / 1048576} MiB object limit`,
    );
  }
}

console.log("Render bitrate ceiling contract passed.");

// A length refusal is read by the operator in the saved-videos list, so it must say so
// in Arabic and name both numbers rather than leaving an English code.
assert.throws(
  () => resolveRenderDuration(63.2, 25, 60),
  (error: Error) => {
    assert.match(error.message, /أطول من حد الفيديو الآلي/);
    assert.match(error.message, /64\.0/);
    assert.match(error.message, /60\.0/);
    assert.ok(!/[A-Za-z]{4,}/.test(error.message), "The refusal must not fall back to English prose.");
    return true;
  },
);
assert.equal(
  Number(resolveRenderDuration(42.4, 25, 60).toFixed(1)),
  43.2,
  "A narration inside the limit still renders with its tail.",
);
