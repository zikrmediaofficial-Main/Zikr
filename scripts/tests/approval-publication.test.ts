import assert from "node:assert/strict";
import test from "node:test";

import {
  APPROVAL_AWAITING_PUBLICATION_QUEUE,
  holdApprovalForQueue,
  settleApprovalAfterQueue,
} from "../../src/features/videos/services/approval-publication";

/**
 * The rule under test: `approvalStatus: "approved"` is never written on a film that has no queue
 * row, and a film whose queue row could not be written says so in its own record. The incident
 * this comes from is a film that was approved for three days and could not be published by
 * anything, so the cases are the four ways the enqueue can end.
 */

const AT = "2026-12-20T10:00:00.000Z";

function approved(): Record<string, unknown> {
  return {
    approvalStatus: "approved",
    approvalReviewerId: "system:zikr-video-factory",
    approvalReviewedAt: AT,
    qualityReview: { sourceReviewed: true, audioReviewed: true },
    autoApproval: {
      engine: "zikr_video_factory",
      gates: [{ id: "verses", ok: true }],
    },
  };
}

test("a decided film is held as awaiting its queue, with its evidence kept", () => {
  const held = holdApprovalForQueue(approved(), AT);
  assert.equal(held.approvalStatus, APPROVAL_AWAITING_PUBLICATION_QUEUE);
  assert.notEqual(held.approvalStatus, "approved");
  assert.equal(held.approvalReviewerId, "system:zikr-video-factory");
  assert.ok(held.qualityReview);
  assert.ok(held.autoApproval);
  assert.deepEqual(held.publicationQueue, {
    status: "pending",
    reason:
      "the approval is written with the queue row it needs, and that row does not exist yet",
    at: AT,
  });
});

test("a film that was never approved is not held, and gains no publication record", () => {
  const blocked = {
    approvalStatus: "qa_failed",
    autoApprovalRefusal: { gate: "verses" },
  };
  assert.deepEqual(holdApprovalForQueue(blocked, AT), blocked);
  assert.deepEqual(
    settleApprovalAfterQueue(blocked, { status: "queued" }, AT),
    blocked
  );
});

test("a queued film keeps its approval and records the queue row", () => {
  const settled = settleApprovalAfterQueue(
    holdApprovalForQueue(approved(), AT),
    { status: "queued" },
    AT
  );
  assert.equal(settled.approvalStatus, "approved");
  assert.deepEqual(settled.publicationQueue, { status: "queued", at: AT });
});

test("a film that was never meant to be queued keeps its approval and says why", () => {
  const settled = settleApprovalAfterQueue(
    holdApprovalForQueue(approved(), AT),
    {
      status: "not_required",
      reason: "external publishing is disabled",
      approvalMayStand: true,
    },
    AT
  );
  assert.equal(settled.approvalStatus, "approved");
  assert.deepEqual(settled.publicationQueue, {
    status: "not_required",
    reason: "external publishing is disabled",
    at: AT,
  });
});

test("a film with no platform target loses the approval and names the reason", () => {
  // This is the three-day film: it was meant to publish, no target was configured, and the
  // approval stood anyway. It must not stand.
  const settled = settleApprovalAfterQueue(
    holdApprovalForQueue(approved(), AT),
    {
      status: "not_required",
      reason: "no platform target is configured",
      approvalMayStand: false,
    },
    AT
  );
  assert.equal(settled.approvalStatus, APPROVAL_AWAITING_PUBLICATION_QUEUE);
  assert.deepEqual(settled.publicationQueue, {
    status: "not_queued",
    reason: "no platform target is configured",
    at: AT,
  });
});

test("a film whose enqueue failed loses the approval and names the failure", () => {
  const settled = settleApprovalAfterQueue(
    holdApprovalForQueue(approved(), AT),
    { status: "failed", reason: "the queue write timed out" },
    AT
  );
  assert.equal(settled.approvalStatus, APPROVAL_AWAITING_PUBLICATION_QUEUE);
  assert.deepEqual(settled.publicationQueue, {
    status: "failed",
    reason: "the queue write timed out",
    at: AT,
  });
});

test("settling is idempotent on an already-settled approval", () => {
  const once = settleApprovalAfterQueue(
    holdApprovalForQueue(approved(), AT),
    { status: "queued" },
    AT
  );
  const twice = settleApprovalAfterQueue(once, { status: "queued" }, AT);
  assert.deepEqual(twice, once);
});
