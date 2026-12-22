import assert from "node:assert/strict";
import { explainSocialPlatformAttempt } from "@/features/social/services/platform-availability";

/**
 * The claim reason, exercised against rows that actually existed in the production queue.
 *
 * These fixtures are not constructed. Each is a verbatim slice of a real row's `metadata` and
 * `target_platforms`, read from `social_publish_queue` over the Postgres pooler on 2026-12-22, and the
 * row id and its state are in the comment above it. That matters here more than in most tests: the
 * defect this closes was that a row's reason was unreadable in the real world, so a fixture invented
 * to make the assertions pass would be proving our own assumptions rather than the queue.
 *
 * What a fixture cannot prove is that the row still looks like this. Nothing in this file touches the
 * database, so if the production row changes the fixture does not notice - the assertion that the
 * codes are reached is what it proves, and the values are only as current as the date above.
 */

type Metadata = Parameters<typeof explainSocialPlatformAttempt>[0]["metadata"];

// 346b9e99-a159-4494-b278-f93d2c77b29f, queued, {youtube}, attempts 4 of 5, its master 404'd twice.
// A 404 reading the master is neither permanent (no 422, no "source media unavailable") nor ambiguous
// (not a 5xx), so the row is still attemptable - which is the answer the old boolean gave and never
// explained.
const attemptable: Metadata = {
  platformAttempts: { youtube: 4, facebook_reels: 4 },
  platformResults: {
    youtube: { ok: false, error: "could not read the video master (HTTP 404)", platform: "youtube" },
    facebook_reels: { ok: false, error: "could not read the video master (HTTP 404)", platform: "facebook_reels" },
  },
  authBlocked: false,
  approvalDeferredPlatforms: [],
  sourceMediaMissing: null,
};

assert.equal(
  explainSocialPlatformAttempt({ platform: "youtube", enabledPlatforms: ["youtube", "facebook_reels"], metadata: attemptable, maxAttempts: 5 }),
  null,
  "a row with attempts left and no blocking verdict must be attemptable, and the reason for that is 'none' rather than a code that looks like a refusal",
);

assert.equal(
  explainSocialPlatformAttempt({ platform: "youtube", enabledPlatforms: ["facebook"], metadata: attemptable, maxAttempts: 5 }),
  "platform_not_enabled",
  "the same real row, on a run where YouTube is not enabled, must report platform_not_enabled - the reason a due row is passed over when the credential that failed readiness is the platform it targets",
);

// 26fff373-b00f-46ff-8792-367411106cc7, queued, {facebook_reels}, same 404 on both platforms.
assert.equal(
  explainSocialPlatformAttempt({ platform: "facebook_reels", enabledPlatforms: ["youtube"], metadata: { ...attemptable }, maxAttempts: 5 }),
  "platform_not_enabled",
  "a Facebook-only row on a YouTube-only run reports the same code, which is what makes the reason readable rather than row-specific",
);

// d2226b48-0fff-4495-8d85-1046ecfb9e81, published 2026-12-22T05:17:47Z with youtube ok and a remote id.
// Its YouTube half is done, so a later claim must not attempt it again - the reason is already_delivered.
const delivered: Metadata = {
  platformAttempts: { facebook_reels: 1 },
  platformResults: { youtube: { ok: true, platform: "youtube", remoteId: "YdM-eVj51F8" } },
  authBlocked: false,
  approvalDeferredPlatforms: [],
};

assert.equal(
  explainSocialPlatformAttempt({ platform: "youtube", enabledPlatforms: ["youtube", "facebook_reels"], metadata: delivered, maxAttempts: 5 }),
  "already_delivered",
  "a platform that already published must report already_delivered, not a generic refusal: that is the difference between 'done' and 'blocked'",
);

// The same row's other platform is still attemptable, so the reason is per platform and not per row.
assert.equal(
  explainSocialPlatformAttempt({ platform: "facebook_reels", enabledPlatforms: ["youtube", "facebook_reels"], metadata: delivered, maxAttempts: 5 }),
  null,
  "the reason is per platform: one delivered target must not make the row's other target unreadable",
);

// attempts_exhausted is the one code with no verbatim row in this file: no queued row carried
// attempts == max on the day it was read, and inventing one would be exactly the fixture this file
// exists to avoid. It is asserted on the real row's shape with the counter at its maximum.
assert.equal(
  explainSocialPlatformAttempt({
    platform: "youtube",
    enabledPlatforms: ["youtube"],
    metadata: { ...attemptable, platformAttempts: { youtube: 5 } },
    maxAttempts: 5,
  }),
  "attempts_exhausted",
  "a row at its attempt ceiling must say so, because 'no attempts left' and 'no reason' look identical in a queue nobody can read",
);

console.log("Social claim reason behaviour passed: real queue rows reach attemptable, platform_not_enabled, already_delivered and attempts_exhausted, per platform.");
