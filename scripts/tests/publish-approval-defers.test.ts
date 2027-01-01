import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import {
  ContentPublishRefusal,
  approvalIsTheOnlyFailure,
  failureMessageFor,
  publishFailureOutcome,
  videoEligibilityFailures,
} from "../../src/features/videos/services/content-publish-refusal";

// "Not yet" and "no" are different answers, and the publisher used to give the second one to both.
// On 2026-12-31 five finished films were refused because nothing had approved them yet and were
// written `failed` - a terminal state nothing looks at again - so the approval arriving later could
// not publish them. The distinction is made here, in one place, and tested against the sentences the
// eligibility gate actually writes.

const cleanRow = { published: false as boolean | null, updated_at: "2027-01-01T00:00:00.000Z" };

function failures(input: {
  approvalApproved?: boolean;
  audience?: unknown;
  mediaHost?: string;
  approvedOwnedMedia?: boolean;
  hasPlayableMedia?: boolean;
  kidsQaPassed?: boolean;
}) {
  return videoEligibilityFailures({
    row: cleanRow,
    approvedOwnedMedia: input.approvedOwnedMedia ?? true,
    mediaHost: input.mediaHost ?? "res.cloudinary.com",
    hasPlayableMedia: input.hasPlayableMedia ?? true,
    audience: input.audience ?? "general",
    approval: {
      approved: input.approvalApproved ?? false,
      reason: "بانتظار اكتمال فحص الجودة الآلي.",
      missingChecks: ["sourceVerified", "audioReviewed", "visualsReviewed", "captionsReviewed", "rightsReviewed"],
      approvalStatus: "awaiting_human_review",
    },
    kidsQaPassed: input.kidsQaPassed ?? true,
    kidsVideoQaStatus: null,
    automatedQaStatus: null,
  });
}

// The only complaint is the approval: this film waits.
const onlyApproval = failures({});
assert.equal(onlyApproval.length, 1, `one failure expected, got: ${onlyApproval.join(" | ")}`);
assert.equal(approvalIsTheOnlyFailure({ failures: onlyApproval, approved: false }), true);

// An approval plus anything else is a defect, and a defect keeps the terminal sentence.
const approvalAndAudience = failures({ audience: "unclassified" });
assert.ok(approvalAndAudience.length > 1);
assert.equal(approvalIsTheOnlyFailure({ failures: approvalAndAudience, approved: false }), false);
const approvalAndMedia = failures({ hasPlayableMedia: false });
assert.equal(approvalIsTheOnlyFailure({ failures: approvalAndMedia, approved: false }), false);
const approvalAndKids = failures({ kidsQaPassed: false });
assert.equal(approvalIsTheOnlyFailure({ failures: approvalAndKids, approved: false }), false);
assert.equal(approvalIsTheOnlyFailure({ failures: [], approved: false }), false, "no failures is not an approval problem");
assert.equal(approvalIsTheOnlyFailure({ failures: onlyApproval, approved: true }), false, "an approved film needs no waiting");

// The outcome rule: an approval that has not been written yet defers, and so does a lease that was
// lost. A draft that changed, content that is not ours, or a table the publisher may not touch stops.
const approvalPending = publishFailureOutcome(
  new ContentPublishRefusal("approval_pending", "waiting", { retryable: true }),
);
assert.equal(approvalPending.action, "defer");
assert.equal(approvalPending.code, "approval_pending");
assert.ok(approvalPending.delayMinutes >= 5, "an approval is another writer's work, not a retry of this tick");

for (const code of ["claim_lost", "commit_unconfirmed"] as const) {
  const outcome = publishFailureOutcome(new ContentPublishRefusal(code, "lost", { retryable: true }));
  assert.equal(outcome.action, "defer", `${code} is not a verdict on the content`);
  assert.ok(outcome.delayMinutes > 0);
}
for (const code of ["draft_changed", "media_asset", "unsupported_table"] as const) {
  const outcome = publishFailureOutcome(new ContentPublishRefusal(code, "no", { retryable: false }));
  assert.equal(outcome.action, "terminal", `${code} cannot clear by itself`);
  assert.equal(outcome.delayMinutes, 0);
}
assert.equal(publishFailureOutcome(new Error("boom")).action, "terminal", "an unclassified throw keeps today's behaviour");

// The row keeps the family and the reason, and says it is waiting rather than failed.
const sentence = failureMessageFor(new ContentPublishRefusal("approval_pending", "waiting", { retryable: true }));
assert.match(sentence, /approval_pending/);
assert.match(sentence, /retryable/);

// The publisher wires it: the approval refusal is thrown as its own family before the media one, the
// catch defers instead of failing, and the defer keeps the exact processing claim.
const job = stripComments(readFileSync("scripts/jobs/content-publishing.ts", "utf8"));
assert.match(job, /if \(verdict\.approvalPending\) \{/, "the publisher asks the gate whether this is only an approval");
assert.match(job, /"approval_pending",[\s\S]{0,200}retryable: true/, "and refuses with a family that waits");
const approvalThrow = job.indexOf('"approval_pending"');
const mediaThrow = job.indexOf('"media_asset"');
assert.ok(approvalThrow > 0 && mediaThrow > approvalThrow, "the approval refusal must be decided before the media refusal");
assert.match(job, /const outcome = publishFailureOutcome\(error\);/, "the catch asks the one rule");
assert.match(
  job,
  /if \(outcome\.action === "defer" && !contentPublished\) \{[\s\S]{0,400}deferContentPublication\(item\.id, claimUpdatedAt, failureMessageFor\(error\), outcome\.delayMinutes\)/,
  "a deferrable refusal goes back in the queue, and never after a partial publication",
);
assert.match(job, /async function deferContentPublication\(/, "the deferral is one helper");
assert.match(
  job,
  /async function deferContentPublication\([\s\S]{0,900}status: "queued",[\s\S]{0,400}scheduled_at: new Date\(Date\.now\(\) \+ delayMinutes \* 60_000\)\.toISOString\(\)/,
  "it moves the due time and leaves the row in the queue",
);
assert.match(
  job,
  /async function deferContentPublication\([\s\S]{0,900}&status=eq\.processing&updated_at=eq\.[\s\S]{0,200}encodeURIComponent\(claimUpdatedAt\)/,
  "it only releases the claim it still holds",
);

// A claim that expired is a worker that died. What it means depends on whether the publication landed.
assert.match(job, /async function readContentPublishedState\(/, "the recovery asks the content row");
assert.match(job, /const published = await readContentPublishedState\(row\.content_table, row\.content_id\);/, "for the row the queue names");
assert.match(job, /status: "published",\s*published_at: now\.toISOString\(\)/, "published content gets a published row, not a failure");
assert.match(
  job,
  /status: "queued",\s*scheduled_at: new Date\(now\.getTime\(\) \+ 5 \* 60_000\)\.toISOString\(\)/,
  "unpublished content gets another attempt",
);
assert.match(job, /manual review is required before retry/, "and a content row nobody can read still waits for a person");
assert.match(
  job,
  /published === false\s*\? \{\s*status: "queued"/,
  "the requeue is the branch for content that is not published, not the default",
);

console.log("Publish approval deferral contracts passed.");
