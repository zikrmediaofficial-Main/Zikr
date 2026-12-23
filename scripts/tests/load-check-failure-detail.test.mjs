import assert from "node:assert/strict";

import { describeWorkerFailure } from "../lib/worker-failure-detail.mjs";

/**
 * A 5xx on a page load must say which 5xx it was.
 *
 * On 22 December 2026 a deploy went red on /settings with the whole record being `{"200":1,"503":2}`.
 * The burst path recorded the document body and the summary printed only the status counts, so the
 * next reader could not tell Cloudflare's 1102 - the Worker exceeding its CPU limit, which arrives as
 * a 503 with a seventeen byte body - from the application returning a 503 of its own. Those are
 * different defects with different fixes, and a record that cannot separate them sends someone to the
 * wrong one.
 *
 * Both directions are asserted here, because a classifier that only recognises one of them would pass
 * a test written for that one and still be the defect it was written to fix.
 */

// 1. The edge's resource limit, which is what a 1102 actually looks like.
assert.match(
  describeWorkerFailure({ status: 503, body: "error code: 1102" }),
  /1102.*CPU limit/,
  "Cloudflare's 1102 is named as the CPU limit, not as an application failure",
);
assert.match(
  describeWorkerFailure({ status: 503, body: "  error   code: 1102  " }),
  /1102/,
  "the body is matched however the edge spaces it",
);

// 2. The application's own 5xx, which must NOT be reported as a resource limit.
const application = describeWorkerFailure({ status: 503, body: "<html><body>تعذر تحميل الصفحة</body></html>" });
assert.match(application, /from the application/, "an application 503 is named as the application's");
assert.doesNotMatch(application, /1102/, "and is never labelled a CPU kill");
assert.match(application, /تعذر تحميل الصفحة/, "the body travels with the verdict so the log carries the evidence");

// 3. A long body is truncated rather than dumped whole into a log line.
const long = describeWorkerFailure({ status: 500, body: "x".repeat(500) });
assert.ok(long.length < 220, "the snippet is bounded, so one failure cannot bury the rest of the summary");
assert.match(long, /\.\.\."$/, "and it says it was cut rather than looking complete");

// 4. The two other edge pages the check can meet, and the empty-body case, each named as itself.
assert.match(describeWorkerFailure({ status: 500, body: "error code: 1101" }), /1101.*threw an exception/);
assert.match(describeWorkerFailure({ status: 429, body: "error 1015" }), /1015.*rate-limited/);
assert.match(describeWorkerFailure({ status: 503, body: "" }), /empty body/);
assert.match(describeWorkerFailure({ status: 0, body: "" }), /empty body/, "a record with no status is still described rather than thrown on");

console.log("load check: a 5xx is named as the edge's limit or the application's failure, in the log and the record");
