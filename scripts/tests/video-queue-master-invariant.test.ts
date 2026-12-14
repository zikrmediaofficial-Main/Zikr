import assert from "node:assert/strict";
import { assertQueueMasterMatches, queueMasterMismatch } from "../../src/features/videos/services/video-publish-approval";

// The queue row and the request each carry the master URL. One place may reconcile them - the completion
// path - and everywhere else a disagreement is a caller's defect, so it throws with both URLs rather than
// being papered over by a helper.

const A = "https://cdn.example/auto-abc-ad2b4f8c5fc9d449.mp4";
const B = "https://cdn.example/auto-abc-2c8423ada73f27ae.mp4";

assert.equal(queueMasterMismatch({ queueVideoUrl: A, requestVideoUrl: A }), null, "agreement is not a mismatch");
assert.equal(queueMasterMismatch({ queueVideoUrl: null, requestVideoUrl: B }), null, "a request with no queue row is fine");
assert.equal(queueMasterMismatch({ queueVideoUrl: A, requestVideoUrl: null }), null, "a queue row before the render is fine");
assert.deepEqual(queueMasterMismatch({ queueVideoUrl: A, requestVideoUrl: B }), { queueVideoUrl: A, requestVideoUrl: B });

assert.throws(
  () => assertQueueMasterMatches({ queueVideoUrl: A, requestVideoUrl: B, where: "completion" }),
  (error: Error) => error.message.includes(A) && error.message.includes(B),
  "the failure names both files, because a mismatch with one URL in it is unreadable",
);
assert.doesNotThrow(() => assertQueueMasterMatches({ queueVideoUrl: A, requestVideoUrl: A, where: "completion" }));

console.log("video queue master: agreement passes, disagreement throws with both URLs, empty sides are not a mismatch.");
