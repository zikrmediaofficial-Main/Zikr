import assert from "node:assert/strict";
import {
  FACEBOOK_REELS_INSIGHT_METRICS,
  facebookReelId,
  parseFacebookReelsInsights,
  facebookReelIdIsPostId,
  resolveFacebookReelVideoIdFromReelsPayload,
  shouldRefreshFacebookReelsInsights,
} from "../../src/features/social/services/facebook-reels-insights";

const now = Date.parse("2026-11-06T00:00:00.000Z");
assert.equal(resolveFacebookReelVideoIdFromReelsPayload({
  data: [{ id: "987654321098765", post_id: "123456789012345" }],
}, "123456789012345"), "987654321098765");
assert.equal(resolveFacebookReelVideoIdFromReelsPayload({
  data: [{ id: "987654321098765", post_id: "111111111111111_123456789012345" }],
}, "123456789012345"), "987654321098765");
assert.equal(resolveFacebookReelVideoIdFromReelsPayload({
  data: [{ id: "987654321098765", post_id: "999999999999999" }],
}, "123456789012345"), null);
assert.equal(resolveFacebookReelVideoIdFromReelsPayload({ data: [] }, "123456789012345"), null);
assert.equal(resolveFacebookReelVideoIdFromReelsPayload(null, "123456789012345"), null);
const reelMetadata = (videoId: unknown, remoteId: unknown) => ({
  platformResults: { facebook_reels: { ok: true, videoId, remoteId } },
});
assert.equal(facebookReelId(reelMetadata("123456789012345", "111111111111111_222222222222222")), "123456789012345");
assert.equal(facebookReelId(reelMetadata(null, "111111111111111_222222222222222")), "111111111111111_222222222222222");
assert.equal(
  facebookReelId(reelMetadata("not-a-video-id", "111111111111111_222222222222222")),
  "111111111111111_222222222222222",
  "invalid optional video IDs must not suppress the legacy Page-post resolver",
);
assert.equal(facebookReelId(reelMetadata("invalid", "short")), null);
assert.equal(facebookReelIdIsPostId(reelMetadata(undefined, "111111111111111_222222222222222")), true);
assert.equal(facebookReelIdIsPostId(reelMetadata("123456789012345", "111111111111111_222222222222222")), false);

assert.equal(shouldRefreshFacebookReelsInsights(null, now), true);
assert.equal(shouldRefreshFacebookReelsInsights({
  platformInsights: {
    facebookReels: { capturedAt: "2026-11-05T23:00:00.000Z" },
  },
}, now), false);
assert.equal(shouldRefreshFacebookReelsInsights({
  platformInsights: {
    facebookReels: { capturedAt: "2026-11-05T17:59:59.000Z" },
  },
}, now), true);

const parsed = parseFacebookReelsInsights([
  { name: "fb_reels_total_plays", period: "lifetime", values: [{ value: 1250 }] },
  { name: "blue_reels_play_count", period: "lifetime", values: [{ value: 1100 }] },
  { name: "fb_reels_replay_count", period: "lifetime", values: [{ value: 150 }] },
  { name: "post_video_avg_time_watched", period: "lifetime", values: [{ value: 4200 }] },
  { name: "post_video_view_time", period: "lifetime", values: [{ value: 84000 }] },
  { name: "post_video_followers", period: "lifetime", values: [{ value: 18 }] },
  { name: "post_video_social_actions", period: "lifetime", values: [{ value: { reactions: 12, comments: 3, shares: 2 } }] },
  { name: "post_video_likes_by_reaction_type", period: "lifetime", values: [{ value: { like: 9, love: 3 } }] },
  { name: "post_impressions_unique", period: "lifetime", values: [{ value: 900 }] },
  { name: "unknown_metric", period: "lifetime", values: [{ value: 500 }] },
  { name: "fb_reels_replay_count", period: "lifetime", values: [{ value: -1 }] },
]);

assert.equal(parsed.fb_reels_total_plays, 1250);
assert.equal(parsed.blue_reels_play_count, 1100);
assert.equal(parsed.fb_reels_replay_count, 150);
assert.equal(parsed.post_video_avg_time_watched, 4200);
assert.equal(parsed.post_video_view_time, 84000);
assert.equal(parsed.post_video_followers, 18);
assert.deepEqual(parsed.post_video_social_actions, { reactions: 12, comments: 3, shares: 2 });
assert.equal("post_video_likes_by_reaction_type" in parsed, false, "unsupported metric must not be requested or stored");
assert.equal("post_impressions_unique" in parsed, false, "deprecated unique-impressions metric must not be requested or stored");
assert.equal("unknown_metric" in parsed, false);
assert.ok(FACEBOOK_REELS_INSIGHT_METRICS.includes("fb_reels_total_plays"));
assert.ok(FACEBOOK_REELS_INSIGHT_METRICS.includes("post_video_avg_time_watched"));
assert.ok(FACEBOOK_REELS_INSIGHT_METRICS.includes("post_video_social_actions"));
assert.ok(!FACEBOOK_REELS_INSIGHT_METRICS.includes("post_video_likes_by_reaction_type" as never));
assert.ok(!FACEBOOK_REELS_INSIGHT_METRICS.includes("post_impressions_unique" as never));

