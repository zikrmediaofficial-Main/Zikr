/**
 * The queue chip tells the truth about a refused week.
 *
 * A هادي week the gate refuses is stored as `cancelled`, because cancelled is the one status nothing
 * downstream selects - the worker claims pending, retry_wait and processing, and the publisher reads
 * the publish queue. That status is right. The word the queue printed for it was «ملغى», which says a
 * person stopped the row, and on a Thursday with nobody watching nobody did: the gate refused it on
 * its own record.
 *
 * The label is decided by one predicate on the row's own content, so this asserts the predicate and
 * the cases that matter: a refused week, an approved one, an ordinary cancellation, a row with no
 * content, and content that says something else.
 */
import assert from "node:assert/strict";

import { hadyRefusedByGate, HADY_REFUSAL_LABEL } from "../../src/features/admin/video-requests/refusal-label";

assert.equal(HADY_REFUSAL_LABEL, "مرفوضة من الفحص", "the chip names the gate, not a person");

assert.equal(
  hadyRefusedByGate({ workflow: "hady-program", hadyRefused: true, hadyReview: { status: "refused" } }),
  true,
  "a refused week is refused",
);
assert.equal(
  hadyRefusedByGate({ workflow: "hady-program", hadyReview: { status: "approved" } }),
  false,
  "an approved week is not",
);
assert.equal(hadyRefusedByGate({ hadyRefused: "true" }), false, "only a literal true counts - a string is not a record");
assert.equal(hadyRefusedByGate(null), false, "a row with no content is not a refusal");
assert.equal(hadyRefusedByGate([]), false, "and neither is an array");
assert.equal(hadyRefusedByGate({}), false, "nor content that says nothing");

console.log("video queue refusal label: a gate refusal reads «مرفوضة من الفحص», an ordinary cancellation does not.");
