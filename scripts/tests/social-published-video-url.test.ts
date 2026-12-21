import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { test } from "node:test";
import { youtubeWatchUrlForPublishedQueueRow, YOUTUBE_WATCH_URL_PREFIX } from "../../src/features/social/services/social-published-video-url";

const CLOUDINARY_MASTER =
  "https://res.cloudinary.com/dcuveyab9/video/upload/v1797602316/auto-friday-quran-2026-12-18-5005118bfc64b487.mp4";
const CONFIRMED_YOUTUBE = { ok: true, platform: "youtube", remoteId: "gyygzU-nqUI" };

test("a published row leaves with the YouTube watch URL instead of a Cloudinary master", () => {
  assert.equal(
    youtubeWatchUrlForPublishedQueueRow(CLOUDINARY_MASTER, CONFIRMED_YOUTUBE),
    YOUTUBE_WATCH_URL_PREFIX + "gyygzU-nqUI",
  );
});

test("a row with no confirmed YouTube publication keeps the URL it has", () => {
  for (const youtubeResult of [
    undefined,
    null,
    {},
    { ok: false, remoteId: "gyygzU-nqUI" },
    { ok: true },
    { ok: true, remoteId: "" },
    { ok: true, remoteId: "not a video id" },
    "gyygzU-nqUI",
  ]) {
    assert.equal(
      youtubeWatchUrlForPublishedQueueRow(CLOUDINARY_MASTER, youtubeResult),
      null,
      `must not blank or rewrite the row for ${JSON.stringify(youtubeResult)}`,
    );
  }
  assert.equal(
    youtubeWatchUrlForPublishedQueueRow(null, CONFIRMED_YOUTUBE),
    null,
    "a row with no video_url at all is left alone",
  );
});

test("a confirmed result from another provider does not rewrite the row", () => {
  for (const youtubeResult of [
    { ok: true, platform: "facebook", remoteId: "gyygzU-nqUI" },
    { ok: true, platform: "Instagram", remoteId: "gyygzU-nqUI" },
    { ok: true, platform: "", remoteId: "gyygzU-nqUI" },
  ]) {
    assert.equal(
      youtubeWatchUrlForPublishedQueueRow(CLOUDINARY_MASTER, youtubeResult),
      null,
      `a ${JSON.stringify(youtubeResult.platform)} result is not this row's playback source`,
    );
  }
  assert.equal(
    youtubeWatchUrlForPublishedQueueRow(CLOUDINARY_MASTER, { ok: true, platform: "youtube", remoteId: "gyygzU-nqUI" }),
    YOUTUBE_WATCH_URL_PREFIX + "gyygzU-nqUI",
    "an explicitly YouTube result still rewrites",
  );
});

test("only a Cloudinary delivery URL is replaced, so a row that already points elsewhere keeps it", () => {
  for (const current of [
    YOUTUBE_WATCH_URL_PREFIX + "gyygzU-nqUI",
    "https://www.facebook.com/1730340718473469/posts/1730340718473469",
    "https://example.test/film.mp4",
    "/video-thumbs/auto-adhkar-morning-16.jpg",
    "http://res.cloudinary.com/dcuveyab9/video/upload/film.mp4",
    "",
  ]) {
    assert.equal(
      youtubeWatchUrlForPublishedQueueRow(current, CONFIRMED_YOUTUBE),
      null,
      `must not rewrite ${current || "(empty)"}`,
    );
  }
});

test("the publish path writes the watch URL with the published status", () => {
  const source = stripComments(readFileSync("src/features/social/services/social-publishing.ts", "utf8"));
  assert.match(source, /import \{ youtubeWatchUrlForPublishedQueueRow \} from "@\/features\/social\/services\/social-published-video-url"/);
  assert.match(source, /const publishedVideoUrl = youtubeWatchUrlForPublishedQueueRow\(item\.video_url, previous\.youtube\)/);
  assert.match(source, /const publishedVideoUrl = persistedStatus === "published"\s*\n\s*\? youtubeWatchUrlForPublishedQueueRow\(item\.video_url, mergedResults\.youtube\)/);
  const patches = source.match(/\.\.\.\(publishedVideoUrl \? \{ video_url: publishedVideoUrl \} : \{\}\)/g) ?? [];
  assert.equal(patches.length, 2, "both publish paths (recovery and provider result) must carry the video_url patch");
});
