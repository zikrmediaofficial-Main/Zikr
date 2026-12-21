import assert from "node:assert/strict";
import {
  assertPublishRowsAgree,
  mergePublishedCatalogRefresh,
} from "@/features/videos/services/video-publish-approval";

/**
 * The negative test for the catalog write-back, written as the thing that would have caught
 * 2026-12-13.
 *
 * The catalog registration path returned early for an already-published video, so a re-render left
 * the catalog describing the previous render. The catalog document carries two master fields and an
 * approval fingerprint, and a refresh that moves one of them and not the others produces a row that
 * disagrees with itself. The publisher reads that row, so the failure surfaced at publish time as
 *
 *   "The catalog automated QA snapshot does not match the current generation request."
 *
 * three steps after the mistake. These assertions put the failure at the render instead.
 */

const OLD_MASTER = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797114907/old.mp4";
const NEW_MASTER = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797160672/new.mp4";
const OLD_SNAPSHOT = "412e2d263531ee0ebff77b88b25aa4f30cbd3be218429327f9b027c9d98a710a";
const NEW_SNAPSHOT = "ddef55b7e0ed1efcab452a30a4d42deb845a0149e068abccdddad9a407246cbe";

const existingMetadata = {
  videoUrl: OLD_MASTER,
  generatedVideoUrl: OLD_MASTER,
  approvalSnapshotHash: OLD_SNAPSHOT,
  published: true,
  slug: "zikr-2fec6ed1",
};

const refreshed = {
  videoUrl: NEW_MASTER,
  generatedVideoUrl: NEW_MASTER,
  approvalSnapshotHash: NEW_SNAPSHOT,
};

// 1. The honest refresh: one master, one fingerprint, and the row's other fields kept.
const merged = mergePublishedCatalogRefresh({ existingMetadata, refreshed });
assert.equal(merged.videoUrl, NEW_MASTER, "the refresh must move the master");
assert.equal(merged.generatedVideoUrl, NEW_MASTER, "both master fields must move together");
assert.equal(merged.approvalSnapshotHash, NEW_SNAPSHOT, "the fingerprint must move with the master");
assert.equal(merged.slug, "zikr-2fec6ed1", "the refresh must not drop what the site shows");

// 2. The bug, exactly: the master moves and generatedVideoUrl is left stale. This is the state the
//    catalog was actually in, and it must fail at the render rather than at the publish.
assert.throws(
  () =>
    mergePublishedCatalogRefresh({
      existingMetadata,
      refreshed: { videoUrl: NEW_MASTER, approvalSnapshotHash: NEW_SNAPSHOT },
    }),
  /two masters on one row/,
  "a refresh that leaves generatedVideoUrl stale must fail, not pass with one field moved",
);

// 3. A master with no fingerprint is the same class: the row would vouch for a render it cannot
//    describe.
assert.throws(
  () =>
    mergePublishedCatalogRefresh({
      existingMetadata,
      refreshed: { videoUrl: NEW_MASTER, generatedVideoUrl: NEW_MASTER },
    }),
  /stale approval fingerprint/,
  "a refresh that keeps the old fingerprint must fail",
);

// 4. A row with no master at all is not a refresh.
assert.throws(
  () =>
    mergePublishedCatalogRefresh({
      existingMetadata: { published: true },
      refreshed: { approvalSnapshotHash: NEW_SNAPSHOT },
    }),
  /without a master URL/,
  "a refresh that produces a row with no master must fail",
);

// 5. The four copies of one artifact, in the place a publish pass checks them.
const agreeing = {
  queueVideoUrl: NEW_MASTER,
  requestVideoUrl: NEW_MASTER,
  catalogVideoUrl: NEW_MASTER,
  catalogGeneratedVideoUrl: NEW_MASTER,
};
assert.doesNotThrow(() => assertPublishRowsAgree(agreeing), "four agreeing copies must publish");

// 6. Each of the four has been wrong separately today. Each one alone must stop the publish.
for (const field of ["queueVideoUrl", "requestVideoUrl", "catalogVideoUrl", "catalogGeneratedVideoUrl"] as const) {
  assert.throws(
    () => assertPublishRowsAgree({ ...agreeing, [field]: OLD_MASTER }),
    /master URL disagrees across rows/,
    `${field} disagreeing with the others must stop the publish`,
  );
  assert.throws(
    () => assertPublishRowsAgree({ ...agreeing, [field]: null }),
    /master URL is missing/,
    `${field} missing must stop the publish`,
  );
}

// 7. The approval is no longer bound to a URL-derived fingerprint here. On 2026-12-21 the media
//    archive moved the masters to the GitHub release and the rows were reconciled to the release
//    URL, which moved the derived fingerprint while the film had not changed; four due rows were
//    then refused by this comparison. The binding is the file's digest now, checked against the
//    bytes the row would publish (scripts/tests/master-file-digest.test.ts), so a stale hash on
//    either row is history rather than a refusal.
assert.doesNotThrow(
  () => assertPublishRowsAgree({ ...agreeing, catalogSnapshotHash: OLD_SNAPSHOT, requestSnapshotHash: OLD_SNAPSHOT }),
  "a fingerprint from before a host move must not stop the publish of the same film",
);

// 8. The QA verdict on the queue row is a copy taken at enqueue time and never refreshed. A
//    re-render that fails leaves the queue row saying "passed" for a render that no longer exists.
assert.throws(
  () => assertPublishRowsAgree({ ...agreeing, requestQaStatus: "blocked", queueQaStatus: "passed" }),
  /QA verdict disagrees/,
  "a queue row carrying an earlier render's verdict must stop the publish",
);
assert.doesNotThrow(
  () => assertPublishRowsAgree({ ...agreeing, requestQaStatus: "passed", queueQaStatus: "passed" }),
  "agreeing verdicts must publish",
);
assert.doesNotThrow(
  () => assertPublishRowsAgree({ ...agreeing }),
  "a row with no verdict at all is not a disagreement; the approval check owns that case",
);

console.log(
  "video catalog write-back: a stale master, fingerprint or QA verdict fails at the render, and disagreeing copies stop the publish",
);
