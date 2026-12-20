import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  catalogSlugForRequestId,
  shouldPreserveReleaseMaster,
  splitAlreadyPublishedRequests,
} from "../../src/features/videos/services/published-film-guards";

const RELEASE = "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-x.mp4";
const CLOUDINARY = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797755437/auto-x.mp4";

test("zikr-57c0230e is not claimed again once its film is published", () => {
  const id = "57c0230e-a01a-4674-9f60-3d5a22c36bf0";
  const { claimable, skipped } = splitAlreadyPublishedRequests(
    [{ id }, { id: "11111111-1111-1111-1111-111111111111" }],
    new Set([catalogSlugForRequestId(id)]),
  );
  assert.equal(catalogSlugForRequestId(id), "zikr-57c0230e-a01a-4674-9f60-3d5a22c36bf0");
  assert.deepEqual(skipped.map(r => r.id), [id], "a published film's request stays out of the retry pool");
  assert.deepEqual(claimable.map(r => r.id), ["11111111-1111-1111-1111-111111111111"]);
});

test("zikr-1de536df is not claimed again once its film is published", () => {
  const id = "1de536df-a06e-44cf-bc2b-68557609b8e7";
  const { claimable, skipped } = splitAlreadyPublishedRequests([{ id }], new Set(["zikr-1de536df-a06e-44cf-bc2b-68557609b8e7"]));
  assert.equal(claimable.length, 0);
  assert.deepEqual(skipped.map(r => r.id), [id]);
});

test("a request with no published row is still claimable", () => {
  const { claimable, skipped } = splitAlreadyPublishedRequests(
    [{ id: "78921677-ea98-4d64-9c8a-2304cdba9fb1" }],
    new Set(["zikr-57c0230e-a01a-4674-9f60-3d5a22c36bf0"]),
  );
  assert.equal(claimable.length, 1, "a film that never published must still be able to render");
  assert.equal(skipped.length, 0);
});

test("zikr-1878b2a5 keeps its release master when a re-render falls back to Cloudinary", () => {
  assert.equal(
    shouldPreserveReleaseMaster({ currentMediaUrl: RELEASE, incomingVideoUrl: CLOUDINARY }),
    true,
    "a live release master outranks a newer render on the metered host",
  );
});

test("a re-render that reached the release still refreshes the row", () => {
  assert.equal(shouldPreserveReleaseMaster({ currentMediaUrl: RELEASE, incomingVideoUrl: RELEASE }), false);
  assert.equal(shouldPreserveReleaseMaster({ currentMediaUrl: CLOUDINARY, incomingVideoUrl: CLOUDINARY }), false,
    "the guard is about the release, not about refusing refreshes");
  assert.equal(shouldPreserveReleaseMaster({ currentMediaUrl: null, incomingVideoUrl: CLOUDINARY }), false,
    "a row with no master has nothing to preserve");
});

test("the worker uses both guards and records the refusal on the row", () => {
  const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
  assert.match(worker, /splitAlreadyPublishedRequests\(rows, publishedSlugs\)/,
    "the retry pool drops requests whose film is published");
  assert.match(worker, /published=eq\.true&slug=in\./,
    "and it finds out from the catalog, not from a remembered list");
  assert.match(worker, /shouldPreserveReleaseMaster\(\{ currentMediaUrl: publishedMediaUrl, incomingVideoUrl: rendered\.videoUrl \}\)/,
    "the published refresh asks before it overwrites a release master");
  assert.match(worker, /mediaRefreshRefused:/,
    "a refused refresh is a fact on the row, not only a log line");
  assert.match(worker, /REFUSED to move a published film off the media release/);
});
