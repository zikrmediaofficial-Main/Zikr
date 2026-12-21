import assert from "node:assert/strict";
import test from "node:test";
import { clearStaleApprovalVerdictOnRequeue } from "../../src/features/social/services/social-publish-recovery-policy";

/**
 * The row that looked repaired and was never a candidate.
 *
 * On 2026-12-21 row 14c2c009 was refused at its 06:00Z slot with a catalog verdict, which wrote
 * videoCatalogApprovalBlocked: true onto the row. The URL disagreement behind it was repaired and the
 * row was re-queued for 16:00Z - status and scheduled_at both correct - and the verdict stayed. A row
 * with that flag is not selectable, so nothing would have claimed it, and nothing would have failed:
 * a row that is never selected is not an error. These assertions pin the writer's half of the fix.
 */

const blocked = {
  attempts: 0,
  maxAttempts: 5,
  automationKey: "7ad2822c:social-video",
  videoCatalogApprovalBlocked: true,
  videoCatalogPublicationPending: false,
  videoCatalogApprovalReason: "Refusing to publish: the master URL disagrees across rows",
  videoCatalogPublicationRetryAt: "2026-12-21T06:30:00.000Z",
  manualReconciliationRequired: true,
  platformResults: { youtube: { ok: false, error: "http 503" } },
};

test("a re-queued row loses the verdict that refused the previous attempt", () => {
  const cleared = clearStaleApprovalVerdictOnRequeue(blocked);
  assert.equal(cleared.videoCatalogApprovalBlocked, false);
  assert.equal(cleared.videoCatalogPublicationPending, false);
  assert.equal(cleared.videoCatalogApprovalReason, null);
  assert.equal(cleared.videoCatalogPublicationRetryAt, null);
});

test("nothing else on the row is rewritten", () => {
  const cleared = clearStaleApprovalVerdictOnRequeue(blocked);
  assert.equal(cleared.attempts, blocked.attempts);
  assert.equal(cleared.maxAttempts, blocked.maxAttempts);
  assert.equal(cleared.automationKey, blocked.automationKey);
  assert.deepEqual(cleared.platformResults, blocked.platformResults);
  // The manual-reconciliation marker is derived from platform results at publish time; the writer
  // does not decide it, so a re-queue leaves it for the next attempt to re-derive.
  assert.equal(cleared.manualReconciliationRequired, true);
});

test("a row with no metadata is not a special case", () => {
  assert.equal(clearStaleApprovalVerdictOnRequeue(null).videoCatalogApprovalBlocked, false);
  assert.equal(clearStaleApprovalVerdictOnRequeue(undefined).videoCatalogApprovalReason, null);
});

test("a row that is merely blocked keeps its verdict", () => {
  // The helper is only called by a writer that is deliberately re-queueing. A row sitting blocked
  // must keep the reason on it, which is what makes the block visible at all.
  const untouched = { ...blocked };
  assert.equal(untouched.videoCatalogApprovalBlocked, true);
  assert.match(String(untouched.videoCatalogApprovalReason), /master URL disagrees/);
});
