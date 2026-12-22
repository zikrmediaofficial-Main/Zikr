import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { sameMasterFile } from "../../src/features/videos/services/video-publish-approval";
import { stripComments } from "../lib/source-code.mjs";

// The approval gate compared the queue's master URL to the request's as strings. Since the media
// archive moved finished films to the GitHub release on 2026-12-20, one film is named twice - the
// Cloudinary render on the request, the archived copy on the release with an archive tag on the
// name - so the gate refused four films whose files were byte-identical, and the refusal read like
// corruption. assertPublishRowsAgree learned this first; these are the other two comparisons.

const cloud = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797753904/auto-7ad2822c-b19c-4e72-85b8-d881f932a62d-b56423f96f2ad8c5.mp4";
const release = "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-7ad2822c-b19c-4e72-85b8-d881f932a62d-b56423f96f2ad8c5.mp4";
const otherFilm = "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-adhkar-morning-17-0c3d458ac98a0af1.mp4";

// The real row from the gate's refusal message: the request carries the render, the queue row was
// repointed at the archived copy of the same bytes (12,674,653 bytes, sha256 b56423f96f2ad8c5...).
assert.equal(sameMasterFile(release, cloud), true, "a release copy and the Cloudinary render of one film are one file");
assert.equal(sameMasterFile(cloud, release), true, "and the comparison is not one-directional");
assert.equal(sameMasterFile(cloud, cloud), true, "the same URL is the same file");
assert.equal(sameMasterFile(otherFilm, cloud), false, "two films are two files, whatever hosts they are on");

// The shape the brief described for the musa row: a queue row on the release whose name carries the
// archive tag, and a request still naming the Cloudinary render. Same film, two names.
const musaQueue = "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-371f8861-c4b2-4f19-9d31-6a0e3b7c5d84-3e1729ac10b022a3.mp4";
const musaRequest = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797761400/auto-371f8861-c4b2-4f19-9d31-6a0e3b7c5d84-3e1729ac10b022a3.mp4";
assert.equal(sameMasterFile(musaQueue, musaRequest), true, "the archive tag is not a different film");

// A host we cannot identify is not evidence of a match: the comparison falls back to the string.
assert.equal(
  sameMasterFile("https://evil.example/auto-7ad2822c-b19c-4e72-85b8-d881f932a62d-b56423f96f2ad8c5.mp4", cloud),
  false,
  "an unapproved host must not be matched by file name",
);
assert.equal(sameMasterFile("", cloud), false, "an empty URL matches nothing");

// And the gate itself must not go back to comparing strings. Both branches - the film and the clip -
// read the same rule, so a fix in one of them is not a fix.
const source = stripComments(readFileSync("src/features/videos/services/video-publish-approval.ts", "utf8"));
assert.doesNotMatch(
  source,
  /video_url\.trim\(\) !== input\.queuedVideoUrl\.trim\(\)/,
  "no branch may compare the master URLs as strings; use sameMasterFile",
);
assert.equal(
  (source.match(/if \(!sameMasterFile\(input\.queuedVideoUrl, input\.request\.video_url\)\)/g) ?? []).length,
  2,
  "both the film gate and the clip gate must compare by file identity",
);

console.log("master file identity: the approval gate compares files, not URLs");
