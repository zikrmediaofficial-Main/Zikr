import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildSocialClaimRejectionRecord,
  classifyVideoApprovalOnRow,
  describeSocialClaimRejection,
  socialClaimRejectionState,
} from "../../src/features/social/services/social-claim-rejection-record";
import { classifyOverdueQueueRow, evaluateOverdueQueueRows } from "../../src/features/videos/services/background-job-outcome";
import { stripComments } from "../lib/source-code.mjs";
import { LAYL_MAX_DURATION_SECONDS } from "../../src/features/videos/data/layl-program";

/**
 * A row passed over by the claim must carry its own reason, and the pass must tell two cases apart.
 *
 * On 2026-12-22 row 346b9e99 was due at its slot, the drain passed it over with "video_not_approved",
 * and the reason reached the step log and an annotation - both of which live on the run. The row said
 * nothing, so the overdue guard failed the tick with "1 row(s) past due by more than 90 minutes with no
 * reason recorded on the row", which was true of the row and false of the situation.
 *
 * Writing the reason onto the row is half of it. The other half is that this row was not waiting on a
 * person: its own review had refused it, approvalStatus qa_failed with a duration ceiling at 90.51s
 * against 60s. Recording that as "held for approval" would have made the pass green over a defect no
 * approval can clear - a guard that passes on the wrong thing, which is the same failure as a guard
 * that fails on the wrong thing, only harder to notice.
 *
 * So both directions are held here: a film whose review passed and which nobody has approved goes
 * quiet, and a film its own review refused stays loud with the defect named.
 */

const AT = "2026-12-22T20:00:00.000Z";
const PENDING = { approvalStatus: "awaiting_human_review", generationRequestId: "req-1" };
const QA_FAILED = {
  approvalStatus: "qa_failed",
  generationRequestId: "req-1",
  visualFailures: ["durationWithinReviewedCeiling"],
  blockReason: "90.51s vs 60s reviewed ceiling",
};
const row = (metadata: unknown) => ({
  id: "346b9e99-a159-4494-b278-f93d2c77b29f",
  status: "queued",
  updatedAt: "2026-12-22T18:00:00.000Z",
  metadata,
  at: AT,
});

// 1. Waiting on a person: held, and the hold is recorded the way the approval-hold pass records it.
const held = buildSocialClaimRejectionRecord({ ...row(PENDING), reason: "video_not_approved", detail: "no publish approval for this row's file" });
assert.ok(held, "an unapproved film whose review passed must be recordable on the row");
assert.equal(held!.body.metadata.approvalBlocked, true);
assert.equal(held!.body.metadata.claimRejectedState, "held");
assert.equal(held!.body.metadata.claimRejectedReason, "video_not_approved");
assert.equal(held!.body.metadata.claimRejectedDetail, "no publish approval for this row's file");
assert.equal(held!.body.metadata.claimRejectedDefect, null, "a row waiting on a person names no defect");
assert.equal(held!.body.metadata.generationRequestId, "req-1", "the row's existing metadata is preserved, not replaced");
assert.match(held!.body.error_message, /not been approved/i);
assert.equal(classifyOverdueQueueRow({ reason: held!.body.error_message, approvalBlocked: true, claimRejectedState: "held" }), "held");
assert.equal(
  evaluateOverdueQueueRows([{ id: "p", reason: held!.body.error_message, approvalBlocked: true, claimRejectedState: "held" }]).shouldFail,
  false,
  "a queue waiting on a person is quiet",
);

// 2. Refused by its own review: blocked, loud, and the defect is named rather than described vaguely.
const blocked = buildSocialClaimRejectionRecord({ ...row(QA_FAILED), reason: "video_not_approved", detail: "no publish approval for this row's file" });
assert.ok(blocked, "a refused film must also be recordable: the reason still belongs on the row");
assert.equal(blocked!.body.metadata.claimRejectedState, "blocked");
assert.equal(blocked!.body.metadata.approvalBlocked, undefined, "a refused film is not waiting for an approval decision");
assert.match(String(blocked!.body.metadata.claimRejectedDefect), /90\.51s vs 60s reviewed ceiling/);
assert.match(String(blocked!.body.metadata.claimRejectedDefect), /durationWithinReviewedCeiling/);
assert.match(blocked!.body.error_message, /^Row blocked, not held/);
assert.match(blocked!.body.error_message, /90\.51s vs 60s reviewed ceiling/);
assert.equal(
  classifyOverdueQueueRow({ reason: blocked!.body.error_message, approvalBlocked: false, claimRejectedState: "blocked" }),
  "blocked",
);
const loud = evaluateOverdueQueueRows([
  { id: "p", reason: held!.body.error_message, approvalBlocked: true, claimRejectedState: "held" },
  { id: "b", reason: blocked!.body.error_message, claimRejectedState: "blocked", defect: "90.51s vs 60s reviewed ceiling" },
]);
assert.equal(loud.shouldFail, true, "one blocked row fails the pass even beside a quiet one");
assert.deepEqual(loud.blocked, ["b"]);
assert.deepEqual(loud.held, ["p"]);

