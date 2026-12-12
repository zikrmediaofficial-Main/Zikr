import assert from "node:assert/strict";
import { planFacebookClaim } from "../../src/features/social/services/facebook-claim";

const published = (remoteId: string) => ({ ok: true, platform: "youtube", remoteId });

// A film that published to YouTube only is claimable, and gets the film surface.
const horizontal = planFacebookClaim({
  contentType: "content_video",
  metadata: { videoFormat: "horizontal", platformResults: { youtube: published("abc123") } },
  targetPlatforms: ["youtube"],
});
assert.deepEqual(horizontal, { ok: true, platform: "facebook", targets: ["youtube", "facebook"] });

// A vertical short goes to the reels surface, not the video surface.
const vertical = planFacebookClaim({
  contentType: "content_video",
  metadata: { videoFormat: "vertical", platformResults: { youtube: published("abc123") } },
  targetPlatforms: ["youtube"],
});
assert.deepEqual(vertical, { ok: true, platform: "facebook_reels", targets: ["youtube", "facebook_reels"] });

// A row that already carries the surface is not duplicated in the list.
const alreadyListed = planFacebookClaim({
  contentType: "content_video",
  metadata: { aspectRatio: "9:16", platformResults: { youtube: published("abc123") } },
  targetPlatforms: ["youtube", "facebook_reels"],
});
assert.deepEqual(alreadyListed, { ok: true, platform: "facebook_reels", targets: ["youtube", "facebook_reels"] });

// The guard that matters: a live Facebook result means refuse, whichever surface it used.
const duplicateReel = planFacebookClaim({
  contentType: "content_video",
  metadata: {
    videoFormat: "vertical",
    platformResults: {
      youtube: published("abc123"),
      facebook_reels: { ok: true, platform: "facebook_reels", remoteId: "122136509469285939" },
    },
  },
  targetPlatforms: ["youtube", "facebook_reels"],
});
assert.equal(duplicateReel.ok, false);
assert.equal(!duplicateReel.ok && duplicateReel.reason, "already_on_facebook");
assert.equal(!duplicateReel.ok && duplicateReel.detail, "122136509469285939");

const duplicateVideo = planFacebookClaim({
  contentType: "content_video",
  metadata: {
    videoFormat: "horizontal",
    platformResults: {
      youtube: published("abc123"),
      facebook: { ok: true, platform: "facebook", remoteId: "999" },
    },
  },
  targetPlatforms: ["youtube"],
});
assert.equal(duplicateVideo.ok, false);
assert.equal(!duplicateVideo.ok && duplicateVideo.reason, "already_on_facebook");

// A failed Facebook result is not a reason to refuse; it is a reason to retry.
const failedFacebook = planFacebookClaim({
  contentType: "content_video",
  metadata: {
    videoFormat: "horizontal",
    platformResults: {
      youtube: published("abc123"),
      facebook: { ok: false, platform: "facebook", error: "rate limited" },
    },
  },
  targetPlatforms: ["youtube"],
});
assert.equal(failedFacebook.ok, true);

// Nothing is claimed that has not published yet.
const unpublished = planFacebookClaim({
  contentType: "content_video",
  metadata: { videoFormat: "horizontal", platformResults: {} },
  targetPlatforms: ["youtube"],
});
assert.equal(unpublished.ok, false);
assert.equal(!unpublished.ok && unpublished.reason, "not_published_on_youtube");

// A youtube result without a remote id does not count as published.
const noRemoteId = planFacebookClaim({
  contentType: "content_video",
  metadata: { platformResults: { youtube: { ok: true, platform: "youtube", remoteId: "  " } } },
  targetPlatforms: ["youtube"],
});
assert.equal(noRemoteId.ok, false);
assert.equal(!noRemoteId.ok && noRemoteId.reason, "not_published_on_youtube");

// Written rows have no Facebook video surface to claim.
const written = planFacebookClaim({
  contentType: "written_post",
  metadata: { platformResults: { facebook: { ok: true, remoteId: "1" } } },
  targetPlatforms: ["facebook"],
});
assert.equal(written.ok, false);
assert.equal(!written.ok && written.reason, "not_a_video");

console.log("facebook-claim: ok");
