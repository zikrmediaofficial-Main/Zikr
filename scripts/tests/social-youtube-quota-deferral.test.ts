/**
 * A spent YouTube quota is a fact about the day, not about the film.
 *
 * The defect this pins: a quota error matched the transient pattern, so the row retried at 2, 4, 8,
 * 16 and 32 minutes - every retry inside the same Pacific quota day - and at attempts 5 it was marked
 * failed with nothing wrong with it. With the publishing window shut from 21 December, a film failed
 * on the 20th was lost until January. So a quota failure now defers to the next quota day and keeps
 * its attempts, while every other failure is handled exactly as before.
 */
import assert from "node:assert/strict";

import { resolveYoutubeQuotaDeferral } from "../../src/features/social/services/social-publishing";
import { nextQuotaReset } from "../../src/features/social/services/upload-quota-reserve";

const noon = new Date("2026-12-19T12:00:00.000Z");

const quota = resolveYoutubeQuotaDeferral({
  operationalFailures: [{ platform: "youtube", error: "HTTP 403 quotaExceeded: The request cannot be completed because you have exceeded your quota." }],
  successes: 0,
  now: noon,
});
assert.equal(quota.onlyQuotaDeferred, true, "a run whose only failure is a spent quota is deferred, not failed");
assert.equal(quota.nonQuotaOperationalFailures.length, 0, "the quota failure is not left in the repair list");
assert.equal(quota.youtubeQuotaNextAllowedAt, nextQuotaReset(noon).toISOString(), "it waits for the next Pacific midnight");
assert.equal(quota.youtubeQuotaNextAllowedAt, "2026-12-20T08:00:00.000Z", "which in December is 08:00 UTC");

const dailyLimit = resolveYoutubeQuotaDeferral({
  operationalFailures: [{ platform: "youtube", error: "dailyLimitExceeded" }],
  successes: 0,
  now: noon,
});
assert.equal(dailyLimit.onlyQuotaDeferred, true, "the API's own reason code is recognised too");

const mixed = resolveYoutubeQuotaDeferral({
  operationalFailures: [
    { platform: "youtube", error: "quota exceeded" },
    { platform: "facebook_reels", error: "HTTP 500 upstream error" },
  ],
  successes: 0,
  now: noon,
});
assert.equal(mixed.onlyQuotaDeferred, false, "a real failure beside a quota one is still a failure to repair");
assert.equal(mixed.nonQuotaOperationalFailures.length, 1, "and it stays in the repair list");
assert.equal(mixed.youtubeQuotaNextAllowedAt, "2026-12-20T08:00:00.000Z", "while the quota half still waits for the reset");

const ordinary = resolveYoutubeQuotaDeferral({
  operationalFailures: [{ platform: "youtube", error: "HTTP 500 internal error" }],
  successes: 0,
  now: noon,
});
assert.equal(ordinary.youtubeQuotaNextAllowedAt, null, "an ordinary failure does not defer to tomorrow");
assert.equal(ordinary.onlyQuotaDeferred, false, "and it is not treated as a quota deferral");

const withSuccess = resolveYoutubeQuotaDeferral({
  operationalFailures: [{ platform: "youtube", error: "quotaExceeded" }],
  successes: 1,
  now: noon,
});
assert.equal(withSuccess.onlyQuotaDeferred, false, "a row that already published a target is not held back as if nothing happened");

console.log("social youtube quota deferral: a spent quota costs a day, not the film");
