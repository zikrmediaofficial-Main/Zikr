import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { assertPublishedMediaIsReleaseBacked } from "../../src/features/videos/services/video-media-contract";
import { MediaReleaseStorageError, isMediaReleaseAssetUrl, mediaFallbackRecord, MEDIA_RELEASE_TAG, storeGeneratedFilm } from "../../src/features/videos/services/media-release-publish";
import { classifyRequestRejection } from "../../src/features/videos/services/video-request-rejection";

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
  assert.match(factory, /uploadToRelease: \(\) => publishGeneratedFilmToMediaRelease\(bytes, publicId, signal\)/,
    "the release is attempted first, through the shared storeGeneratedFilm");
  assert.doesNotMatch(factory, /uploadToCloudinary:/,
    "there is no second uploader: a release failure is a refusal on the row, not a metered upload");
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

test("a film is stored on the release without Cloudinary being touched", async () => {
  const stored = await storeGeneratedFilm({
    uploadToRelease: async () => ({ videoUrl: RELEASE_MASTER, posterUrl: RELEASE_POSTER, bytes: 1234 }),
  });
  assert.deepEqual(stored, { secureUrl: RELEASE_MASTER, bytes: 1234, posterUrl: RELEASE_POSTER, releaseFallback: null });
});

test("a release-hosted film needs no Cloudinary configuration at all", async () => {
  const stored = await storeGeneratedFilm({
    uploadToRelease: async () => ({ videoUrl: RELEASE_MASTER, posterUrl: null, bytes: 10 }),
  });
  assert.equal(stored.secureUrl, RELEASE_MASTER);
  assert.equal(stored.releaseFallback, null);
});


test("a failed release stores nothing and carries the release's own reason", async () => {
  const seen: string[] = [];
  await assert.rejects(
    () => storeGeneratedFilm({
      uploadToRelease: async () => {
        seen.push("release");
        throw new Error("Media release upload failed (HTTP 502)");
      },
    }),
    (error: unknown) => {
      assert.ok(error instanceof MediaReleaseStorageError, "the failure is the module's own type, so the worker can name it");
      assert.equal(error.reason, "Media release upload failed (HTTP 502)", "the row carries the release's words, not a summary");
      assert.match(error.message, /did not take the film/);
      return true;
    },
  );
  assert.deepEqual(seen, ["release"], "the release was attempted, and nothing else was");
});

test("the worker has one uploader, and no metered upload to fall back to", () => {
  const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
  assert.match(worker, /uploadToRelease: \(\) => publishGeneratedFilmToMediaRelease\(bytes, publicId, signal\)/,
    "the release is the uploader");
  assert.equal(worker.includes("uploadToCloudinary"), false,
    "the metered uploader is gone from the worker, not merely unused");
  assert.equal(worker.includes("api.cloudinary.com"), false,
    "and no code path in the worker can post a film to the metered account");
  assert.equal(worker.includes("MEDIA RELEASE UPLOAD FAILED"), false,
    "a release failure no longer announces itself as a fallback, because there is none");
});

test("a release that refuses for a reason no retry fixes is terminal, and a 5xx is not", () => {
  const missingToken = classifyRequestRejection(
    "the media release did not take the film: No GH_TOKEN or GITHUB_TOKEN for the media release.",
  );
  assert.equal(missingToken.terminal, true, "a missing token does not appear on the third attempt");
  assert.equal(missingToken.status, "failed", "so the row stops on the attempt that produced it");
  assert.match(missingToken.summary ?? "", /مستودع الوسائط/, "and the panel says what happened, in Arabic");

  const forbidden = classifyRequestRejection("the media release did not take the film: Media release upload failed (HTTP 403): {}");
  assert.equal(forbidden.terminal, true, "a 403 is a refusal, not a hiccup");

  const server = classifyRequestRejection("the media release did not take the film: Media release upload failed (HTTP 503): {}");
  assert.equal(server.terminal, false, "a 5xx may well succeed on the next attempt");
  assert.equal(server.status, null, "and it keeps the retry state rather than claiming a terminal one");
  assert.match(server.summary ?? "", /كلاوديناري/, "the panel says plainly that nothing went to Cloudinary instead");
});
