/**
 * TikTok is a publish target only when someone turns it on.
 *
 * The adapter has existed for a while and nothing called it, so a tiktok target
 * could be written to the queue and never published. This pins the three pieces
 * that make it real and the flag that keeps it inert until the app is approved:
 * the platform is a legal target, it is only enabled by its own env flag, and a
 * credential without video.publish is refused before any provider call.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getEnabledSocialPlatforms } from "@/features/social/services/platform-availability";
import { validateStoredSocialTargetPlatforms } from "@/features/social/services/social-queue-selection";

const failures: string[] = [];
const check = (condition: boolean, message: string) => {
  if (!condition) failures.push(message);
};

// 1. tiktok is a legal target and can sit beside the others.
const fourTargets = validateStoredSocialTargetPlatforms(["youtube", "facebook", "facebook_reels", "tiktok"]);
check(fourTargets.ok, "a four-platform target list must be accepted");
const unknown = validateStoredSocialTargetPlatforms(["youtube", "instagram"]);
check(!unknown.ok, "an unknown platform must still be refused");

// 2. Off unless the flag says otherwise.
check(
  !getEnabledSocialPlatforms({ SOCIAL_PUBLISH_YOUTUBE_ENABLED: "true", SOCIAL_PUBLISH_FACEBOOK_ENABLED: "true" }).includes("tiktok"),
  "tiktok must not be enabled without its own flag",
);
check(
  getEnabledSocialPlatforms({ SOCIAL_PUBLISH_TIKTOK_ENABLED: "true" }).includes("tiktok"),
  "tiktok must be enabled when its flag is true",
);
check(
  !getEnabledSocialPlatforms({ SOCIAL_PUBLISH_TIKTOK_ENABLED: "TRUE" }).includes("tiktok"),
  "the flag must be the literal string true, like the other platforms",
);

// 3. The publisher calls the adapter, refuses a login-only grant, and never
//    reports a still-processing post as published.
const publishing = readFileSync("src/features/social/services/social-publishing.ts", "utf8");
check(
  publishing.includes("await publishTikTokItem(item)"),
  "the publish dispatch must route tiktok to the adapter",
);
check(
  publishing.includes("hasTikTokPublishScopes(credential.grantedScopes)"),
  "a credential without video.publish must be refused before any provider call",
);
check(
  publishing.includes("PUBLISH_COMPLETE") && publishing.includes("still processing the post after the wait window"),
  "a post that is still processing must fail the attempt, not return an id",
);
check(
  publishing.includes("saveTikTokCredential(") && publishing.includes("refreshed.refreshToken !== credential.refreshToken"),
  "a rotated refresh token must be written back",
);

// 4. The queue's own constraint allows the fourth target.
const migration = readFileSync("supabase/migrations/20261212093000_social_queue_tiktok_target.sql", "utf8");
check(
  migration.includes("'tiktok'") && migration.includes("BETWEEN 1 AND 4"),
  "the queue constraint must allow four targets including tiktok",
);

assert.deepEqual(failures, [], `tiktok publish path:\n  ${failures.join("\n  ")}`);
console.log("tiktok-publish-path: legal target, gated by its own flag, adapter wired, honest status handling");
