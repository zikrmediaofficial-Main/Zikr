import assert from "node:assert/strict";
import { createHash } from "node:crypto";

import { assertPublishRowsAgree } from "../../src/features/videos/services/video-publish-approval";

const queue = "https://res.cloudinary.com/dcuveyab9/video/upload/v1/render/film-render.mp4";
const request = "https://res.cloudinary.com/dcuveyab9/video/upload/v1/request/film-request.mp4";
const catalog = "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/archive/catalog-copy.mp4";
const generated = "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/archive/generated-copy.mp4";
const snapshot = { requestQaStatus: "passed", queueQaStatus: "passed" };
const sameBytes = "same film bytes";
const differentSameSizeBytes = "diff film bytes";
const longerBytes = "a longer different film";

function fetchFrom(files: Map<string, string>, calls: string[] = []) {
  return async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    const bytes = files.get(url);
    return bytes ? new Response(bytes, { status: 200 }) : new Response(null, { status: 404 });
  };
}

const allFiles = new Map([
  [queue, sameBytes],
  [request, sameBytes],
  [catalog, sameBytes],
  [generated, sameBytes],
]);

// Legacy rows have no digest on either side. Names and hosts differ, so the gate streams each unique
// URL and compares the actual bytes. Equal content passes even when every URL string is different.
const fetchCalls: string[] = [];
await assert.doesNotReject(() => assertPublishRowsAgree({
  queueVideoUrl: queue,
  requestVideoUrl: request,
  catalogVideoUrl: catalog,
  catalogGeneratedVideoUrl: generated,
  ...snapshot,
  fetchImpl: fetchFrom(allFiles, fetchCalls),
}));
assert.equal(fetchCalls.length, 4, "each distinct legacy URL is streamed once");

// Render-time/catalog digests avoid downloading large files on new rows.
const digest = createHash("sha256").update(sameBytes).digest("hex");
const mustNotFetch = async () => { throw new Error("recorded digests should avoid a download"); };
await assert.doesNotReject(() => assertPublishRowsAgree({
  queueVideoUrl: queue,
  requestVideoUrl: request,
  catalogVideoUrl: catalog,
  catalogGeneratedVideoUrl: generated,
  queueSha256: digest,
  requestSha256: digest,
  catalogSha256: digest,
  catalogGeneratedSha256: digest,
  ...snapshot,
  fetchImpl: mustNotFetch,
}));

// When only one side recorded a sha, fetch only the other URL and compare against that sha.
const oneSideCalls: string[] = [];
await assert.doesNotReject(() => assertPublishRowsAgree({
  queueVideoUrl: queue,
  requestVideoUrl: queue,
  catalogVideoUrl: catalog,
  catalogGeneratedVideoUrl: catalog,
  queueSha256: digest,
  ...snapshot,
  fetchImpl: fetchFrom(new Map([[catalog, sameBytes]]), oneSideCalls),
}));
assert.deepEqual(oneSideCalls, [catalog]);

await assert.rejects(
  () => assertPublishRowsAgree({
    queueVideoUrl: queue,
    requestVideoUrl: queue,
    catalogVideoUrl: catalog,
    catalogGeneratedVideoUrl: catalog,
    ...snapshot,
    fetchImpl: fetchFrom(new Map([[queue, sameBytes], [catalog, longerBytes]])),
  }),
  /different size/,
  "real byte-length differences are reported specifically",
);

await assert.rejects(
  () => assertPublishRowsAgree({
    queueVideoUrl: queue,
    requestVideoUrl: queue,
    catalogVideoUrl: catalog,
    catalogGeneratedVideoUrl: catalog,
    ...snapshot,
    fetchImpl: fetchFrom(new Map([[queue, sameBytes], [catalog, differentSameSizeBytes]])),
  }),
  /different sha/,
  "same-sized but different file content is reported as a sha difference",
);

await assert.rejects(
  () => assertPublishRowsAgree({
    queueVideoUrl: queue,
    requestVideoUrl: queue,
    catalogVideoUrl: catalog,
    catalogGeneratedVideoUrl: catalog,
    ...snapshot,
    fetchImpl: fetchFrom(new Map([[queue, sameBytes]])),
  }),
  (error: Error) => error.message.includes("could not fetch " + catalog),
  "an unavailable URL is named rather than described as a mismatch",
);

await assert.rejects(
  () => assertPublishRowsAgree({
    queueVideoUrl: queue,
    requestVideoUrl: queue,
    catalogVideoUrl: catalog,
    catalogGeneratedVideoUrl: catalog,
    queueSha256: "a".repeat(64),
    catalogSha256: "b".repeat(64),
    ...snapshot,
    fetchImpl: mustNotFetch,
  }),
  /different sha/,
  "conflicting recorded digests fail without downloading",
);

await assert.rejects(
  () => assertPublishRowsAgree({
    queueVideoUrl: queue,
    requestVideoUrl: queue,
    catalogVideoUrl: queue,
    catalogGeneratedVideoUrl: queue,
    queueSha256: digest,
    requestSha256: digest,
    catalogSha256: digest,
    catalogGeneratedSha256: digest,
    requestQaStatus: "passed",
    queueQaStatus: "failed",
  }),
  /QA verdict disagrees/,
  "the independent QA-verdict gate remains in force",
);

await assert.rejects(
  () => assertPublishRowsAgree({
    queueVideoUrl: queue,
    requestVideoUrl: queue,
    catalogVideoUrl: queue,
    catalogGeneratedVideoUrl: null,
  }),
  /missing from catalogGenerated/,
);

console.log("publish-rows-agree-across-hosts: content identity uses recorded hashes or streamed bytes");
