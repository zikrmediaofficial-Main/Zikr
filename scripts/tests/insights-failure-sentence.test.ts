// A failed insights sync used to say "details are recorded in the worker log", and the log
// then held seventeen copies of one provider error. The sentence now carries the cause: the
// count is the size of the problem, the cause is the thing someone can fix.

import assert from "node:assert/strict";
import { describeInsightFailures } from "../jobs/insights-failure-report";

// The exact shape that failed on 2026-12-17: seventeen Facebook Reels items, one cause.
assert.equal(
  describeInsightFailures({
    facebookInsights: {
      failureReasons: [{ code: "12", message: "Meta Facebook Reels insights request failed (HTTP 400): (#12) singular statuses API is deprecated for versions v2.4 and higher", count: 17 }],
    },
  }),
  "17x Facebook Reels code 12 (Meta Facebook Reels insights request failed (HTTP 400): (#12) singular statuses API is deprecated for versions v2.4 and higher)",
);

// More than one provider: both are named, so nobody fixes one and calls it done.
assert.equal(
  describeInsightFailures({
    facebookInsights: { failureReasons: [{ code: "12", message: "deprecated", count: 3 }] },
    youtubeInsights: { failureReasons: [{ code: "unknown", message: "quota", count: 2 }] },
  }),
  "3x Facebook Reels code 12 (deprecated); 2x YouTube (quota)",
  "the code is dropped when there is none, rather than printing 'code unknown'",
);

// At most three causes: a summary that lists everything is a log again.
assert.equal(
  describeInsightFailures({
    facebookInsights: {
      failureReasons: [
        { code: "1", message: "a", count: 9 },
        { code: "2", message: "b", count: 8 },
        { code: "3", message: "c", count: 7 },
      ],
    },
    youtubeInsights: { failureReasons: [{ code: "4", message: "d", count: 1 }] },
  }),
  "9x Facebook Reels code 1 (a); 8x Facebook Reels code 2 (b); 7x Facebook Reels code 3 (c)",
);

// No reasons recorded: the sentence still stands on the count alone.
assert.equal(describeInsightFailures({ facebookInsights: {} }), "");
assert.equal(describeInsightFailures(null), "");

console.log("insights-failure-sentence: the failure names the cause, not just the count");
