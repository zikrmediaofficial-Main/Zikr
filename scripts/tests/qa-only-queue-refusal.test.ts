import assert from "node:assert/strict";

import { queueRefusalForRequestContent } from "../../src/features/videos/services/qa-only-queue-refusal";
import { sweepMissingQueueRows, type SweepCandidate } from "../../src/features/social/services/video-queue-backfill-sweep";

// A QA render is not a film that lost its queue row; it is a film that was never meant to have one.
// Request da469fb1 sat on the publish queue on 2026-12-26 deferring every slot with "the video is not
// registered in the public catalog yet" - which was true, and by design. The worker refuses these in
// its own enqueue; this asserts the refusal is reachable by any writer, and that the sweep does not
// offer one every tick.
assert.match(
  String(queueRefusalForRequestContent({ qaOnly: true })),
  /QA-only render/,
  "a QA-only request must be refused by name",
);
assert.equal(queueRefusalForRequestContent({ qaOnly: false }), null, "a normal request is not refused");
assert.equal(queueRefusalForRequestContent({}), null, "content with no flag is not refused");
assert.equal(queueRefusalForRequestContent(null), null, "missing content is not refused");
assert.equal(queueRefusalForRequestContent("qaOnly: true"), null, "a string is not a flag");

// The sweep must refuse it before it asks whether a row exists, and must report it rather than
// dropping it: a refusal a person cannot see is the silence this whole day has been about.
const candidates: SweepCandidate[] = [
  { id: "qa-film", category: "quran", content: { qaOnly: true } },
  { id: "real-film", category: "quran", content: { qaOnly: false } },
];
const enqueued: string[] = [];
const result = await sweepMissingQueueRows(
  {
    findCandidates: async () => candidates,
    existingRows: async () => [],
    enqueue: async (candidate) => { enqueued.push(candidate.id); return { status: "queued" }; },
    apply: true,
  },
  10,
);

assert.deepEqual(enqueued, ["real-film"], "only the film that is meant for the channel is enqueued");
assert.equal(result.queued, 1);
assert.equal(result.refused.length, 1, "the QA render is reported as refused, not silently skipped");
assert.equal(result.refused[0].id, "qa-film");
assert.match(result.refused[0].reason, /QA-only/);

console.log("qa-only-queue-refusal: ok (a QA render cannot be queued by any writer that asks)");
