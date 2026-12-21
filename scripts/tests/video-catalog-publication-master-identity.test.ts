import assert from "node:assert/strict";

import { evaluateVideoCatalogPublication } from "../../src/features/social/services/video-catalog-publication-policy";

// Real rows from 2026-12-21. The media archive moved the masters to the release on 2026-12-20 and the
// catalog was reconciled to the release URL, while some queue rows still named the Cloudinary render.
// The two URLs serve byte-identical masters, so they are one film and this gate has to say so.
const musaRequest = "371f8861-0d3d-49e2-8099-ca156cfed6f1";
const musaRender = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797753808/auto-371f8861-0d3d-49e2-8099-ca156cfed6f1-3e1729ac10b022a3.mp4";
const musaArchive = "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-371f8861-0d3d-49e2-8099-ca156cfed6f1-3e1729ac10b022a3.mp4";

// defe68f3: the archive appends its own tag on top of the render's name, and both files are
// 6,138,129 bytes.
const morningRequest = "9f0c2f55-0000-4000-8000-00000000aa01";
const morningRender = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797738916/auto-adhkar-morning-16-620cbc29ac453f68.mp4";
const morningArchive = "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-adhkar-morning-16-620cbc29ac453f68-424088b2.mp4";

function input(queuedVideoUrl: string, catalogVideoUrl: string, requestId = musaRequest, overrides: Record<string, unknown> = {}) {
  return {
    contentId: requestId,
    queuedVideoUrl,
    requestAudience: "general",
    queueAudience: "general",
    queueKidsContentQaStatus: null,
    masterBytesVerified: true,
    row: {
      published: true,
      metadata: {
        generator: "zikr_internal_video_factory",
        videoGenerationRequestId: requestId,
        generatedVideoUrl: catalogVideoUrl,
        mediaState: "release_ready",
        audience: "general",
        automatedVideoQa: { status: "passed" },
        ...overrides,
      },
    },
  };
}

function blockedReason(decision: { status: string; reason?: string }): string {
  assert.equal(decision.status, "blocked");
  return decision.reason ?? "";
}

assert.deepEqual(
  evaluateVideoCatalogPublication(input(musaRender, musaArchive)),
  { status: "approved" },
  "the render and its archived copy are one film on two approved hosts",
);

assert.deepEqual(
  evaluateVideoCatalogPublication(input(morningRender, morningArchive)),
  { status: "approved" },
  "the archive's extra tag is not a different film",
);

assert.deepEqual(
  evaluateVideoCatalogPublication(input(morningArchive, morningArchive)),
  { status: "approved" },
  "identical URLs still pass",
);

const staleQueue = blockedReason(evaluateVideoCatalogPublication(input(morningRender, musaArchive, morningRequest)));
assert.match(staleQueue, /The queue row is the stale side/);
assert.match(staleQueue, /queue=https:\/\/res\.cloudinary\.com\//);
assert.match(staleQueue, /catalog=https:\/\/github\.com\//);

const staleCatalog = blockedReason(evaluateVideoCatalogPublication(input(morningArchive, morningRender, morningRequest)));
assert.match(staleCatalog, /The catalog is the stale side/);

const untrusted = blockedReason(
  evaluateVideoCatalogPublication(input(morningRender, "https://evil.example/auto-adhkar-morning-16-620cbc29ac453f68.mp4", morningRequest)),
);
assert.match(untrusted, /are not the same film/);
assert.doesNotMatch(untrusted, /stale side/, "an unapproved host is not evidence of which side is stale");

assert.match(
  blockedReason(evaluateVideoCatalogPublication(input(morningRender, morningArchive, morningRequest, { mediaState: "purged" }))),
  /retired or unavailable/,
  "the media-state refusal still runs after the master check",
);

console.log("video-catalog-publication-master-identity: ok (two approved hosts, one film; a refusal names the stale side)");
