import assert from "node:assert/strict";

import { assertPublishRowsAgree, masterFileIdentity } from "../../src/features/videos/services/video-publish-approval";

// The real row from 2026-12-21, copied from the gate's own refusal message: the queue and the request
// still name the Cloudinary render, the catalog and its generated field name the archived copy on the
// GitHub release, and the two files are byte-identical (12,674,653 bytes, sha256 b56423f96f2ad8c5...).
// The audit learned the release host on 2026-12-20 (393d34ef) and this gate did not, so this row was
// refused at the 06:00Z slot with "the master URL disagrees across rows".
const cloud = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797753904/auto-7ad2822c-b19c-4e72-85b8-d881f932a62d-b56423f96f2ad8c5.mp4";
const release = "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-7ad2822c-b19c-4e72-85b8-d881f932a62d-b56423f96f2ad8c5.mp4";
const snapshot = { requestQaStatus: "passed", queueQaStatus: "passed" };

assert.doesNotThrow(
  () => assertPublishRowsAgree({ queueVideoUrl: cloud, requestVideoUrl: cloud, catalogVideoUrl: release, catalogGeneratedVideoUrl: release, ...snapshot }),
  "one file on two approved hosts is one master",
);

assert.doesNotThrow(
  () => assertPublishRowsAgree({
    queueVideoUrl: "https://res.cloudinary.com/dcuveyab9/video/upload/v1797739021/auto-adhkar-evening-16-eac91d5c8cfc9bb0.mp4",
    requestVideoUrl: "https://res.cloudinary.com/dcuveyab9/video/upload/v1797739021/auto-adhkar-evening-16-eac91d5c8cfc9bb0.mp4",
    catalogVideoUrl: "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-adhkar-evening-16-eac91d5c8cfc9bb0-427498ee.mp4",
    catalogGeneratedVideoUrl: "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-adhkar-evening-16-eac91d5c8cfc9bb0-427498ee.mp4",
    ...snapshot,
  }),
  "an archive tag is not a different film",
);

assert.equal(masterFileIdentity("https://res.cloudinary.com/x/video/upload/v1/prophets-clay/saleh-ep5.mp4"), "saleh-ep5");
assert.equal(masterFileIdentity("https://github.com/o/r/releases/download/tag/saleh-ep5-0b9514b0.mp4"), "saleh-ep5");

assert.equal(masterFileIdentity("https://evil.example/auto-7ad2822c-b56423f96f2ad8c5.mp4"), null);
assert.throws(
  () => assertPublishRowsAgree({
    queueVideoUrl: cloud,
    requestVideoUrl: cloud,
    catalogVideoUrl: "https://evil.example/auto-7ad2822c-b19c-4e72-85b8-d881f932a62d-b56423f96f2ad8c5.mp4",
    catalogGeneratedVideoUrl: "https://evil.example/auto-7ad2822c-b19c-4e72-85b8-d881f932a62d-b56423f96f2ad8c5.mp4",
    ...snapshot,
  }),
  "an unapproved host is refused rather than matched by name",
);

assert.throws(
  () => assertPublishRowsAgree({
    queueVideoUrl: cloud,
    requestVideoUrl: cloud,
    catalogVideoUrl: "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-adhkar-morning-17-0c3d458ac98a0af1.mp4",
    catalogGeneratedVideoUrl: "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-adhkar-morning-17-0c3d458ac98a0af1.mp4",
    ...snapshot,
  }),
  "different films are refused even when both hosts are ours",
);

assert.doesNotThrow(
  () => assertPublishRowsAgree({ queueVideoUrl: cloud, requestVideoUrl: cloud, catalogVideoUrl: cloud, catalogGeneratedVideoUrl: cloud, ...snapshot }),
  "four identical URLs pass",
);

// The fingerprint pair used to be compared here and it was a hash of the master URL, so a host move
// refused a film that had not changed: 14c2c009 at 16:00Z on 2026-12-21. The approval is bound to the
// file's digest now, checked against the bytes the row would publish, and the stored hashes are
// history. What still refuses here is the QA verdict, which is about the render rather than the host.
assert.doesNotThrow(
  () => assertPublishRowsAgree({ queueVideoUrl: cloud, requestVideoUrl: cloud, catalogVideoUrl: release, catalogGeneratedVideoUrl: release, ...snapshot }),
  "a stale fingerprint pair no longer refuses; the digest check decides",
);
assert.throws(
  () => assertPublishRowsAgree({ queueVideoUrl: cloud, requestVideoUrl: cloud, catalogVideoUrl: release, catalogGeneratedVideoUrl: release, requestQaStatus: "passed", queueQaStatus: "failed" }),
  "a QA disagreement still refuses",
);

console.log("publish-rows-agree-across-hosts: ok");
