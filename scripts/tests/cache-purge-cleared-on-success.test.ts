import assert from "node:assert/strict";

import { cachePurgeFailureIsLive } from "../../src/features/social/services/cache-purge-failure";
import {
  CachePurgeError,
  retireCacheForPublishOutcome,
  type CacheRetirementDeps,
} from "../../src/features/social/services/publish-cache-retirement";

/**
 * A recorded purge failure must not outlive the failure.
 *
 * The record is written only when a purge fails and it is live for 24 hours, so a single 403 held
 * the stall guard - and every Quality Gate that runs it - long after the purge was fixed. A purge
 * that works is the evidence the stored row is history, so the retirement clears it. A purge that
 * fails must still record, and must not clear.
 */

const NOW = Date.parse("2026-12-22T01:00:00.000Z");

function deps(overrides: Partial<CacheRetirementDeps> = {}): CacheRetirementDeps {
  return {
    patchVersion: async body => [{ id: "public-pages", version: body.version }],
    readSlug: async () => "zikr-36f8a418",
    fetchImpl: async () => ({ status: 200 }),
    purgePaths: async paths => ({ purged: paths.length, requested: paths.length }),
    siteUrl: "https://site.test",
    now: () => NOW,
    ...overrides,
  };
}

// A cleared row carries no `at`/`error`, so the guard reads it as not live and closes its own issue.
assert.equal(
  cachePurgeFailureIsLive({ clearedAt: "2026-12-22T01:00:00.000Z" }, NOW),
  null,
  "a cleared record is not a live purge failure",
);

// The failure it replaced is still live while it is recent, so clearing cannot be confused with
// forgetting: the guard keeps raising a purge that is still broken.
assert.ok(
  cachePurgeFailureIsLive(
    { at: "2026-12-22T00:55:00.000Z", paths: ["/videos"], error: "cache purge failed: HTTP 403 forbidden" },
    NOW,
  ),
  "a recent purge failure is still live",
);

// A publish whose purge worked clears the record exactly once.
let clearedOnSuccess = 0;
const succeeded = await retireCacheForPublishOutcome(
  "published",
  { contentType: "video", contentId: "4f1c2d3e-0000-4000-8000-000000000001" },
  deps({ clearPurgeFailure: async () => { clearedOnSuccess += 1; } }),
);
assert.equal(succeeded?.ok, true, "the retirement succeeded");
assert.equal(clearedOnSuccess, 1, "a successful purge clears the recorded failure");

// A purge that failed records its failure and must not clear the row: the condition is still real.
let clearedOnFailure = 0;
const failed = await retireCacheForPublishOutcome(
  "published",
  { contentType: "video", contentId: "4f1c2d3e-0000-4000-8000-000000000002" },
  deps({
    purgePaths: async (paths: readonly string[]) => {
      throw new CachePurgeError("cache purge failed: HTTP 403 forbidden", paths);
    },
    clearPurgeFailure: async () => { clearedOnFailure += 1; },
  }),
);
assert.equal(failed?.ok, false, "the retirement failed");
assert.equal(clearedOnFailure, 0, "a failed purge must not clear the record");

console.log("cache purge: a working purge clears the recorded failure, a failing one does not");
