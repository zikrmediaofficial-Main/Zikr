/**
 * A QA verdict that refused a film for its length is re-judged when the class's ceiling moves.
 *
 * The case this was written for is row `346b9e99` on 2026-12-22: a layl film of 90.51 seconds,
 * refused by its own review against a 60-second ceiling for a class that now allows 180. The film is
 * unchanged and the rule is not: the verdict is evidence about the film under the rules in force when
 * it was written, and when one of those rules moves, that condition is decided again.
 *
 * What must NOT happen is equally important, so most of this file is about the refusals: a verdict
 * that failed something other than the ceiling is never re-judged, a verdict refused under the
 * ceiling still in force is never re-judged, and a film that still does not fit is never re-judged.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  DURATION_ONLY_VISUAL_FAILURE,
  durationCeilingVersion,
  rejudgeDurationOnlyQaFailure,
  videoDurationClassForStoredVerdict,
} from "../../src/features/videos/services/qa-duration-rejudgement";
import { renderEnvelopeSeconds } from "../../src/features/videos/services/duration-ceilings";

const LAYL_CONTENT = { workflow: "layl-program", programId: "dakitayn-ma3-layl" };

// --- the case that caused this -------------------------------------------------------------

// 346b9e99: a 90.51-second layl film refused under 60, with no ceiling recorded on the verdict
// because the field did not exist then.
const oldRow = rejudgeDurationOnlyQaFailure({
  approvalStatus: "qa_failed",
  visualFailures: [DURATION_ONLY_VISUAL_FAILURE],
  storedCeilingSeconds: undefined,
  durationSeconds: 90.51,
  videoClass: "layl",
});
assert.equal(oldRow.kind, "rejudged", "a layl film refused at 90.51s under the old 60-second ceiling is reviewable again");
if (oldRow.kind === "rejudged") {
  assert.equal(oldRow.fromCeilingSeconds, null, "the old verdict recorded no ceiling, which is why it cannot be inherited");
  assert.equal(oldRow.toCeilingSeconds, renderEnvelopeSeconds("layl"), "and it is judged against the ceiling in force");
}

// The same film, refused under a ceiling it recorded, when that ceiling has since moved.
const recorded = rejudgeDurationOnlyQaFailure({
  approvalStatus: "qa_failed",
  visualFailures: [DURATION_ONLY_VISUAL_FAILURE],
  storedCeilingSeconds: 60,
  durationSeconds: 90.51,
  videoClass: "layl",
});
assert.equal(recorded.kind, "rejudged");
if (recorded.kind === "rejudged") assert.equal(recorded.fromCeilingSeconds, 60, "the reason names the number that refused it");

// --- the refusals --------------------------------------------------------------------------

// Nothing moved: the ceiling that refused it is the ceiling in force.
assert.equal(
  rejudgeDurationOnlyQaFailure({
    approvalStatus: "qa_failed",
    visualFailures: [DURATION_ONLY_VISUAL_FAILURE],
    storedCeilingSeconds: renderEnvelopeSeconds("layl"),
    durationSeconds: 90.51,
    videoClass: "layl",
  }).kind,
  "unchanged",
  "a verdict refused under the ceiling still in force is not re-judged",
);

// It still does not fit: the class's own ceiling is the fact, not the one that used to apply.
assert.equal(
  rejudgeDurationOnlyQaFailure({
    approvalStatus: "qa_failed",
    visualFailures: [DURATION_ONLY_VISUAL_FAILURE],
    storedCeilingSeconds: 120,
    durationSeconds: renderEnvelopeSeconds("layl") + 1,
    videoClass: "layl",
  }).kind,
  "unchanged",
  "a film longer than the ceiling in force is still refused",
);

// The same layl film read as an auto film is still refused, because that class's ceiling is 60.
assert.equal(
  rejudgeDurationOnlyQaFailure({
    approvalStatus: "qa_failed",
    visualFailures: [DURATION_ONLY_VISUAL_FAILURE],
    storedCeilingSeconds: null,
    durationSeconds: 90.51,
    videoClass: "auto",
  }).kind,
  "unchanged",
  "the class decides the ceiling: the same film under the auto ceiling is still too long",
);

// A verdict that failed anything besides the ceiling is never re-judged.
for (const failures of [
  ["visualThemeReviewed"],
  [DURATION_ONLY_VISUAL_FAILURE, "captionsReviewed"],
  [],
  "durationWithinReviewedCeiling",
  null,
]) {
  assert.equal(
    rejudgeDurationOnlyQaFailure({
      approvalStatus: "qa_failed",
      visualFailures: failures,
      storedCeilingSeconds: 60,
      durationSeconds: 90.51,
      videoClass: "layl",
    }).kind,
    "unchanged",
    `a verdict with visual failures ${JSON.stringify(failures)} is not re-judged`,
  );
}

// No duration to decide on.
for (const duration of [undefined, null, Number.NaN, 0, -5, "ninety"]) {
  assert.equal(
    rejudgeDurationOnlyQaFailure({
      approvalStatus: "qa_failed",
      visualFailures: [DURATION_ONLY_VISUAL_FAILURE],
      storedCeilingSeconds: 60,
      durationSeconds: duration,
      videoClass: "layl",
    }).kind,
    "unchanged",
    `a verdict with duration ${String(duration)} is not re-judged`,
  );
}

// A film that was not refused at all is not touched.
for (const status of ["approved", "awaiting_human_review", null, undefined]) {
  assert.equal(
    rejudgeDurationOnlyQaFailure({
      approvalStatus: status,
      visualFailures: [DURATION_ONLY_VISUAL_FAILURE],
      storedCeilingSeconds: 60,
      durationSeconds: 90.51,
      videoClass: "layl",
    }).kind,
    "unchanged",
    `a verdict with approvalStatus ${String(status)} is not re-judged`,
  );
}

// --- the version written onto every new verdict --------------------------------------------

const version = durationCeilingVersion();
for (const videoClass of ["layl", "hady", "story", "quran", "auto"] as const) {
  assert.ok(
    version.includes(`${videoClass}:${renderEnvelopeSeconds(videoClass)}`),
    `the version must name ${videoClass}'s ceiling, and reads: ${version}`,
  );
}

// --- the class is resolved the same way the gate resolves it -------------------------------

assert.equal(videoDurationClassForStoredVerdict({ category: "other", content: LAYL_CONTENT }), "layl");
assert.equal(videoDurationClassForStoredVerdict({ category: "story", content: {} }), "story");
assert.equal(videoDurationClassForStoredVerdict({ category: "adhkar", content: {} }), "auto");

// --- the gate uses it ----------------------------------------------------------------------

const approval = readFileSync("src/features/videos/services/video-publish-approval.ts", "utf8");
assert.ok(
  approval.includes("rejudgeDurationOnlyQaFailure({"),
  "the publish gate must consult the re-judgement before refusing a qa_failed film",
);
assert.ok(
  approval.includes('checksMissingBesidesVisuals.length === 0 && rejudgement.kind === "rejudged"'),
  "and it must refuse when any check other than the visual one was missing",
);
assert.ok(
  approval.includes('approvalStatus: "rejudged_under_current_ceiling"'),
  "a re-judged approval must say so in its own status rather than passing as a plain approval",
);

const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
assert.ok(
  worker.includes("durationCeilingVersion: durationCeilingVersion()"),
  "every new QA verdict must record the ceilings in force when it was written",
);
assert.ok(
  worker.includes("reviewedCeilingSeconds,\n              durationCeilingVersion"),
  "and the ceiling it was actually judged against",
);

console.log("qa duration rejudgement: only a duration-only refusal, only when the ceiling moved, and only for the class in force");
