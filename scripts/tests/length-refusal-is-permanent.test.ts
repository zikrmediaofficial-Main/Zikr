import assert from "node:assert/strict";

import {
  AUTO_FILM_MAX_SECONDS,
  AUTO_FILM_MIN_SECONDS,
  evaluateAutoApproval,
} from "../../src/features/videos/services/video-auto-approval";
import { planAutoApprovalRetry, AUTO_APPROVAL_GATE_ATTEMPT_LIMIT } from "../../src/features/videos/services/auto-approval-retry";
import { evaluateBackgroundJobOutcome } from "../../src/features/videos/services/background-job-outcome";

// A refusal no re-render can change stops the row once, names the measurement and the threshold, and is a
// recorded outcome rather than the run's verdict. Since 1 January the only length refusal left is the
// quran floor the owner named - a film is not refused for its text, its duration or its length - so that
// is the refusal this file pins as permanent, and motion remains the one that retries.

const input = (over: { seconds?: number; motionShare?: number; lengthClass?: "short" | "long"; category?: string }) => ({
  verses: { state: "match" as const, detail: "3 of 3 verses matched" },
  audio: { sourceId: "aqib-azeez-cc0", urls: ["bundled-quran://surah/108"] },
  copy: { title: "سورة الماعون", description: "وصف", credit: "المصدر", platforms: [{ platform: "youtube", limit: 5000 }] },
  media: {
    seconds: over.seconds ?? 18.2,
    firstFrameLuma: 80,
    motionShare: over.motionShare ?? 0.9,
    ...(over.lengthClass ? { lengthClass: over.lengthClass } : {}),
    category: over.category ?? "quran",
    quranSpan: (over.category ?? "quran") === "quran",
  },
});

// 1. The refusal itself: still a refusal, and now named permanent.
const lengthRefusal = evaluateAutoApproval(input({ seconds: 45 }));
assert.equal(lengthRefusal.approved, false);
assert.equal(lengthRefusal.approved === false && lengthRefusal.gate, "media");
assert.equal(lengthRefusal.approved === false && lengthRefusal.permanent, true, "a length outside the envelope cannot move on a re-render");
assert.match(lengthRefusal.approved === false ? lengthRefusal.reason : "", /45\.0s long/);

// 2. The plan stops on the first attempt, and the sentence a person reads carries both numbers: what was
//    measured and what it was measured against. "Stopped after 3 attempts" would hide the measurement.
const plan = planAutoApprovalRetry({}, lengthRefusal as Extract<typeof lengthRefusal, { approved: false }>, "2027-01-01T00:00:00.000Z");
assert.equal(plan.attempt, 1, "the first attempt is the one that stops");
assert.equal(plan.exhausted, true);
assert.equal(plan.permanent, true);
assert.match(plan.message, /permanently/);
assert.match(plan.message, /18\.2s long/, "the message names the measurement");
// The envelope is read from the constants rather than written as a literal: the shorts window moved from
// 25-30 to 20-30 on 2027-01-01, and a test that pinned the old numbers failed for a rule change that was
// intended. What matters is that the sentence names the envelope that refused the film.
assert.match(plan.message, new RegExp(`${AUTO_FILM_MIN_SECONDS}-${AUTO_FILM_MAX_SECONDS}s`), "and the envelope it failed");
assert.doesNotMatch(plan.message, new RegExp(`attempt 1 of ${AUTO_APPROVAL_GATE_ATTEMPT_LIMIT}`), "a permanent refusal is not described as a retry");

// 3. A media refusal that a re-render CAN change still retries: motion is the case, because the next
//    render of the same row may move. Only the length is permanent.
const motionRefusal = evaluateAutoApproval(input({ seconds: 27, motionShare: 0.1, category: "other" }));
assert.equal(motionRefusal.approved, false);
assert.equal(motionRefusal.approved === false && motionRefusal.gate, "media");
assert.equal(motionRefusal.approved === false && motionRefusal.permanent, false, "a film that does not move may move on the next render");
const motionPlan = planAutoApprovalRetry({}, motionRefusal as Extract<typeof motionRefusal, { approved: false }>, "2027-01-01T00:00:00.000Z");
assert.equal(motionPlan.exhausted, false);
assert.equal(motionPlan.attempt, 1);
assert.match(motionPlan.message, /attempt 1 of 3/);

// 4. A run is not red for films the gate correctly refused. Two permanent refusals and nothing published
//    is a green run with two named rows; two unclassified failures with nothing published is still red.
const refusedRun = evaluateBackgroundJobOutcome({ videoSucceeded: 0, videoFailed: 2, videoRefused: 2, socialFailed: 0, sitePublishingFailed: false });
assert.equal(refusedRun.shouldFailRun, false, "a correct refusal is not the run's verdict");
assert.equal(refusedRun.hasPartialVideoFailures, true, "but it is still said out loud");
const brokenRun = evaluateBackgroundJobOutcome({ videoSucceeded: 0, videoFailed: 2, videoRefused: 0, socialFailed: 0, sitePublishingFailed: false });
assert.equal(brokenRun.shouldFailRun, true, "a run that broke is still red");
const mixed = evaluateBackgroundJobOutcome({ videoSucceeded: 0, videoFailed: 3, videoRefused: 2, socialFailed: 0, sitePublishingFailed: false });
assert.equal(mixed.shouldFailRun, false, "one unclassified failure beside two refusals is still below the two-failure line, and the refusal is not the one that tips it");
const twoBroken = evaluateBackgroundJobOutcome({ videoSucceeded: 0, videoFailed: 4, videoRefused: 2, socialFailed: 0, sitePublishingFailed: false });
assert.equal(twoBroken.shouldFailRun, true, "two unclassified failures beside the refusals are the run's verdict");

console.log("length-refusal-is-permanent: ok (the quran floor stops once, names both numbers, and is not the run's verdict)");
