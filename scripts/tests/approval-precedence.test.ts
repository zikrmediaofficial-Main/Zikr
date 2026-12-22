/**
 * The rule under test: a gate may flag a person's approval; it may not revoke it.
 *
 * On 2026-12-20 the auto-approval refusal path wrote `qa_failed` over two rows that already read
 * `approved`, and a person's decision disappeared from the row it was recorded on. The pass had measured
 * real defects, but a defect is a finding and a finding is appended. The cases below are the ones that
 * decide whether the rule is real: an owner override, an approval nobody is named on, the factory's own
 * approval (which it may take back), an undecided row, and the refusal path writing each of them.
 */
import assert from "node:assert/strict";
import test from "node:test";

import {
  FACTORY_APPROVER_ID,
  approvalAuthorship,
  automatedPassMayReplaceApproval,
  preservedApprovalNote,
} from "../../src/features/videos/services/approval-precedence";
import { planAutoApprovalRetry } from "../../src/features/videos/services/auto-approval-retry";
import {
  evaluateAutoApproval,
  type AutoApprovalDecision,
} from "../../src/features/videos/services/video-auto-approval";

const AT = "2026-12-20T16:00:00.000Z";

const ownerRow = {
  approvalStatus: "approved",
  ownerApprovalOverride: {
    approved: true,
    approvedAt: "2026-12-12T07:11:43Z",
    approvedBy: "user:owner-instruction",
  },
};
const unattributedRow = { approvalStatus: "approved", approvalReviewerId: null };
const factoryRow = { approvalStatus: "approved", approvalReviewerId: FACTORY_APPROVER_ID };
const personRow = { approvalStatus: "approved", approvalReviewerId: "profile:owner" };
const undecidedRow = { approvalStatus: "awaiting_automated_review" };

test("an owner override is an owner approval", () => {
  assert.equal(approvalAuthorship(ownerRow), "owner");
  assert.equal(automatedPassMayReplaceApproval(ownerRow), false);
});

test("approved with nobody named is kept, not revoked", () => {
  assert.equal(approvalAuthorship(unattributedRow), "unattributed");
  assert.equal(automatedPassMayReplaceApproval(unattributedRow), false);
});

test("a named person is an owner approval", () => {
  assert.equal(approvalAuthorship(personRow), "owner");
  assert.equal(automatedPassMayReplaceApproval(personRow), false);
});

test("the factory may take back its own approval", () => {
  assert.equal(approvalAuthorship(factoryRow), "factory");
  assert.equal(automatedPassMayReplaceApproval(factoryRow), true);
});

test("an undecided row has no approval to preserve", () => {
  assert.equal(approvalAuthorship(undecidedRow), "none");
  assert.equal(automatedPassMayReplaceApproval(undecidedRow), true);
});

test("a malformed row is not read as an approval", () => {
  assert.equal(approvalAuthorship(null), "none");
  assert.equal(approvalAuthorship("approved"), "none");
  assert.equal(approvalAuthorship({ approvalStatus: "qa_failed" }), "none");
});

function refusal(): Extract<AutoApprovalDecision, { approved: false }> {
  const decision = evaluateAutoApproval({
    verses: { state: "match", detail: "no verse claimed" },
    audio: { sourceId: undefined, urls: [] },
    copy: { title: "t", description: "d", credit: "c", platforms: [{ platform: "instagram", limit: 2200 }] },
    media: { seconds: 156.5, firstFrameLuma: 40, motionShare: 0.8, lengthClass: "long" },
  });
  assert.equal(decision.approved, false);
  return decision as Extract<AutoApprovalDecision, { approved: false }>;
}

test("a refusal leaves an owner approval exactly as it was", () => {
  const plan = planAutoApprovalRetry(ownerRow, refusal(), AT);
  assert.equal(plan.approvalPreserved, true);
  assert.equal(plan.content.approvalStatus, "approved", "the status a person set is untouched");
  assert.deepEqual(plan.content.ownerApprovalOverride, ownerRow.ownerApprovalOverride, "the override record is untouched");
  assert.equal("approvalReviewerId" in plan.content, false, "no reviewer is written over the person's");
  assert.equal("approvalReviewedAt" in plan.content, false, "no review time is written over the person's");
  assert.ok(plan.content.autoApprovalRefusal, "the finding is still recorded");
  const note = plan.content.autoApprovalApprovalPreserved as Record<string, unknown>;
  assert.equal(note.authorship, "owner");
  assert.equal(note.gate, "audioRights");
  assert.match(plan.message, /approval stands/);
});

test("a refusal on an undecided row still fails it", () => {
  const plan = planAutoApprovalRetry(undecidedRow, refusal(), AT);
  assert.equal(plan.approvalPreserved, false);
  assert.equal(plan.content.approvalStatus, "qa_failed");
  assert.equal(plan.content.approvalReviewerId, null);
});

test("an approval that stands survives the third attempt too", () => {
  const content = { ...ownerRow, autoApprovalGateAttempts: { audioRights: 2 } };
  const plan = planAutoApprovalRetry(content, refusal(), AT);
  assert.equal(plan.exhausted, true);
  assert.equal(plan.approvalPreserved, true);
  assert.equal(plan.content.approvalStatus, "approved");
});

test("the note says what the pass measured beside the approval", () => {
  const note = preservedApprovalNote({
    authorship: "unattributed",
    gate: "copy",
    reason: "copy: first line 103 characters",
    at: AT,
    measured: [{ id: "copy", ok: false, measured: "first line 103 characters", threshold: "at most 100" }],
  });
  assert.equal(note.authorship, "unattributed");
  assert.match(String(note.note), /approval the pass did not write is not the pass's to revoke/);
  assert.equal((note.gates as unknown[]).length, 1);
});
