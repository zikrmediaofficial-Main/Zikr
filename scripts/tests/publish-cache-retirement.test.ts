import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  bumpPublicCacheVersion,
  retireCacheForPublishOutcome,
  retirePublicCacheForVideo,
  videoPublishPaths,
  warmPublicPaths,
  type CacheRetirementDeps,
} from "../../src/features/social/services/publish-cache-retirement";

/**
 * A published video has to become a visible one.
 *
 * The film published at 20:47 with published = true and its youtube_id on the catalog row, the
 * listing query returned it at rank 1, and /videos kept serving the render from before it existed,
 * because nothing retired the Worker's version-keyed cache. These assertions hold the two halves
 * of the fix: a successful publish retires the cache, and nothing else does - a bump on a failed
 * or held item would retire every cached page for a video that is not there.
 */

type Call = { url: string; body?: string };

function deps(overrides: Partial<CacheRetirementDeps> = {}, calls: Call[] = []): CacheRetirementDeps {
  return {
    patchVersion: async body => {
      calls.push({ url: "/rest/v1/content_cache_version?id=eq.public-pages", body: JSON.stringify(body) });
      return [{ id: "public-pages", version: body.version }];
    },
    readSlug: async () => "zikr-36f8a418",
    fetchImpl: async (url: string) => {
      calls.push({ url });
      return { status: 200 };
    },
    siteUrl: "https://site.test",
    now: () => 1_767_000_000_000,
    ...overrides,
  };
}

// 1. A published video bumps the version row once and warms the listing plus the item's own pages.
{
  const calls: Call[] = [];
  const result = await retireCacheForPublishOutcome(
    "published",
    { contentType: "video", contentId: "b7f29297" },
    deps({}, calls),
  );
  assert.ok(result && result.ok === true, "a published video must retire the cache");
  assert.equal(result.ok && result.version, "1767000000000");
  const patches = calls.filter(call => call.url.includes("content_cache_version"));
  assert.equal(patches.length, 1, "exactly one version bump per publish");
  const body = JSON.parse(patches[0].body ?? "{}");
  assert.equal(body.version, 1_767_000_000_000, "the version is the clock, not a read-modify-write");
  assert.equal(body.updated_at, new Date(1_767_000_000_000).toISOString());
  const warmed = calls.filter(call => !call.url.includes("content_cache_version")).map(call => call.url);
  assert.deepEqual(warmed, [
    "https://site.test/videos",
    "https://site.test/en/videos",
    "https://site.test/videos/zikr-36f8a418",
    "https://site.test/en/videos/zikr-36f8a418",
  ]);
}

// 2. Every outcome that is not a publish retires nothing - no bump, no warm, no request at all.
for (const outcome of ["failed", "deferred", "approval_blocked", "auth_blocked"] as const) {
  const calls: Call[] = [];
  const result = await retireCacheForPublishOutcome(
    outcome,
    { contentType: "video", contentId: "b7f29297" },
    deps({}, calls),
  );
  assert.equal(result, null, `${outcome} must not retire the cache`);
  assert.equal(calls.length, 0, `${outcome} must not make a single request`);
}

// 3. A published row that is not a video changes no video page, so it retires nothing here. The
//    article publisher owns its own cache retirement.
{
  const calls: Call[] = [];
  const result = await retireCacheForPublishOutcome(
    "published",
    { contentType: "article", contentId: "a1" },
    deps({}, calls),
  );
  assert.equal(result, null);
  assert.equal(calls.length, 0);
}

// 4. A PATCH that matched no row is not a bump. It is loud, and it does not throw into a publish
//    that already happened on the channel.
{
  await assert.rejects(
    () => bumpPublicCacheVersion(deps({ patchVersion: async () => [] })),
    /matched no row/,
  );
  const result = await retireCacheForPublishOutcome(
    "published",
    { contentType: "video", contentId: "b7f29297" },
    deps({ patchVersion: async () => [] }),
  );
  assert.ok(result && result.ok === false, "a silent non-bump must be reported as a failure");
  assert.match(result.ok === false ? result.reason : "", /matched no row/);
}

// 5. A page that will not warm is reported and does not undo the retirement: the bump already
//    retired every entry, so the page still re-renders on its next request.
{
  const result = await retirePublicCacheForVideo(
    { contentId: "b7f29297" },
    deps({
      fetchImpl: async (url: string) => ({ status: url.endsWith("/en/videos") ? 503 : 200 }),
    }),
  );
  assert.equal(result.ok, true);
  assert.equal(result.ok && result.warmed, 3);
  assert.deepEqual(result.ok && result.failed, ["/en/videos"]);
}

// 6. With no site URL the bump still happens and nothing is warmed - a warm is an optimisation,
//    the bump is the fix.
{
  const calls: Call[] = [];
  const result = await retirePublicCacheForVideo({ contentId: "b7f29297" }, deps({ siteUrl: "" }, calls));
  assert.equal(result.ok, true);
  assert.equal(calls.filter(call => call.url.includes("content_cache_version")).length, 1);
  assert.equal(calls.filter(call => call.url.startsWith("http")).length, 0);
}

// 7. Paths: the listing is always warmed, the item's pages only when the slug resolves.
{
  assert.deepEqual(videoPublishPaths(null), ["/videos", "/en/videos"]);
  assert.deepEqual(videoPublishPaths("a b"), ["/videos", "/en/videos", "/videos/a%20b", "/en/videos/a%20b"]);
}

// 8. Wiring: the queue drain goes through the wrapper, so the production path cannot skip it.
{
  const job = readFileSync(resolve(process.cwd(), "scripts/jobs/social-publishing.ts"), "utf8");
  assert.ok(
    job.includes("processSocialPublishItemAndRetireCache("),
    "the queue drain must publish through the wrapper that retires the cache",
  );
  assert.ok(
    !/await processSocialPublishItem\(/.test(job),
    "the drain must not call the bare publish function, which retires nothing",
  );
  const service = readFileSync(resolve(process.cwd(), "src/features/social/services/social-publishing.ts"), "utf8");
  const wrapperStart = service.indexOf("export async function processSocialPublishItemAndRetireCache");
  assert.ok(wrapperStart > 0, "the wrapper must exist");
  const wrapper = service.slice(wrapperStart, wrapperStart + 900);
  assert.ok(wrapper.includes("retireCacheForPublishOutcome(outcome"), "the wrapper must pass the outcome, not a guess");
}

console.log("publish cache retirement: 8 groups of assertions passed");
