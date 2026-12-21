import assert from "node:assert/strict";
import { mergePublishedCatalogRefresh } from "@/features/videos/services/video-publish-approval";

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

// Catalog identity coverage lives in publish-rows-agree-across-hosts.test.ts, which exercises
// streamed legacy bytes, render-time digests, fetch failures and real content differences.

console.log(
  "video catalog write-back: stale master and QA state fail at the render, catalog identity is tested separately",
);
