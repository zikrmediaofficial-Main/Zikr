import assert from "node:assert/strict";
import {
  describeSocialClaimRejections,
  describeSkippedClaimForNoPlatform,
} from "../../src/features/social/services/social-publishing";

// On 2026-12-22 two due queue rows sat unclaimed for an evening. The drain wrote the reason down -
// "[social-worker] not claimed: <id> reason <reason>" - but only to the step log, and the step log
// answers 403 to a reader without a token, so the lane that had to explain it could not read it. The
// reason existed and was unfindable, which is the same outcome as not writing it.
//
// So every rejection is an annotation now, which the public API returns. The count and the reasons are
// also folded into one summary, because GitHub caps annotations per step and a dropped row must not
// make the total look smaller than it was.

// Nothing passed over: nothing to explain.
assert.equal(describeSocialClaimRejections(2, []), null);

// One row passed over: the annotation names it, the reason, and the count.
const one = describeSocialClaimRejections(0, [{ id: "346b9e99", reason: "video_not_approved" }]);
assert.ok(one);
assert.ok(one!.startsWith("::notice::"), "the summary is an annotation, not a plain log line");
assert.match(one!, /passed over 1/);
assert.match(one!, /video_not_approved=1/);
assert.match(one!, /346b9e99=video_not_approved/);

// A claim that took rows and passed others over says both, so "it published one thing" and "it
// skipped four" cannot be read as either alone.
const mixed = describeSocialClaimRejections(1, [
  { id: "a", reason: "no_attemptable_platform", detail: "youtube=attempts_exhausted" },
  { id: "b", reason: "no_attemptable_platform", detail: "youtube=attempts_exhausted" },
  { id: "c", reason: "batch_full" },
]);
assert.match(mixed!, /claim took 1 row\(s\) and passed over 3/);
assert.match(mixed!, /no_attemptable_platform=2/);
assert.match(mixed!, /batch_full=1/);

// The cap case: more rows than the named list carries. The total and the reasons survive even when the
// row ids cannot, and the remainder is stated rather than silently dropped.
const many = Array.from({ length: 14 }, (_, index) => ({ id: "row-" + index, reason: "batch_full" }));
const capped = describeSocialClaimRejections(0, many);
assert.match(capped!, /passed over 14/);
assert.match(capped!, /batch_full=14/);
assert.match(capped!, /and 4 more/);
assert.equal((capped!.match(/row-/g) ?? []).length, 10, "ten rows are named, the rest are counted");

// The branch where the claim is never called at all. A green run with no provider enabled must say
// that it never looked, or it reads exactly like a queue with nothing due.
const skipped = describeSkippedClaimForNoPlatform();
assert.ok(skipped.startsWith("::warning::"), "the skipped claim is an annotation");
assert.match(skipped, /no queue row was considered/);
assert.match(skipped, /by configuration, not by selection/);

console.log("social claim rejections: every passed-over row is an annotation a reader can find");
