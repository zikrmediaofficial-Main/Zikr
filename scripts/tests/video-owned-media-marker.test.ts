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
import { stripComments } from "../lib/source-code.mjs";
import test from "node:test";

import {
  assertPublishedMediaIsReleaseBacked,
  isApprovedZikrOwnedCloudinaryMedia,
  isApprovedZikrOwnedMedia,
  isZikrOwnedMedia,
} from "../../src/features/videos/services/video-media-contract";

const CLOUDINARY = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797511403/zikr/hud-v2.mp4";
const RELEASE = "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-hud-v2-4b590d8a.mp4";
const job = stripComments(readFileSync("scripts/jobs/content-publishing.ts", "utf8"));
// The eligibility predicates moved into videoEligibilityFailures with the refusal vocabulary. Each
// condition below is asserted where it now refuses, and the publisher is asserted to hand the values
// over, so neither half can pass while the other is missing.
const gate = stripComments(readFileSync("src/features/videos/services/content-publish-refusal.ts", "utf8"));
const approval = stripComments(readFileSync("src/features/videos/services/video-publish-approval.ts", "utf8"));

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

test("a release-hosted master is our own media, on our pinned release path and nowhere else", () => {
  const owned = { generator: "zikr_clay_lane", zikrOwnedMedia: true };
  assert.equal(isApprovedZikrOwnedMedia({ ...owned, generatedVideoUrl: CLOUDINARY }), true, "Cloudinary is still accepted");
  assert.equal(isApprovedZikrOwnedMedia({ ...owned, generatedVideoUrl: RELEASE }), true, "a factory film is born on the release now");
  assert.equal(
    isApprovedZikrOwnedMedia({ ...owned, generatedVideoUrl: "https://github.com/someone-else/repo/releases/download/v1/x.mp4" }),
    false,
    "another repository's release is not our media",
  );
  assert.equal(
    isApprovedZikrOwnedMedia({ ...owned, generatedVideoUrl: "https://github.com/zikrmediaofficial-Main/Zikr/blob/main/x.mp4" }),
    false,
    "a repository file outside the media release is not our master",
  );
  assert.equal(
    isApprovedZikrOwnedMedia({ generator: "zikr_clay_lane", generatedVideoUrl: RELEASE }),
    false,
    "a release URL does not declare ownership: the flag still has to be there",
  );
  assert.equal(isApprovedZikrOwnedMedia({ ...owned, generatedVideoUrl: RELEASE, mediaState: "purged" }), false);
  assert.equal(isApprovedZikrOwnedMedia({ ...owned, generatedVideoUrl: RELEASE, mediaState: "unlinked" }), false);
});

test("a release master may not be published beside a Cloudinary poster", () => {
  assert.throws(
    () => assertPublishedMediaIsReleaseBacked({
      videoUrl: RELEASE,
      thumbnailUrl: "https://res.cloudinary.com/dcuveyab9/video/upload/so_0/v1/auto-hud-v2.jpg",
    }),
    /Cloudinary poster/,
    "the poster is what stays behind when only the master moves",
  );
  assert.doesNotThrow(() => assertPublishedMediaIsReleaseBacked({
    videoUrl: RELEASE,
    thumbnailUrl: "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-hud-v2-4b590d8a-poster.jpg",
  }));
  assert.doesNotThrow(
    () => assertPublishedMediaIsReleaseBacked({
      videoUrl: CLOUDINARY,
      thumbnailUrl: "https://res.cloudinary.com/dcuveyab9/video/upload/so_0/v1/auto-hud-v2.jpg",
    }),
    "the old path is not a fault: a Cloudinary master with a Cloudinary poster is what it always was",
  );
});

test("the publication gate asks the host question once, and refuses the mixed row", () => {
  assert.match(job, /const approvedOwnedMedia = isApprovedZikrOwnedMedia\(metadata\)/, "the gate asks the predicate that knows both hosts");
  assert.match(job, /assertPublishedMediaIsReleaseBacked\(\{/, "the gate refuses a release master with a Cloudinary poster");
  assert.equal(
    job.includes("isApprovedZikrOwnedCloudinaryMedia"),
    false,
    "the Cloudinary-only predicate must not be the gate: it would refuse every film the factory now makes",
  );
});

test("the flag does not touch any other publication condition", () => {
  assert.match(gate, /input\.row\.published !== false/, "a published or missing row is still refused");
  assert.match(gate, /input\.audience === "general" \|\| input\.audience === "kids"/, "the audience check still applies");
  assert.match(gate, /!input\.approval\.approved/, "the approval record still decides the five reviews");
  assert.match(job, /metadata\.kidsVideoQaStatus === "passed" && automatedQa\.status === "passed"/, "Kids QA still applies");
  assert.match(gate, /!input\.hasPlayableMedia/, "a film with no playable media is still refused");
  assert.match(job, /hasPlayableMedia,/, "the publisher must hand the playable-media answer to the gate");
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
