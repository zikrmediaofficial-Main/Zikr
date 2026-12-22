import assert from "node:assert/strict";
import {
  MEDIA_RELEASE_PATH_PREFIX,
  isTrustedGeneratedMediaUrl,
  resolveVideoMediaUrl,
} from "../../src/features/videos/services/video-media-contract";
import { assertCloudinaryVideoUrl, isGeneratedCloudinaryVideoUrl } from "../../src/features/videos/services/video-media-url";

const CLOUD = "dcuveyab9";
const RELEASE = "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/";
const FILM = RELEASE + "auto-adhkar-evening-16-eac91d5c8cfc9bb0-9112146d.mp4";
const CLOUDINARY_FILM = "https://res.cloudinary.com/" + CLOUD + "/video/upload/v1797739021/auto-adhkar-evening-16-eac91d5c8cfc9bb0.mp4";

// The host allowlist accepts the two places a master may live, and nothing wider.
assert.equal(isTrustedGeneratedMediaUrl(new URL(CLOUDINARY_FILM)), true, "Cloudinary stays trusted");
assert.equal(isTrustedGeneratedMediaUrl(new URL(FILM)), true, "our own media release is trusted");
assert.equal(isTrustedGeneratedMediaUrl(new URL("https://github.com/someone-else/repo/releases/download/v1/x.mp4")), false,
  "another repository's release is not trusted");
assert.equal(isTrustedGeneratedMediaUrl(new URL("https://github.com/zikrmediaofficial-Main/Zikr/blob/main/x.mp4")), false,
  "a repository file outside the media release is not trusted");
assert.equal(isTrustedGeneratedMediaUrl(new URL("http://github.com" + MEDIA_RELEASE_PATH_PREFIX + "x.mp4")), false,
  "plain HTTP is not trusted");
assert.equal(isTrustedGeneratedMediaUrl(new URL("https://user:pass@github.com" + MEDIA_RELEASE_PATH_PREFIX + "x.mp4")), false,
  "a URL carrying credentials is not trusted");
assert.equal(isTrustedGeneratedMediaUrl(new URL("https://169.254.169.254/latest/meta-data/")), false,
  "a link-local address is not trusted");

// A factory-generated row renders from either host, which is the whole point of the change:
// repointing the row is a database update, not a deploy, once the allowlist accepts the copy.
const row = (url: string) => ({
  slug: "zikr-test",
  metadata: { generator: "zikr_internal_video_factory", generatedVideoUrl: url, audience: "general" },
});
assert.equal(resolveVideoMediaUrl(row(FILM)), FILM, "a generated film on our release is renderable");
assert.equal(resolveVideoMediaUrl(row(CLOUDINARY_FILM)), CLOUDINARY_FILM, "a generated film on Cloudinary still renders");
assert.equal(resolveVideoMediaUrl(row("https://example.com/elsewhere.mp4")), null,
  "a generated film from an untrusted host is still refused");

// Social publishing accepts the copy as well, or a repointed row could never be re-published.
assert.equal(assertCloudinaryVideoUrl(FILM, "youtube"), FILM);
assert.equal(assertCloudinaryVideoUrl(CLOUDINARY_FILM, "youtube", CLOUD), CLOUDINARY_FILM);
assert.throws(() => assertCloudinaryVideoUrl("https://example.com/x.mp4", "youtube", CLOUD),
  /trusted/, "publishing still refuses an arbitrary host");
assert.throws(
  () => assertCloudinaryVideoUrl("https://res.cloudinary.com/other-cloud/video/upload/v1/x.mp4", "youtube", CLOUD),
  /configured Cloudinary cloud/,
  "a foreign Cloudinary tenant is still refused: the release host is the only addition",
);

// The queue still recognises a generated film by its asset name after the move.
assert.equal(isGeneratedCloudinaryVideoUrl(FILM, CLOUD), true);
assert.equal(isGeneratedCloudinaryVideoUrl(CLOUDINARY_FILM, CLOUD), true);
assert.equal(isGeneratedCloudinaryVideoUrl(RELEASE + "hud-v2-4b590d8a.mp4", CLOUD), false,
  "a film that is not an auto-generated asset is not claimed as one");

console.log("media release host: all assertions passed");
