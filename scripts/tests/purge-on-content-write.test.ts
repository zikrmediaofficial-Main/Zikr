import assert from "node:assert/strict";
import {
  retirePublicPaths,
  retirePublicCacheForVideo,
  type CacheRetirementDeps,
} from "../../src/features/social/services/publish-cache-retirement";

// On 2026-12-20 a row was changed and the version bumped, and the page did not change for the
// reader: the edge answered both fetches from its own copy (cf-cache-status HIT, no x-zikr-cache),
// so the Worker never ran and the token had nothing to retire. Only a purge reaches the edge.
//
// The rule these tests pin: bump, then purge, then warm - in that order, for whatever paths the
// caller names - and a purge that fails is a failure, not a log line.

function deps(order: string[], overrides: Partial<CacheRetirementDeps> = {}): CacheRetirementDeps {
  return {
    patchVersion: async () => {
      order.push("bump");
      return [{ version: 42 }];
    },
    readSlug: async () => "a-film",
    purgePaths: async (paths) => {
      order.push(`purge:${[...paths].join(",")}`);
      return { purged: paths.length, requested: paths.length };
    },
    fetchImpl: async (url) => {
      order.push(`warm:${new URL(url).pathname}`);
      return new Response("ok", { status: 200 });
    },
    siteUrl: "https://example.test",
    now: () => 42,
    ...overrides,
  };
}

{
  const order: string[] = [];
  const result = await retirePublicPaths(["/videos", "/videos/a-film"], deps(order));
  assert.equal(result.ok, true);
  assert.equal(order[0], "bump", "the bump comes first");
  assert.equal(order[1], "purge:/videos,/videos/a-film", "the purge follows, with the paths asked for");
  assert.deepEqual(order.slice(2), ["warm:/videos", "warm:/videos/a-film"], "then each path is warmed once");
}

{
  // A purge that throws must fail the retirement: a bump alone leaves the edge serving the old page.
  const order: string[] = [];
  await assert.rejects(
    retirePublicPaths(["/videos"], deps(order, {
      purgePaths: async () => {
        throw new Error("cache purge failed: HTTP 500");
      },
    })),
    /cache purge failed/,
    "a failed purge must not be swallowed",
  );
  assert.deepEqual(order, ["bump"], "nothing is warmed after a failed purge");
}

{
  // The video path is the same three steps, with the paths derived from the slug.
  const order: string[] = [];
  const result = await retirePublicCacheForVideo({ contentId: "abc" }, deps(order));
  assert.equal(result.ok, true);
  assert.equal(order[1], "purge:/videos,/en/videos,/videos/a-film,/en/videos/a-film");
}

console.log("purge-on-content-write: ok (bump, purge, warm - in that order, and a failed purge fails)");
