import assert from "node:assert/strict";
import { evaluateBackgroundJobOutcome, MIN_FATAL_VIDEO_FAILURES } from "../../src/features/videos/services/background-job-outcome";

// One failed film is not a failed operation.
//
// A dispatched run seeds exactly one film: the publish-slot scheduler dispatches per slot and the
// seeder caps a dispatched run at one row. So on those runs "everything this run attempted failed"
// and "one film failed" are the same sentence, and the run went red on 29 December for it - which
// is how one bad film becomes a night that looks like a catastrophe.

const oneFailed = evaluateBackgroundJobOutcome({ videoSucceeded: 0, videoFailed: 1, socialFailed: 0, sitePublishingFailed: false });
assert.equal(oneFailed.shouldFailRun, false, "one failed film does not fail the run");
assert.equal(oneFailed.hasPartialVideoFailures, true, "and it is still reported, not swallowed");
assert.equal(oneFailed.fatalFailureCount, 0);

const twoFailed = evaluateBackgroundJobOutcome({ videoSucceeded: 0, videoFailed: MIN_FATAL_VIDEO_FAILURES, socialFailed: 0, sitePublishingFailed: false });
assert.equal(twoFailed.shouldFailRun, true, "a batch where nothing got through is still a failed run");
assert.equal(twoFailed.hasPartialVideoFailures, false);

const mixed = evaluateBackgroundJobOutcome({ videoSucceeded: 2, videoFailed: 3, socialFailed: 0, sitePublishingFailed: false });
assert.equal(mixed.shouldFailRun, false, "a delivered batch with some failures keeps its delivery");
assert.equal(mixed.hasPartialVideoFailures, true);

const clean = evaluateBackgroundJobOutcome({ videoSucceeded: 1, videoFailed: 0, socialFailed: 0, sitePublishingFailed: false });
assert.equal(clean.shouldFailRun, false);
assert.equal(clean.hasPartialVideoFailures, false);

// The other two verdicts are untouched: a social failure and a site-publishing failure are always
// the run's failure, whatever the video count says.
assert.equal(evaluateBackgroundJobOutcome({ videoSucceeded: 1, videoFailed: 0, socialFailed: 1, sitePublishingFailed: false }).shouldFailRun, true);
assert.equal(evaluateBackgroundJobOutcome({ videoSucceeded: 1, videoFailed: 0, socialFailed: 0, sitePublishingFailed: true }).shouldFailRun, true);

console.log("background job outcome: one failed film is reported, not a failed operation.");