// A row that carries both stamps is read as blocked: the specific fact wins over the generic one.
assert.equal(classifyOverdueQueueRow({ reason: "x", approvalBlocked: true, claimRejectedState: "blocked" }), "blocked");

// 3. Missing source media is a defect, not a hold: no approval brings the media back.
const noMedia = buildSocialClaimRejectionRecord({ ...row({}), reason: "source_media_missing" });
assert.ok(noMedia);
assert.equal(noMedia!.body.metadata.claimRejectedState, "blocked");
assert.match(noMedia!.body.error_message, /source media/i);

// 4. A row whose review says approved while the claim refused it is a disagreement between two rules,
//    which is loud, and it says so rather than naming a defect it does not have.
assert.equal(socialClaimRejectionState("video_not_approved", { approvalStatus: "approved" }), "blocked");
assert.match(String(describeSocialClaimRejection("video_not_approved", { approvalStatus: "approved" })), /review is reviewed/);
// A row with no review record cannot show that a decision can arrive, so it is loud too.
assert.equal(classifyVideoApprovalOnRow({}).state, "not_recorded");
assert.equal(socialClaimRejectionState("video_not_approved", {}), "blocked");
assert.equal(socialClaimRejectionState("video_not_approved", { approvalStatus: "invalidated" }), "held");

// 4b. The re-judgement coupling: this classifier must agree with the publish gate about the same row.
//     The gate re-decides a length-only refusal when the class's ceiling has moved, so a row it would
//     approve is clearable here rather than blocked. It calls the gate's own predicate; the assertion
//     below is that a row the gate re-judges is not called blocked by this classifier.
const LAYL_REJUDGED = {
  approvalStatus: "qa_failed",
  workflow: "layl-program",
  programId: "dakitayn-ma3-layl",
  blockReason: "90.51s vs 60s reviewed ceiling",
  automatedVideoQa: { visualFailures: ["durationWithinReviewedCeiling"], reviewedCeilingSeconds: 60 },
  render: { durationSeconds: 90.51 },
};
assert.equal(socialClaimRejectionState("video_not_approved", LAYL_REJUDGED), "clearable");
const clearable = buildSocialClaimRejectionRecord({ ...row(LAYL_REJUDGED), reason: "video_not_approved" });
assert.ok(clearable);
assert.equal(clearable!.body.metadata.claimRejectedState, "clearable");
assert.equal(clearable!.body.metadata.approvalBlocked, undefined, "a re-judged film is not waiting on a person");
assert.equal(clearable!.body.metadata.claimRejectedDefect, null, "nothing is wrong with a re-judged film");
assert.match(clearable!.body.error_message, /^Row clearable, not blocked/);
// The sentence has to name the ceiling in force, and the ceiling moves: this read /180s/ until the
// layl programme's maximum changed. It is the same shape as the other pins in this chain - a literal
// where the property is "whatever the ceiling is now".
assert.ok(
  clearable!.body.error_message.includes(`${LAYL_MAX_DURATION_SECONDS}s`),
  `the sentence names the ceiling in force now (${LAYL_MAX_DURATION_SECONDS}s): ${clearable!.body.error_message}`,
);
// Quiet in the pass, and named: it lands in the explained bucket rather than held or blocked.
assert.equal(classifyOverdueQueueRow({ reason: clearable!.body.error_message, claimRejectedState: "clearable" }), "explained");
assert.equal(
  evaluateOverdueQueueRows([{ id: "c", reason: clearable!.body.error_message, claimRejectedState: "clearable" }]).shouldFail,
  false,
);
// A story film refused under 60 and 85 seconds long fits the 90 the table declares now.
assert.equal(
  socialClaimRejectionState("video_not_approved", {
    approvalStatus: "qa_failed",
    category: "story",
    automatedVideoQa: { visualFailures: ["durationWithinReviewedCeiling"], reviewedCeilingSeconds: 60 },
    render: { durationSeconds: 85 },
  }),
  "clearable",
);
// The same verdict and the same film, one second over the ceiling in force, stays blocked.
assert.equal(
  socialClaimRejectionState("video_not_approved", {
    approvalStatus: "qa_failed",
    category: "story",
    automatedVideoQa: { visualFailures: ["durationWithinReviewedCeiling"], reviewedCeilingSeconds: 60 },
    render: { durationSeconds: 95 },
  }),
  "blocked",
);
// Refused under the ceiling that is still in force: nothing moved, so nothing is re-decided.
assert.equal(
  socialClaimRejectionState("video_not_approved", {
    approvalStatus: "qa_failed",
    category: "story",
    automatedVideoQa: { visualFailures: ["durationWithinReviewedCeiling"], reviewedCeilingSeconds: 90 },
    render: { durationSeconds: 85 },
  }),
  "blocked",
);
// Refused for something else: the ceiling has nothing to do with it.
assert.equal(
  socialClaimRejectionState("video_not_approved", {
    approvalStatus: "qa_failed",
    category: "story",
    automatedVideoQa: { visualFailures: ["blackFrames"], reviewedCeilingSeconds: 60 },
    render: { durationSeconds: 85 },
  }),
  "blocked",
);
// The coupling is a call to the gate's own function, not a second rule written twice.
const recordSource = stripComments(readFileSync("src/features/social/services/social-claim-rejection-record.ts", "utf8"));
assert.ok(recordSource.includes("rejudgeDurationOnlyQaFailure("), "the classifier must call the gate's own re-judgement");
assert.ok(
  recordSource.includes("videoDurationClassForStoredVerdict("),
  "the class must be resolved by the gate's own function, or the two can disagree about which ceiling applies",
);

