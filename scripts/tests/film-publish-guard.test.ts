import assert from "node:assert/strict";
import {
  filmPublishRefusal,
  isFullyPublished,
  pendingPlatforms,
  platformsPublishedWithoutId,
  publishedPlatforms,
} from "../../src/features/videos/services/film-publish-guard";

// One film, one publish, per platform.
//
// The case this file exists for is the second one: a platform that answered ok with no remote id
// used to count as not published, so the next pass uploaded the same film again. Layl episode 4
// went to YouTube on three consecutive days that way, from one queue row.

const withRemoteId = {
  id: "queue-1",
  target_platforms: ["youtube", "facebook_reels"],
  metadata: { platformResults: { youtube: { ok: true, remoteId: "yt-123" } } },
};
assert.deepEqual(publishedPlatforms(withRemoteId), ["youtube"], "a result with an id counts as published");
assert.deepEqual(pendingPlatforms(withRemoteId), ["facebook_reels"], "the platform with no result is still owed");
assert.equal(isFullyPublished(withRemoteId), false);

// The regression: ok, no id.
const withoutRemoteId = {
  id: "queue-2",
  target_platforms: ["youtube"],
  metadata: { platformResults: { youtube: { ok: true } } },
};
assert.deepEqual(publishedPlatforms(withoutRemoteId), ["youtube"], "ok without an id is still published");
assert.deepEqual(pendingPlatforms(withoutRemoteId), [], "a film recorded published is never offered again");
assert.equal(isFullyPublished(withoutRemoteId), true);
assert.deepEqual(platformsPublishedWithoutId(withoutRemoteId), ["youtube"], "the missing id is reported, not repaired by publishing");
assert.match(
  filmPublishRefusal(withoutRemoteId, "youtube") ?? "",
  /queue-2/,
  "the refusal names the row that blocks it, so a reader can open it",
);

// A failed publish is not a published film.
const failed = {
  id: "queue-3",
  target_platforms: ["youtube"],
  metadata: { platformResults: { youtube: { ok: false, error: "quota" } } },
};
assert.deepEqual(publishedPlatforms(failed), [], "a failed platform is not published");
assert.deepEqual(pendingPlatforms(failed), ["youtube"], "a failed platform stays owed");
assert.equal(filmPublishRefusal(failed, "youtube"), null, "nothing to refuse when nothing went out");

// The column alone still counts, because a row written before the metadata derivation has only that.
const columnOnly = { id: "queue-4", target_platforms: ["youtube"], completed_platforms: ["youtube"] };
assert.deepEqual(publishedPlatforms(columnOnly), ["youtube"]);
assert.equal(isFullyPublished(columnOnly), true);

// A platform outside the closed set is not a target and cannot publish a film.
const unknown = { id: "queue-5", target_platforms: ["youtube"], metadata: { platformResults: { myspace: { ok: true } } } };
assert.deepEqual(publishedPlatforms(unknown), [], "an unknown platform is not counted");
assert.deepEqual(pendingPlatforms(unknown), ["youtube"]);

// No targets is not "fully published": a row with nothing to do must not read as finished.
assert.equal(isFullyPublished({ id: "queue-6", target_platforms: [] }), false);
assert.deepEqual(pendingPlatforms({ id: "queue-6", target_platforms: null }), []);

// A row with no id still refuses, in words that say so rather than throwing.
assert.match(
  filmPublishRefusal({ target_platforms: ["youtube"], metadata: { platformResults: { youtube: { ok: true } } } }, "youtube") ?? "",
  /no id/,
);

console.log("film publish guard: a published platform is never offered twice, with or without a remote id.");
