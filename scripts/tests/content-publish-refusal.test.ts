import assert from "node:assert/strict";
import {
  ContentPublishRefusal,
  failureMessageFor,
  publishFailureOutcome,
  videoEligibilityFailures,
} from "../../src/features/videos/services/content-publish-refusal";

// What a failed queue row must be able to say.
//
// On 2026-12-31 four films failed the video eligibility gate and the row carried one sentence for
// six different predicates, so which gate refused them had to be reconstructed from the source -
// twice in one day. These assertions are that reconstruction, as values.

const ELIGIBLE = {
  row: { published: false, updated_at: "2026-12-31T00:00:00Z" },
  approvedOwnedMedia: true,
  mediaHost: "github.com",
  hasPlayableMedia: true,
  audience: "general",
  approval: { approved: true, reason: null, missingChecks: [] as string[], approvalStatus: "approved" },
  kidsQaPassed: true,
  kidsVideoQaStatus: null,
  automatedQaStatus: "passed",
};

// GREEN: an eligible row has nothing to say.
assert.deepEqual(videoEligibilityFailures(ELIGIBLE), []);

// RED: the approval gate's own reason is carried, not discarded.
const refusedApproval = videoEligibilityFailures({
  ...ELIGIBLE,
  approval: {
    approved: false,
    reason: "بيانات طلب الفيديو أو ملفه غير مكتملة.",
    missingChecks: ["sourceVerified", "audioReviewed"],
    approvalStatus: null,
  },
});
assert.equal(refusedApproval.length, 1);
assert.match(refusedApproval[0], /^approval: بيانات طلب الفيديو أو ملفه غير مكتملة\./);
assert.match(refusedApproval[0], /missing checks: sourceVerified, audioReviewed/);
assert.match(refusedApproval[0], /approvalStatus: absent/);

// RED: each failing predicate names itself, and several at once all appear.
const many = videoEligibilityFailures({
  ...ELIGIBLE,
  row: { published: true, updated_at: null },
  approvedOwnedMedia: false,
  mediaHost: "res.cloudinary.com",
  hasPlayableMedia: false,
  audience: "family",
  kidsQaPassed: false,
  kidsVideoQaStatus: "blocked",
  automatedQaStatus: "failed",
});
assert.equal(many.length, 6, "six predicates fail here; approval still passes, and that is the point of naming each");
assert.match(many.join(" | "), /videos\.published is true, not false/);
assert.match(many.join(" | "), /videos\.updated_at is missing/);
assert.match(many.join(" | "), /media is not approved ZIKR-owned \(host: res\.cloudinary\.com\)/);
assert.match(many.join(" | "), /no playable media URL/);
assert.match(many.join(" | "), /metadata\.audience is family/);
assert.match(many.join(" | "), /kids QA: metadata\.kidsVideoQaStatus=blocked, automatedVideoQa\.status=failed/);

// RED: a row that does not exist says so rather than reading as eligible.
assert.deepEqual(
  videoEligibilityFailures({ ...ELIGIBLE, row: null }),
  ["no videos row"],
);

// The message the row carries: family, reason, diagnostics, and the retry marker only when true.
const message = failureMessageFor(
  new ContentPublishRefusal("media_asset", "Generated video is not an unpublished, verified, QA-approved, available ZIKR-owned media asset.", {
    retryable: false,
    diagnostics: "approval: refused without a reason",
  }),
);
assert.match(message, /^media_asset · Generated video is not/);
assert.match(message, / · approval: refused without a reason$/);
assert.doesNotMatch(message, /retryable/);

const translationPending = new ContentPublishRefusal(
  "translation_pending",
  "Automated article is waiting for English translation.",
  { retryable: true },
);
assert.deepEqual(publishFailureOutcome(translationPending), {
  action: "defer", code: "translation_pending", delayMinutes: 60,
}, "generated articles must wait an hour for the official English sync rather than fail or publish untranslated");

const transient = failureMessageFor(new ContentPublishRefusal("claim_lost", "lost its processing claim", { retryable: true }));
assert.match(transient, /^claim_lost · lost its processing claim · retryable$/);

// A plain error still reaches the row, and nothing exceeds the column.
assert.equal(failureMessageFor(new Error("plain failure")), "plain failure");
assert.equal(failureMessageFor("a string").length > 0, true);
assert.equal(
  failureMessageFor(new ContentPublishRefusal("media_asset", "x".repeat(900))).length,
  500,
);

console.log("content-publish-refusal: the row names its family, its reason and what was false");