// 5. The reasons that are facts about the run are NOT written on the row. batch_full and limit_zero mean
//    the claim ran out of budget this tick, and no_attemptable_platform means no enabled platform can
//    take anything right now: writing any of them would turn a stall green.
for (const reason of ["batch_full", "limit_zero", "no_attemptable_platform", "some_future_reason", ""]) {
  assert.equal(socialClaimRejectionState(reason, QA_FAILED), null, reason + " must not be recordable on the row");
  assert.equal(
    buildSocialClaimRejectionRecord({ ...row(QA_FAILED), reason }),
    null,
    reason + " must leave the row unexplained, so the pass keeps failing on it",
  );
}

// 6. The write is a compare-and-set on the row it read, and it is only those three fields. A rejection
//    is not an approval, a publication, a deferral or a schedule change.
assert.deepEqual(Object.keys(held!.body).sort(), ["error_message", "metadata", "updated_at"]);
assert.match(held!.filter, /^id=eq\.346b9e99/);
assert.ok(held!.filter.includes("status=eq.queued"));
assert.ok(held!.filter.includes("updated_at=eq." + encodeURIComponent("2026-12-22T18:00:00.000Z")));
assert.ok(Date.parse(held!.body.updated_at) > Date.parse("2026-12-22T18:00:00.000Z"));

// 7. A row the write cannot address safely is not written at all.
assert.equal(buildSocialClaimRejectionRecord({ ...row(PENDING), reason: "video_not_approved", updatedAt: null }), null);
assert.equal(buildSocialClaimRejectionRecord({ ...row(PENDING), reason: "video_not_approved", status: null }), null);
assert.equal(buildSocialClaimRejectionRecord({ ...row(PENDING), reason: "video_not_approved", at: "not-a-time" }), null);

// 8. The worker writes it inside the tick that made the decision, through the one function that owns it.
const worker = stripComments(readFileSync("scripts/jobs/social-publishing.ts", "utf8"));
assert.ok(/recordSocialClaimRejections\(rejections\)/.test(worker), "the social worker must record its rejections on the rows it passed over");
const publishing = stripComments(readFileSync("src/features/social/services/social-publishing.ts", "utf8"));
assert.ok(publishing.includes("export async function recordSocialClaimRejections("), "the queue module owns the write, because it owns the queue");
assert.ok(/recordSocialClaimRejections\([\s\S]{0,2500}?method: "PATCH"/.test(publishing), "recording a rejection is a patch of the row it read");

console.log("a passed-over row carries its reason: held is quiet, blocked is loud");
