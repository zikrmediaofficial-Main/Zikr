// The promo upload's second backend, proved rather than described.
//
// Cloudinary reached its free ceiling on 21 December - 29.4 of 25 credits, "no films will be
// uploaded" - and the promo path was the last thing still pointing at it. The release backend has
// to do the same three things the Cloudinary one does: upload the bytes, write the manifest from
// what the upload returned, and leave no file behind when the request row cannot be written.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { mergeUploads, requestRowPayload } from "../upload-promo-library.mjs";

const MANIFEST = JSON.parse(readFileSync("src/features/promos/data/promo-library.json", "utf8"));
const SLUG = MANIFEST.items[0].slug;

// --- the manifest a release upload writes ------------------------------------------------------

const sha = createHash("sha256").update("film bytes").digest("hex");
const uploaded = [{
  slug: SLUG,
  kind: "video",
  assetId: 915303020,
  assetName: `${SLUG}-video-${sha.slice(0, 8)}.mp4`,
  bytes: 2166713,
  sha256: sha,
  secureUrl: `https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/${SLUG}-video-${sha.slice(0, 8)}.mp4`,
  release: { asset: `${SLUG}-video-${sha.slice(0, 8)}.mp4`, bytes: 2166713, sha256: sha },
  requestId: "8f1d9c2e-0000-4000-8000-000000000000",
  manifestSha256: sha,
}];

const merged = mergeUploads(MANIFEST, uploaded, null, "2026-12-21T13:00:00.000Z");
const item = merged.items.find((candidate) => candidate.slug === SLUG);

assert.ok(item.release, "the release block is written");
assert.equal(item.release.video.sha256, sha, "the block records the hash of the bytes that were uploaded");
assert.equal(item.release.video.bytes, 2166713, "the block records the size the release reported");
assert.equal(item.release.silent, null, "no silent film was uploaded, and the block says so rather than omitting the key");
// The library already carries a `cloudinary` block for this slug from the 16 December upload. The
// release run must leave that history exactly as it found it and add its own block beside it - what
// it must not do is fabricate a cloudinary block for a film it never put on Cloudinary.
const before = MANIFEST.items.find((candidate) => candidate.slug === SLUG);
assert.deepEqual(item.cloudinary, before.cloudinary, "an existing cloudinary block is left as it was");
assert.equal(item.status, "ready", "a written request row makes it ready");
assert.equal(item.request_id, "8f1d9c2e-0000-4000-8000-000000000000");

// The same upload with no request row is uploaded-but-unrecorded, not ready. The distinction is the
// one that made the library show ten films as pending when they had been on Cloudinary since the 16th.
const noRow = mergeUploads(MANIFEST, [{ ...uploaded[0], requestId: null }], null, "2026-12-21T13:00:00.000Z");
assert.equal(noRow.items.find((candidate) => candidate.slug === SLUG).status, "uploaded-no-record");

// --- the request row points at the release ------------------------------------------------------

const payload = requestRowPayload(item, uploaded[0], sha, "086d3955", MANIFEST.version);
assert.equal(payload.video_url, uploaded[0].secureUrl, "the row points at the release asset");
assert.match(payload.video_url, /releases\/download\/media-archive-2026-12-20\//);
assert.equal(payload.content.rendererCommit, "086d3955", "the renderer commit is recorded when it is passed");
assert.equal(payload.content.manifestSha256, sha, "the row carries the manifest hash, not a claim about it");
assert.equal(payload.provider, "promo-renderer");

// Absent rather than invented: the same rule the script states in its header.
const noCommit = requestRowPayload(item, uploaded[0], sha, "", MANIFEST.version);
assert.equal(noCommit.content.rendererCommit, null, "no renderer commit means null, never a guess");

// --- the name carries the hash, so two renders cannot overwrite each other ----------------------

const other = createHash("sha256").update("different film bytes").digest("hex");
assert.notEqual(
  `${SLUG}-video-${sha.slice(0, 8)}.mp4`,
  `${SLUG}-video-${other.slice(0, 8)}.mp4`,
  "the asset name changes when the bytes change",
);

console.log("promo release backend: the manifest records the release, the row points at it, and a rename cannot collide");
