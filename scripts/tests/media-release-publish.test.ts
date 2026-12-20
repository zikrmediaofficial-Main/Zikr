import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { assertPublishedMediaIsReleaseBacked } from "../../src/features/videos/services/video-media-contract";
import { isMediaReleaseAssetUrl, mediaFallbackRecord, MEDIA_RELEASE_TAG } from "../../src/features/videos/services/media-release-publish";

const RELEASE_MASTER =
  "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-adhkar-evening-16-eac91d5c8cfc9bb0-427498ee.mp4";
const RELEASE_POSTER =
  "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-adhkar-evening-16-eac91d5c8cfc9bb0-427498ee-poster.jpg";
const CLOUDINARY_POSTER =
  "https://res.cloudinary.com/dcuveyab9/video/upload/so_1.6,c_fill,ar_16:9,g_north/v1797753987/auto-4a06fd08.jpg";

test("a release-hosted film may be published with a release poster", () => {
  assert.doesNotThrow(() => assertPublishedMediaIsReleaseBacked({ videoUrl: RELEASE_MASTER, thumbnailUrl: RELEASE_POSTER }));
  assert.doesNotThrow(() => assertPublishedMediaIsReleaseBacked({ videoUrl: RELEASE_MASTER, thumbnailUrl: null }));
});

test("a release-hosted film cannot be published with a Cloudinary poster", () => {
  assert.throws(
    () => assertPublishedMediaIsReleaseBacked({ videoUrl: RELEASE_MASTER, thumbnailUrl: CLOUDINARY_POSTER }),
    /Cloudinary poster/,
  );
});

test("a Cloudinary master is left alone by the guard, so the fallback path still publishes", () => {
  assert.doesNotThrow(() => assertPublishedMediaIsReleaseBacked({
    videoUrl: "https://res.cloudinary.com/dcuveyab9/video/upload/v1/auto-x.mp4",
    thumbnailUrl: CLOUDINARY_POSTER,
  }));
  assert.doesNotThrow(() => assertPublishedMediaIsReleaseBacked({}));
});

test("the release uploader only accepts URLs on our own release", () => {
  assert.equal(isMediaReleaseAssetUrl(RELEASE_MASTER), true);
  for (const foreign of [
    "https://github.com/someone-else/repo/releases/download/v1/x.mp4",
    "https://res.cloudinary.com/dcuveyab9/video/upload/v1/x.mp4",
    "http://github.com/zikrmediaofficial-Main/Zikr/releases/download/v1/x.mp4",
    "",
  ]) {
    assert.equal(isMediaReleaseAssetUrl(foreign), false, `must not accept ${foreign}`);
  }
  assert.equal(MEDIA_RELEASE_TAG, "media-archive-2026-12-20");
});

test("the AI factory publishes the master and its poster to the release, with Cloudinary only as fallback", () => {
  const factory = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
  assert.match(factory, /publishGeneratedFilmToMediaRelease\(bytes, publicId, signal\)\.catch/);
  assert.match(factory, /name: assetName \+ "\.mp4"/);
  assert.match(factory, /name: assetName \+ "-poster\.jpg"/);
  assert.match(factory, /rendered\.posterUrl \?\? resolveCloudinaryVideoPoster\(rendered\.videoUrl\)/);
  assert.match(factory, /assertPublishedMediaIsReleaseBacked\(\{/);
  assert.match(factory, /scale=1080:-2,crop=1080:608:0:0/);
  assert.doesNotMatch(factory, /crop=iw:ih\*9\/16:0:0/, "a 1080x1920 master needs a 16:9 band, not a square crop squashed into the card");
});

test("a fallback to Cloudinary is recorded on the row, with the reason it happened", () => {
  const at = "2026-12-20T09:56:52.000Z";
  const fromError = mediaFallbackRecord(new Error("Media release upload failed (HTTP 502)"), at);
  assert.deepEqual(fromError, {
    host: "cloudinary",
    reason: "Media release upload failed (HTTP 502)",
    at,
  });
  assert.equal(mediaFallbackRecord("no GH_TOKEN or GITHUB_TOKEN for the media release.", at).reason,
    "no GH_TOKEN or GITHUB_TOKEN for the media release.");
  assert.equal(mediaFallbackRecord(undefined, at).reason, "the release upload failed without a message",
    "a fallback with no reason still says so rather than leaving the field empty");
  assert.equal(mediaFallbackRecord(new Error("   "), at).reason, "the release upload failed without a message");
  assert.equal(mediaFallbackRecord(new Error("x".repeat(900)), at).reason.length, 500,
    "the reason is bounded so a stack-shaped message cannot bloat the row");
  assert.equal(mediaFallbackRecord("why", at).at, at, "the record keeps the time the fallback happened");
});

test("the worker records the fallback instead of only warning about it", () => {
  const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
  assert.match(worker, /MEDIA RELEASE UPLOAD FAILED/, "the run output says it in words a log reader can find");
  assert.match(worker, /console\.error\(/, "a fallback is an error line, not a warning someone scrolls past");
  assert.equal((worker.match(/mediaFallback: rendered\.releaseFallback/g) ?? []).length, 2,
    "both the re-render refresh and a new catalog row carry the record");
  assert.match(worker, /releaseFallback: mediaFallbackRecord\(released\.reason\)/,
    "the reason the release upload threw is the reason the row carries");
});
