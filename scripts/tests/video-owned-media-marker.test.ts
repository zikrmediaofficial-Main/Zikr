/**
 * ZIKR-owned media and "the video factory generated this" are two different facts.
 * The publication gate used the factory generator marker to mean both, so a film
 * produced by another ZIKR lane either had to claim factory provenance or be
 * refused. These tests pin the ownership flag as a provenance change and nothing
 * else: the URL, the media state, the audience, the published state and the
 * approval record still decide publication exactly as they did.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  isApprovedZikrOwnedCloudinaryMedia,
  isZikrOwnedMedia,
} from "../../src/features/videos/services/video-media-contract";

const CLOUDINARY = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797511403/zikr/hud-v2.mp4";
const job = readFileSync("scripts/jobs/content-publishing.ts", "utf8");
const approval = readFileSync("src/features/videos/services/video-publish-approval.ts", "utf8");

test("the legacy factory marker still means ZIKR-owned media", () => {
  assert.equal(isZikrOwnedMedia({ generator: "zikr_internal_video_factory" }), true);
});

test("a row can declare ZIKR ownership without claiming the factory generated it", () => {
  assert.equal(isZikrOwnedMedia({ generator: "zikr_clay_lane", zikrOwnedMedia: true }), true);
  assert.equal(isZikrOwnedMedia({ generator: "zikr_clay_lane" }), false);
  assert.equal(isZikrOwnedMedia({ zikrOwnedMedia: "true" }), false, "only the boolean true is a declaration");
  assert.equal(isZikrOwnedMedia({}), false);
});

test("a declared owner still has to be serving our own Cloudinary master", () => {
  const owned = { generator: "zikr_clay_lane", zikrOwnedMedia: true };
  assert.equal(isApprovedZikrOwnedCloudinaryMedia({ ...owned, generatedVideoUrl: CLOUDINARY }), true);
  assert.equal(
    isApprovedZikrOwnedCloudinaryMedia({ ...owned, generatedVideoUrl: "https://example.com/hud-v2.mp4" }),
    false,
    "the flag must not smuggle in media we do not host",
  );
  assert.equal(
    isApprovedZikrOwnedCloudinaryMedia({ ...owned, generatedVideoUrl: "https://example.com/video/upload/hud-v2.mp4" }),
    false,
    "the host check is the host check: a path shaped like ours on someone else's domain is not our master",
  );
  assert.equal(
    isApprovedZikrOwnedCloudinaryMedia({ ...owned, generatedVideoUrl: "http://res.cloudinary.com/dcuveyab9/video/upload/hud-v2.mp4" }),
    false,
    "plain http is not a Cloudinary master we serve",
  );
  assert.equal(
    isApprovedZikrOwnedCloudinaryMedia({ ...owned, generatedVideoUrl: "https://res.cloudinary.com/dcuveyab9/image/upload/hud-v2.jpg" }),
    false,
    "an image is not a video master",
  );
  assert.equal(isApprovedZikrOwnedCloudinaryMedia({ ...owned, generatedVideoUrl: "not a url" }), false);
  assert.equal(isApprovedZikrOwnedCloudinaryMedia({ ...owned }), false);
});

test("a retired master stays retired whatever the provenance", () => {
  const owned = { generator: "zikr_clay_lane", zikrOwnedMedia: true, generatedVideoUrl: CLOUDINARY };
  assert.equal(isApprovedZikrOwnedCloudinaryMedia({ ...owned, mediaState: "purged" }), false);
  assert.equal(isApprovedZikrOwnedCloudinaryMedia({ ...owned, mediaState: "unlinked" }), false);
  assert.equal(isApprovedZikrOwnedCloudinaryMedia({ ...owned, mediaState: "linked" }), true);
});

test("the flag does not touch any other publication condition", () => {
  assert.match(job, /row\.published !== false/, "a published or missing row is still refused");
  assert.match(job, /audience === "general" \|\| audience === "kids"/, "the audience check still applies");
  assert.match(job, /!approval\.approved/, "the approval record still decides the five reviews");
  assert.match(job, /metadata\.kidsVideoQaStatus === "passed" && automatedQa\.status === "passed"/, "Kids QA still applies");
  assert.match(job, /!hasPlayableMedia/, "a film with no playable media is still refused");
});

test("the flag settles provenance only, never the reviews", () => {
  assert.equal(
    approval.includes("zikrOwnedMedia"),
    false,
    "the ownership flag must not reach the approval record: the five reviews are settled by the override or a recorded approval",
  );
  assert.match(approval, /ownerOverride\?\.approved === true/, "the owner override is still the route that settles the reviews");
  assert.equal(
    (approval.match(/metadata\.generator !== "zikr_internal_video_factory"/g) ?? []).length,
    2,
    "the Kids automated QA snapshot still keys on the factory marker, where that marker is the true statement",
  );
});
