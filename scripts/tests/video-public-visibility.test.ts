/**
 * The rule that decides whether a video row may be listed and rendered, called with fixtures.
 *
 * Why this exists: the previous guard for this rule read the source of `getPublishedVideoSlugs` and
 * asserted that a particular identifier appeared in it. When the list was rewritten to delegate to a
 * shared predicate, that guard failed on a correct change, and the guard was widened to accept either
 * spelling. A widened source matcher passes for every future refactor and still cannot say whether a
 * hidden film is actually excluded - it measures the text, not the behaviour.
 *
 * These cases call the function. They fail if the exclusion is removed, and they pass if the function is
 * rewritten, because they never look at how it is written.
 *
 * Run with: tsx scripts/tests/video-public-visibility.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  isPubliclyServedVideo,
  selectPubliclyServedVideoSlugs,
} from "../../src/features/videos/services/video-public-visibility";

// A row the media contract resolves. The resolver reads the URL out of metadata, not off the row, and
// for a factory row it only trusts the media release host - so the fixture has to be shaped the way a
// real row is, or the test would be asserting against a row the application never sees.
const servedMedia = {
  metadata: { videoUrl: "https://zikrmediaofficial.dpdns.org/media/releases/v1/example.mp4" },
};

const servedFactoryMedia = {
  metadata: {
    generator: "zikr_internal_video_factory",
    mediaState: "published",
    audience: "general",
    generatedVideoUrl:
      "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/v1.1.24/example.mp4",
  },
};

const fixtures: Array<Record<string, unknown>> = [
  // Served: published, no audience marker (legacy general), media present.
  { slug: "served-legacy", published: true, metadata: { ...servedMedia.metadata } },
  // Served: published, audience explicitly general, media present.
  { slug: "served-general", published: true, metadata: { ...servedMedia.metadata, audience: "general" } },
  // Served: a factory row whose media sits on the release host.
  { slug: "served-factory", published: true, metadata: { ...servedFactoryMedia.metadata } },
  // Not served: hidden from the site by metadata, even though it has media and is published.
  { slug: "hidden-by-metadata", published: true, metadata: { ...servedMedia.metadata, siteHidden: true } },
  // Not served: published, but nothing to render.
  { slug: "published-without-media", published: true, metadata: {}, youtube_id: null, video_url: null },
  // Not served: kids audience is not part of the public list.
  { slug: "kids-only", published: true, metadata: { ...servedMedia.metadata, audience: "kids" } },
  // Not served: unpublished.
  { slug: "unpublished", published: false, metadata: { ...servedMedia.metadata } },
  // Not served: no slug at all.
  { slug: "   ", published: true, metadata: { ...servedMedia.metadata } },
];

test("the list excludes a siteHidden film and keeps a published visible one", () => {
  const slugs = selectPubliclyServedVideoSlugs(fixtures).map((row) => row.slug);

  assert.ok(
    !slugs.includes("hidden-by-metadata"),
    "a film hidden by siteHidden metadata must not be listed, whatever the predicate is called",
  );
  assert.ok(
    slugs.includes("served-general"),
    "a published, general-audience film with media must be listed",
  );
});

test("the list excludes every row that cannot render, and only those", () => {
  const slugs = selectPubliclyServedVideoSlugs(fixtures).map((row) => row.slug);
  assert.deepEqual(slugs.sort(), ["served-factory", "served-general", "served-legacy"]);
});

test("each condition on its own decides the answer", () => {
  assert.equal(isPubliclyServedVideo({ slug: "a", published: true, metadata: { ...servedMedia.metadata } }), true);
  assert.equal(
    isPubliclyServedVideo({ slug: "a", published: true, metadata: { ...servedMedia.metadata, siteHidden: true } }),
    false,
    "siteHidden alone must exclude",
  );
  assert.equal(
    isPubliclyServedVideo({ slug: "a", published: true, metadata: { ...servedMedia.metadata, audience: "kids" } }),
    false,
    "a non-general audience alone must exclude",
  );
  assert.equal(
    isPubliclyServedVideo({ slug: "a", published: true, metadata: {}, video_url: null, youtube_id: null }),
    false,
    "no media alone must exclude",
  );
  assert.equal(
    isPubliclyServedVideo({ slug: "a", published: false, metadata: { ...servedMedia.metadata } }),
    false,
    "unpublished alone must exclude",
  );
});

// The live videos table has no video_url column; public media is resolved from youtube_id and metadata.
// Keep the slug query aligned with the deployed schema so a bad projection cannot turn the whole
// public video-slug catalogue into HTTP 400 responses.
const videoService = readFileSync("src/features/videos/services/videos.ts", "utf8");
assert.match(videoService, /select=slug,published,youtube_id,thumbnail_url,metadata&published=eq\.true/);
assert.doesNotMatch(videoService, /select=slug,published,youtube_id,video_url/);

console.log("video public visibility: siteHidden, audience, media and published each decide on their own.");
