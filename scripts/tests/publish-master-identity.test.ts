import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { assertPublishRowsAgree, readMediaDigest } from "../../src/features/videos/services/video-publish-approval";

const RENDER = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797738960/auto-quran-khatmah-16-33-2d7f5b757ef80e29.mp4";
const RELEASE = "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-quran-khatmah-16-33-2d7f5b757ef80e29-f5eb9cb6.mp4";
const OTHER = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797000000/auto-something-else-aaaaaaaaaaaaaaaa.mp4";
const RENDER_DIGEST = "f5eb9cb6" + "0".repeat(56);
const OTHER_DIGEST = "b".repeat(64);
const SNAPSHOT = "c".repeat(64);

const base = {
  queueVideoUrl: RENDER,
  requestVideoUrl: RENDER,
  catalogVideoUrl: RELEASE,
  catalogGeneratedVideoUrl: RELEASE,
  requestSnapshotHash: SNAPSHOT,
  catalogSnapshotHash: SNAPSHOT,
};

const recorded = readMediaDigest({
  mediaDigest: {
    render: { sha256: RENDER_DIGEST, url: RENDER },
    release: { sha256: RENDER_DIGEST, url: RELEASE },
  },
});

test("c67fef05 publishes while its catalog is on the release and its request still names the render", () => {
  assert.ok(recorded, "the digest record is read off the catalog row");
  assert.doesNotThrow(
    () => assertPublishRowsAgree({ ...base, catalogMediaDigest: recorded }),
    "one film, two hosts: the same bytes on the archive and on the render's host must publish",
  );
});

test("four identical URLs still publish without any digest record", () => {
  assert.doesNotThrow(() => assertPublishRowsAgree({
    ...base,
    catalogVideoUrl: RENDER,
    catalogGeneratedVideoUrl: RENDER,
  }), "the old path must keep working for rows that never moved");
});

test("a disagreement with no digest record is refused, and the refusal names the unblock", () => {
  assert.throws(
    () => assertPublishRowsAgree({ ...base, catalogMediaDigest: null }),
    (error: Error) => {
      assert.match(error.message, /records no media digest/, "the refusal says what is missing");
      assert.match(error.message, /metadata\.mediaDigest/, "and what fixes it");
      assert.doesNotMatch(error.message, /Refresh the catalog row from the render/,
        "the prescription that undid a migration must be gone");
      return true;
    },
  );
});

test("a digest record that does not name the served URL is not proof", () => {
  assert.throws(
    () => assertPublishRowsAgree({ ...base, catalogMediaDigest: recorded, queueVideoUrl: OTHER }),
    /records no media digest/,
    "an unrecorded URL has no proof, so the publish stops",
  );
});

test("two different films are still refused, digests and all", () => {
  const mixed = readMediaDigest({
    mediaDigest: {
      render: { sha256: OTHER_DIGEST, url: OTHER },
      release: { sha256: RENDER_DIGEST, url: RELEASE },
    },
  });
  assert.throws(
    () => assertPublishRowsAgree({ ...base, queueVideoUrl: OTHER, requestVideoUrl: OTHER, catalogMediaDigest: mixed }),
    /name different films/,
    "a real mismatch between the render and the archive must not pass as a migration",
  );
});

test("the gate reads the record from the catalog row at the publish pass", () => {
  const source = readFileSync("src/features/social/services/social-publishing.ts", "utf8");
  assert.match(source, /catalogMediaDigest: readMediaDigest\(catalogMetadata\)/,
    "the publish pass passes the row's digest record to the gate");
  const gate = readFileSync("src/features/videos/services/video-publish-approval.ts", "utf8");
  assert.doesNotMatch(gate, /Refresh the catalog row from the render before publishing it/,
    "the refusal no longer tells an operator to undo a migration");
});
