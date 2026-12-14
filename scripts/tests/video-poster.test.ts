import assert from "node:assert/strict";
import { resolveVideoPoster, isHookFramePosterEnabled } from "../../src/features/videos/services/video-media-url";

process.env.CLOUDINARY_CLOUD_NAME = "democloud";
const url = "https://res.cloudinary.com/democloud/video/upload/v1/zikr/videos/a.mp4";
assert.equal(isHookFramePosterEnabled({}), false, "off by default");
assert.equal(resolveVideoPoster(url, {}), "https://res.cloudinary.com/democloud/video/upload/so_0/v1/zikr/videos/a.jpg");
assert.equal(resolveVideoPoster(url, { VIDEO_THUMBNAIL_HOOK_FRAME_ENABLED: "true" }), "https://res.cloudinary.com/democloud/video/upload/so_1.6/v1/zikr/videos/a.jpg");
assert.equal(resolveVideoPoster("https://evil.example/video/upload/a.mp4", { VIDEO_THUMBNAIL_HOOK_FRAME_ENABLED: "true" }), null, "foreign hosts never get a poster");
assert.equal(resolveVideoPoster(null, {}), null);
console.log("Video poster contracts passed.");
assert.equal(isHookFramePosterEnabled({ VIDEO_THUMBNAIL_HOOK_FRAME: "true" }), true, "short Vercel name works");

// The home shelf asks for the hook frame cropped for a 16:9 card.
{
  const { hookFramePoster, POSTER_CARD_CROP } = await import("../../src/features/videos/services/video-media-url");
  assert.equal(POSTER_CARD_CROP, "c_fill,ar_16:9,g_north");
  assert.equal(
    hookFramePoster("https://res.cloudinary.com/zikr/video/upload/so_0/v1/auto-episode.jpg"),
    "https://res.cloudinary.com/zikr/video/upload/so_1.6,c_fill,ar_16:9,g_north/v1/auto-episode.jpg",
  );
  const once = hookFramePoster("https://res.cloudinary.com/zikr/video/upload/so_0/v1/a.jpg");
  assert.equal(hookFramePoster(once), once, "applying the rewrite twice changes nothing");
  assert.equal(
    hookFramePoster("https://i.ytimg.com/vi/abc/hqdefault.jpg"),
    "https://i.ytimg.com/vi/abc/hqdefault.jpg",
    "a non-Cloudinary poster is left alone",
  );
  assert.equal(hookFramePoster(null), null);
  assert.equal(hookFramePoster("   "), null);
  console.log("Home shelf poster contracts passed.");
}
