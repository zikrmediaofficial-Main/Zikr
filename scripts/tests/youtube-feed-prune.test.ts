import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  batchFeedPruneCandidates,
  planFeedPrune,
  prunableFromProbe,
  readProbeIds,
  FEED_PRUNE_BATCH_SIZE,
} from "../../src/features/videos/services/youtube-feed-prune";

// The listing is a window: the 24 newest rows. Everything older is absent from it and alive.
const cached = ["new-1", "new-2", "old-1", "old-2", "old-3"];
const fresh = new Set(["new-1", "new-2"]);
const candidates = planFeedPrune(cached, fresh);
assert.deepEqual(candidates, ["old-1", "old-2", "old-3"], "only rows the listing did not carry are candidates");
assert.deepEqual(planFeedPrune(cached, new Set(cached)), [], "a row the listing carried is never a candidate");
assert.deepEqual(planFeedPrune(["dup", "dup", "x"], new Set()), ["dup", "x"], "candidates are de-duplicated");

// A row is pruned only when YouTube answered about it and did not return it.
assert.deepEqual(
  prunableFromProbe(["old-1", "old-2"], { ok: true, availableIds: ["old-2"] }),
  ["old-1"],
  "a video YouTube no longer serves is prunable",
);
assert.deepEqual(
  prunableFromProbe(["old-1", "old-2"], { ok: true, availableIds: ["old-1", "old-2"] }),
  [],
  "a video YouTube still serves is never pruned",
);
assert.deepEqual(
  prunableFromProbe(["old-1"], { ok: false, availableIds: null, reason: "HTTP 503" }),
  [],
  "a failed probe deletes nothing: cannot-tell is not gone",
);
assert.deepEqual(
  prunableFromProbe(["old-1"], { ok: true, availableIds: [] }),
  ["old-1"],
  "an empty but successful answer about an explicit id list is an answer",
);

// A response we cannot read is not an answer.
assert.equal(readProbeIds({ items: [{ id: "a" }, { id: "b" }] })?.join(","), "a,b");
assert.equal(readProbeIds({ items: [] })?.length, 0, "an empty items array is a readable answer");
assert.equal(readProbeIds({ error: { code: 403, message: "quota" } }), null, "an error envelope is cannot-tell");
assert.equal(readProbeIds({ kind: "youtube#videoListResponse" }), null, "a body without items is cannot-tell");
assert.equal(readProbeIds(null), null);

// Batches stay inside the Data API's 50-id limit and cover every candidate once.
const many = Array.from({ length: 120 }, (_, index) => `v${index}`);
const batches = batchFeedPruneCandidates(many);
assert.equal(batches.length, 3, "120 candidates need three calls");
assert.ok(batches.every((batch) => batch.length <= FEED_PRUNE_BATCH_SIZE), "no batch exceeds the id limit");
assert.deepEqual(batches.flat(), many, "every candidate is asked about exactly once");

// The sync must use this, and must not delete on a listing alone.
const syncSource = readFileSync("src/features/videos/integrations/youtube.ts", "utf8");
assert.ok(
  syncSource.includes("pruneUnservedCachedVideos"),
  "the channel sync must prune rows YouTube no longer serves",
);
assert.ok(
  /prunableFromProbe\(/.test(syncSource),
  "the sync must decide pruning through prunableFromProbe, so a failed probe cannot delete rows",
);
assert.ok(
  !/from\('youtube_feed_cache'\)\s*\.delete\(\)\s*\.not\('video_id',\s*'in'/.test(syncSource),
  "the sync must never delete cache rows by absence from the listing",
);

console.log("youtube feed prune: ok");
