import assert from "node:assert/strict";
import { stripComments } from "../lib/source-code.mjs";
import { readFileSync } from "node:fs";
import {
  duplicateAtClaimMessage,
  findBlockingTwin,
  platformsOverlap,
  quotaLegParentId,
  refusePublishedFilmAtClaim,
  type ClaimableRow,
  type LiveTwin,
} from "../../src/features/social/services/film-hash-publish-guard";

// The red proof for the claim-time duplicate guard.
//
// The failure it exists for: Layl 4 published three times - TL7lvKgVC1E on 27 December, nRqp77Nsnio
// on 28 December, 2vVsbDI1oG8 on 29 December - because four different paths put a queue row back into
// `queued` and none of them asked whether the film was already out. Every one of them decided per
// row, and content_id is the one field that differs between two rows for one film.
//
// So the test is in two halves: the decision, as values; and the publisher, pinned to call the guard
// BEFORE it claims.

const HASH = "3d3601bfc0f7cf3ffa1754c747a165ca0ad7e0b33595571b67637f0eb1a1f84f";

const queuedRow: ClaimableRow = {
  id: "row-second",
  status: "queued",
  content_id: "request-second",
  content_type: "quran_video",
  target_platforms: ["youtube"],
  metadata: {},
  updated_at: "2026-12-30T20:00:00Z",
};

const publishedTwin: LiveTwin = {
  id: "row-first",
  status: "published",
  content_id: "request-first",
  target_platforms: ["youtube"],
  published_at: "2026-12-27T10:32:50Z",
};

// RED, the whole point: a second row for a film already published on the same platform is blocked.
assert.equal(
  findBlockingTwin({ row: queuedRow, twins: [publishedTwin] })?.id,
  "row-first",
  "a published twin on an overlapping platform blocks the row",
);

// A twin that is still processing blocks it too - two rows in flight for one film is the same defect
// one minute earlier.
assert.ok(findBlockingTwin({ row: queuedRow, twins: [{ ...publishedTwin, status: "processing" }] }));

// GREEN, and deliberately so: a film published to YouTube and queued for Facebook Reels is the normal
// shape of a second leg. Refusing that would stop the pipeline rather than protect the channel.
assert.equal(
  findBlockingTwin({ row: { ...queuedRow, target_platforms: ["facebook_reels"] }, twins: [publishedTwin] }),
  null,
  "a different platform is a legitimate second leg",
);

// A row whose platforms were never recorded is treated as colliding with everything: it will publish
// wherever the publisher can, and an empty list must not read as "nothing to collide with".
assert.equal(platformsOverlap([], ["youtube"]), true);
assert.equal(platformsOverlap(null, null), true);
assert.equal(platformsOverlap(["youtube"], ["facebook_reels"]), false);

// A retired or failed twin is not live and does not block.
assert.equal(findBlockingTwin({ row: queuedRow, twins: [{ ...publishedTwin, status: "retired" }] }), null);
assert.equal(findBlockingTwin({ row: queuedRow, twins: [{ ...publishedTwin, status: "failed" }] }), null);

// The row itself is never its own twin.
assert.equal(findBlockingTwin({ row: queuedRow, twins: [{ ...publishedTwin, id: queuedRow.id }] }), null);

// THE QUOTA LEG. youtube-quota-budget.ts mints a new row for the YouTube leg with metadata.youtubeLegOf
// set. That leg is the same film whatever its hash says, so the parent's content_id joins the set.
assert.equal(quotaLegParentId({ youtubeLegOf: "row-parent" }), "row-parent");
assert.equal(quotaLegParentId({}), null);
assert.equal(quotaLegParentId(null), null);

// The message names the hash, the twin, when it published and where - the record the next reader needs.
const message = duplicateAtClaimMessage({ row: queuedRow, twin: publishedTwin, filmHash: HASH });
assert.ok(message.includes(HASH), "names the film hash");
assert.ok(message.includes("row-first"), "names the twin");
assert.ok(message.includes("2026-12-27"), "names when it published");
assert.ok(message.includes("youtube"), "names where");
assert.ok(!/retry|try again/i.test(message), "does not read as something to retry");

// AND THE DECISION THROUGH THE READER SEAM: same film found by HASH, not by content_id.
async function run(twins: LiveTwin[]) {
  const retired: Array<{ id: string; message: string }> = [];
  const result = await refusePublishedFilmAtClaim(queuedRow, {
    request: async () => ({ id: "request-second", film_hash: HASH }),
    requestsByHash: async () => [{ id: "request-first" }, { id: "request-second" }],
    queueRow: async () => null,
    liveQueueRows: async (contentIds) => {
      assert.ok(contentIds.includes("request-first"), "the sibling request is in the lookup set");
      return twins;
    },
    retire: async (row, msg) => {
      retired.push({ id: row.id, message: msg });
      return true;
    },
  });
  return { result, retired };
}

const blocked = await run([publishedTwin]);
assert.ok(blocked.result, "the guard refuses the second row");
assert.equal(blocked.retired.length, 1, "and retires it rather than leaving it queued");
assert.ok(blocked.retired[0].message.includes(HASH), "with the hash in the record");

const allowed = await run([]);
assert.equal(allowed.result, null, "a film with no live twin is published");
assert.equal(allowed.retired.length, 0, "and nothing is written");

// A request with no film hash still checks the twins it can name (the quota leg, the sibling requests),
// and never invents a match from a missing hash.
const noHash = await refusePublishedFilmAtClaim(
  { ...queuedRow, metadata: { youtubeLegOf: "row-parent" } },
  {
    request: async () => ({ id: "request-second", film_hash: null }),
    requestsByHash: async () => [],
    queueRow: async () => ({ id: "row-parent", content_id: "request-parent" }),
    liveQueueRows: async (contentIds) => {
      assert.ok(contentIds.includes("request-parent"), "the quota leg's parent is in the lookup set");
      return [{ ...publishedTwin, content_id: "request-parent" }];
    },
    retire: async () => true,
  },
);
assert.ok(noHash, "a quota leg with no hash still blocks against its parent's live row");

// THE WIRING, pinned: the publisher must call the guard before it claims, not after.
// Comments are stripped before the order is measured: a comment mentioning the guard call above the
// claim would satisfy an indexOf on the raw file, which is the failure the source-text ratchet exists
// for. The order being asserted is the order the code runs in.
const publisherSource = stripComments(readFileSync("src/features/social/services/social-publishing.ts", "utf8"));
const guardCall = publisherSource.indexOf("await refusePublishedFilmAtClaim(");
const claimWrite = publisherSource.indexOf('body: JSON.stringify({ status: "processing", metadata: claimMetadata');
assert.ok(guardCall > 0, "the publisher calls the guard");
assert.ok(claimWrite > 0, "and still claims rows");
assert.ok(guardCall < claimWrite, "the guard runs BEFORE the claim, so a refused row never becomes processing");

console.log("film hash publish guard: second copy refused at claim time, hash-keyed, quota leg handled");
