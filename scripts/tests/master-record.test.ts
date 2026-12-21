/**
 * A master is recorded as four facts, in the write that publishes it.
 *
 * On 2026-12-21, 21 published films pointed at a Cloudinary copy that had been deleted. They were
 * repairable only because the file name still carried the publicId, and only after a second pass
 * matched by size. A record with the host and the sha of the bytes would have answered "which file is
 * this" without either. This pins the shape, and pins that the worker writes it in the same object
 * that carries generatedVideoUrl rather than somewhere later.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { masterRecordFor } from "../../src/features/videos/services/master-record";

const sha = "a".repeat(64);

// The four facts.
const record = masterRecordFor({
  url: "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/hud-v2-4b590d8a.mp4",
  sha256: sha,
  bytes: 52765632,
  recordedAt: "2026-12-21T10:00:00.000Z",
});
assert.deepEqual(record, {
  url: "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/hud-v2-4b590d8a.mp4",
  host: "github.com",
  sha256: sha,
  bytes: 52765632,
  recordedAt: "2026-12-21T10:00:00.000Z",
});

// A url that will not parse is still a master; its host is simply unknown, not invented.
assert.equal(masterRecordFor({ url: "not a url" })?.host, "");
assert.equal(masterRecordFor({ url: "https://res.cloudinary.com/x/y.mp4" })?.host, "res.cloudinary.com");

// No url means no record: a record without a url reads as "the master is known" and is not.
assert.equal(masterRecordFor({ url: "" }), null);
assert.equal(masterRecordFor({ url: "   " }), null);
assert.equal(masterRecordFor({ url: null }), null);

// A sha that is not a sha is not recorded, and neither is a size that is not a size.
assert.equal(masterRecordFor({ url: "https://x/a.mp4", sha256: "abc123" })?.sha256, null);
assert.equal(masterRecordFor({ url: "https://x/a.mp4", sha256: sha.toUpperCase() })?.sha256, sha);
assert.equal(masterRecordFor({ url: "https://x/a.mp4", bytes: 0 })?.bytes, null);
assert.equal(masterRecordFor({ url: "https://x/a.mp4", bytes: -5 })?.bytes, null);
assert.equal(masterRecordFor({ url: "https://x/a.mp4", bytes: "n/a" })?.bytes, null);

// The wiring: the sha is taken once at upload, carried on mediaStorage, and written into the catalog
// metadata in both the create and the refresh branch - the same object that carries the master url.
const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
assert.match(worker, /const sha256 = createHash\("sha256"\)\.update\(bytes\)\.digest\("hex"\);/, "one hash at upload");
assert.match(worker, /const digest = sha256\.slice\(0, 16\);/, "the publicId suffix comes from that same hash");
assert.match(worker, /sha256: uploadedMedia\.sha256/, "the sha is carried on mediaStorage");
assert.equal(
  (worker.match(/master: masterRecordFor\(\{/g) ?? []).length,
  2,
  "the catalog metadata records the master in both the create and the refresh branch",
);
