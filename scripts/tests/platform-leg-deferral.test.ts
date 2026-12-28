import assert from "node:assert/strict";

import {
  expandTargetPlatformsForClaim,
  readPlatformsMovedToLeg,
  recordPlatformsMovedToLeg,
} from "../../src/features/social/services/social-target-platform-defaults";

// What went wrong on 2026-12-28, as a test.
//
// The YouTube quota budget took youtube off a row and created a leg row to carry it, recording that on
// the original so the claim-time expansion could not put youtube back. The publish-result writer then
// recorded its own meaning of "deferred" on the same key - the platforms that failed this attempt - and
// a successful attempt wrote an empty list over the budget's record. The next claim saw a one-platform
// row with nothing deferred, added youtube back, and the film went to YouTube from the original as well
// as from the leg: nRqp77Nsnio at 06:32 on 28 December, after TL7lvKgVC1E on 27 December.

// 1. The budget says which platforms it moved off the row.
const afterBudget = recordPlatformsMovedToLeg({}, ["youtube"]);
assert.deepEqual(readPlatformsMovedToLeg(afterBudget), ["youtube"]);
assert.deepEqual(recordPlatformsMovedToLeg(afterBudget, ["youtube"]), afterBudget, "recording twice changes nothing");

// 2. The publish writer records this attempt's deferrals under the key it has always owned. That must
//    not touch the budget's record: they are two different facts about two different moments.
const afterAttempt = { ...afterBudget, deferredPlatforms: [] };
assert.deepEqual(readPlatformsMovedToLeg(afterAttempt), ["youtube"], "a later attempt cannot erase where a platform went");

// 3. So the next claim does not put youtube back on the row: the film is going out on the leg.
const expanded = expandTargetPlatformsForClaim("other_video", afterAttempt, ["facebook_reels"], {
  format: "vertical",
});
assert.deepEqual(expanded.platforms, ["facebook_reels"], "the platform the budget moved off must not come back");
assert.deepEqual(expanded.added, []);
assert.deepEqual(expanded.suppressed, ["youtube"], "and the suppression is named, not silent");

// 4. The record is not the only evidence. A platform the content has already published on is not
//    missing either, even when the row carries no deferral at all - the sibling leg is the fact.
const noRecord = expandTargetPlatformsForClaim("other_video", {}, ["facebook_reels"], {
  format: "vertical",
  alreadyPublished: new Set(["youtube"]),
});
assert.deepEqual(noRecord.platforms, ["facebook_reels"]);
assert.deepEqual(noRecord.added, []);
assert.deepEqual(noRecord.suppressed, ["youtube"]);

// 5. A platform the content has NOT published on is still added: this suppresses duplicates, it does
//    not quietly turn every video into a single-platform post.
const fresh = expandTargetPlatformsForClaim("other_video", {}, ["facebook_reels"], {
  format: "vertical",
  alreadyPublished: new Set(["facebook_reels"]),
});
assert.deepEqual(fresh.platforms, ["facebook_reels", "youtube"]);
assert.deepEqual(fresh.added, ["youtube"]);

// 6. The old key still suppresses on its own, so rows written before this split keep working.
const legacy = expandTargetPlatformsForClaim("other_video", { deferredPlatforms: ["youtube"] }, ["facebook_reels"], {
  format: "vertical",
});
assert.deepEqual(legacy.platforms, ["facebook_reels"]);
assert.deepEqual(legacy.suppressed, ["youtube"]);

console.log("platform-leg-deferral: ok (a platform moved to a leg cannot come back, and a published one is not re-added)");
