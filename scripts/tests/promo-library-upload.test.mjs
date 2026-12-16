import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { parseUsage, checkBalance, planBatch, mergeUploads, requestRowPayload } from "../upload-promo-library.mjs";

// The ceiling is the owner's money. Three shapes have to behave: a readable balance that has room,
// a readable balance that does not, and a response this script cannot read at all - which must refuse
// rather than assume the batch is free.

const creditsOnly = parseUsage({ credits: { usage: 3, limit: 25 }, storage: { usage: 10, limit: 1000 } });
assert.deepEqual(creditsOnly.credits, { usage: 3, limit: 25 });
assert.equal(checkBalance(creditsOnly, 100).ok, true);
assert.equal(checkBalance(parseUsage({ credits: { usage: 25, limit: 25 } }), 1).ok, false);

const storageOnly = parseUsage({ storage: { usage: 900, limit: 1000 }, bandwidth: { usage: 1, limit: 2 } });
assert.equal(storageOnly.credits, null);
assert.equal(checkBalance(storageOnly, 50).ok, true);
assert.equal(checkBalance(storageOnly, 101).ok, false, "a batch that does not fit in storage must be refused");

assert.throws(() => parseUsage({ requests: 12 }), /neither credits nor storage/);
assert.throws(() => parseUsage(null), /no object/);

// A batch planned with a file missing is not a batch: it is a library that will look finished and not be.
const dir = mkdtempSync(join(tmpdir(), "promo-"));
writeFileSync(join(dir, "a.mp4"), Buffer.alloc(10));
writeFileSync(join(dir, "a-silent.mp4"), Buffer.alloc(4));
const manifest = {
  items: [
    { slug: "a", file: "a.mp4", silent_file: "a-silent.mp4", status: "pending-upload", cloudinary: null },
    { slug: "b", file: "b.mp4", silent_file: "b-silent.mp4", status: "pending-upload", cloudinary: null },
  ],
  status_summary: { ready: 0, "pending-upload": 2 },
};
const plan = planBatch(manifest, dir, "");
assert.deepEqual(plan.uploads.map((entry) => entry.name).sort(), ["a-silent.mp4", "a.mp4"]);
assert.equal(plan.totalBytes, 14);
assert.deepEqual(plan.missing.sort(), ["b-silent.mp4", "b.mp4"]);

// What the upload returned is what the manifest records; an item that never uploaded keeps no URL.
const uploaded = [
  { slug: "a", kind: "video", publicId: "zikr-promo-a", secureUrl: "https://res.cloudinary.com/x/video/upload/v1/zikr-promo-a.mp4", bytes: 10 },
  { slug: "a", kind: "silent", publicId: "zikr-promo-a-silent", secureUrl: "https://res.cloudinary.com/x/video/upload/v1/zikr-promo-a-silent.mp4", bytes: 4 },
];
const withoutRow = mergeUploads(manifest, uploaded, "b", "2026-12-16T00:00:00.000Z");
const noRowA = withoutRow.items.find((item) => item.slug === "a");
assert.equal(noRowA.status, "uploaded-no-record", "a file with no request row is not ready: the publish path has nothing to reference");

const withRow = mergeUploads(
  manifest,
  uploaded.map((entry) => (entry.kind === "video" ? { ...entry, requestId: "req-1", manifestSha256: "abc" } : entry)),
  "b",
  "2026-12-16T00:00:00.000Z",
);
const a = withRow.items.find((item) => item.slug === "a");
const b = withRow.items.find((item) => item.slug === "b");
assert.equal(a.status, "ready");
assert.equal(a.request_id, "req-1");
assert.equal(a.manifest_sha256, "abc");
assert.equal(a.cloudinary.video.public_id, "zikr-promo-a");
assert.equal(a.cloudinary.silent.public_id, "zikr-promo-a-silent");
assert.equal(b.cloudinary, null, "an item that did not upload must carry no URL at all");
assert.equal(b.status, "upload-failed");
assert.deepEqual(withRow.status_summary, { ready: 1, "pending-upload": 0, "upload-failed": 1 });
assert.equal(manifest.items[0].status, "pending-upload", "the input manifest is not mutated");

// The row a film gets says only what the run knows. A duration or template version invented here would
// be read downstream as a measurement, and content_hash means something else in that table.
const payload = requestRowPayload(
  { slug: "a", title_ar: "نظرة عامة", section: "home", duration_seconds: 20.6, width: 720, height: 1280, fps: 30, file: "a.mp4", shows: "الرئيسية" },
  { secureUrl: "https://res.cloudinary.com/x/video/upload/v1/zikr-promo-a.mp4" },
  "deadbeef",
  "abc1234",
  "promo-library-v1",
);
assert.equal(payload.category, "other");
assert.equal(payload.status, "completed");
assert.equal(payload.provider, "promo-renderer");
assert.equal(payload.content.workflow, "promo-campaign");
assert.equal(payload.content.rendererCommit, "abc1234");
assert.equal(payload.content.manifestSha256, "deadbeef");
assert.match(payload.content.renderRecord, /Not produced by the video pipeline/);
for (const absent of ["render_duration_ms", "template_version", "source_hash", "content_hash"]) {
  assert.equal(absent in payload, false, absent + " must not be written: it was never measured");
}
assert.equal("render_duration_ms" in payload.content, false);
assert.equal("template_version" in payload.content, false);

console.log("promo-library-upload: the balance is read before the batch, and the manifest carries only what the upload returned");
