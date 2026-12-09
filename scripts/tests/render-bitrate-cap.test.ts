import assert from "node:assert/strict";
import {
  RENDER_SIZE_CEILING_BYTES,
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
