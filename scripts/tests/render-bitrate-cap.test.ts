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
assert.ok(resolveRenderVideoBitrateCap(600, false) >= 1_200_000);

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