console.log("Facebook Reels insights permission and metric tests passed.");

import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { resolve } from "node:path";

const facebookConnect = stripComments(readFileSync(
  resolve("src/app/api/admin/social/facebook/connect/route.ts"),
  "utf8",
));
const facebookCallback = stripComments(readFileSync(
  resolve("src/app/api/admin/social/facebook/callback/route.ts"),
  "utf8",
));
const facebookOAuthPolicy = stripComments(readFileSync(
  resolve("src/features/social/services/facebook-oauth-policy.ts"),
  "utf8",
));
assert.match(facebookConnect, /requireAdminApi\("social.manage"\)/);
// The dialog URL moved into the shared builder when the business-type login configuration landed, so
// the contract follows it there: the builder names the dialog and asks for the requested permissions on
// the classic path, and the route goes through the builder rather than building its own URL.
assert.ok(facebookConnect.includes("buildFacebookLoginDialogUrl("));
assert.ok(facebookOAuthPolicy.includes("dialog/oauth"));
assert.ok(facebookOAuthPolicy.includes("FACEBOOK_REQUESTED_PERMISSIONS"));
assert.match(facebookOAuthPolicy, /pages_manage_posts/);
assert.match(facebookOAuthPolicy, /read_insights/);
assert.doesNotMatch(facebookConnect, /pages_manage_engagement/);
assert.doesNotMatch(facebookConnect, /FACEBOOK_INTEGRATION_RETIRED/);
assert.match(facebookCallback, /requireAdminApi\("social.manage"\)/);
assert.match(facebookCallback, /timingSafeEqual/);
assert.match(facebookCallback, /saveFacebookPageCredential/);
assert.match(facebookCallback, /hasFacebookPublishingPermissions\(grantedPermissions\)/);
assert.match(facebookCallback, /hasFacebookInsightsPermission\(grantedPermissions\)/);
assert.match(facebookCallback, /insights:\s*"missing"/);
assert.doesNotMatch(facebookCallback, /pages_manage_engagement/);
assert.match(facebookCallback, /page_selection_required/);
assert.doesNotMatch(facebookCallback, /FACEBOOK_INTEGRATION_RETIRED/);

const videoAutomation = stripComments(readFileSync(
  resolve("src/features/videos/services/video-automation.ts"),
  "utf8",
));
assert.ok(videoAutomation.includes("remoteId: finishData.post_id ?? startData.video_id"));
assert.ok(videoAutomation.includes("videoId: startData.video_id"));

const socialPublisher = stripComments(readFileSync(
  resolve("src/features/social/services/social-publishing.ts"),
  "utf8",
));
assert.ok(socialPublisher.includes("publishFacebookReelWithIds"));
assert.ok(socialPublisher.includes("...(videoId ? { videoId } : {})"));

const insightsService = stripComments(readFileSync(
  resolve("src/features/social/services/facebook-reels-insights.ts"),
  "utf8",
));
assert.ok(insightsService.includes("typeof reel.videoId === \"string\""));
assert.ok(insightsService.includes("resolveFacebookReelVideoId"));
assert.ok(insightsService.includes('"/video_reels"'));
assert.ok(insightsService.includes('fields", "id,post_id,created_time"'));
assert.ok(insightsService.includes('.replaceAll(pageAccessToken, "[redacted]")'));
assert.ok(insightsService.includes('[id]'));
assert.ok(insightsService.includes('[url]'));
assert.ok(insightsService.includes("Meta could not list Page Reels to resolve Reel video IDs"));
assert.ok(insightsService.includes("The Page Reels edge did not answer, so "), "a dead Reels edge must fail the run by name, not one quiet row at a time");
assert.ok(insightsService.includes("ZikrPageReelsEdgeUnavailable"));
assert.ok(insightsService.includes("The Page Reels edge returned no reels for page "), "an empty Reels edge on a page that should have reels must not pass as a clean run");
assert.ok(insightsService.includes("ZikrPageReelsEdgeEmpty"));
assert.ok(insightsService.includes("requireSocialQueueRows<QueueRow>"), "a malformed Reel queue query must fail closed");
assert.ok(insightsService.includes("requireSocialQueueRows<ExistingFacebookInsightRow>"), "a failed freshness query must not be treated as an empty cache and trigger redundant Meta reads");
assert.doesNotMatch(insightsService, /\.catch\(\(\) => \[\]\)/, "Facebook insights database read failures must remain visible to the worker");
assert.ok(!insightsService.includes("object_id"));

console.log("Facebook Reels metric parsing and secure Page OAuth flow tests passed.");
