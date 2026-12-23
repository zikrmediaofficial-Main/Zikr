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
// Every platform now dispatches through the publish-path verse gate, so the TikTok
// adapter is invoked inside that gate's callback rather than awaited directly. The
// rule is unchanged - the dispatch must route tiktok to the adapter - so pin the
// call inside the gated dispatch.
const gatedDispatch = publishing.slice(publishing.indexOf("publishRowThroughVerseGate(item,"));
check(
  gatedDispatch.includes("publishTikTokItem(item)"),
  "the publish dispatch must route tiktok to the adapter",
);
check(
  publishing.includes("await resolveTikTokPublishCredential()"),
  "the publisher must resolve the account that holds video.publish before any provider call",
);
check(
  publishing.includes("still processing the draft after the wait window"),
  "a draft that is still processing must fail the attempt, not return an id",
);
check(
  publishing.includes("saveTikTokCredential(") && publishing.includes("refreshed.refreshToken !== account.refreshToken"),
  "a rotated refresh token must be written back",
);
check(
  publishing.includes("saveCreatorPublishCredential("),
  "a rotated creator token must go back to the creator store, not into the site row",
);
// That write happens inside the background worker, which is a plain Node process
// and not a server render. A `server-only` guard on either creator-store module
// throws on import there and takes the whole publishing job down with it, so the
// guard belongs on the card that renders the connection, not on the store the
// worker reads. Pinned here so it is not added back as a tidy-up.
for (const store of [
  "src/features/social/services/creator-publish-accounts.ts",
  "src/features/social/services/creator-tiktok-credentials.ts",
]) {
  check(
    !/^import\s+["']server-only["'];/m.test(readFileSync(store, "utf8")),
    `${store} must stay Node-safe: the background publishing worker imports it`,
  );
}
// The draft flow, not Direct Post: nothing is sent to a profile, and the row's
// terminal state is the inbox, not publication.
const adapter = readFileSync("src/features/social/services/tiktok-publish.ts", "utf8");
check(
  adapter.includes("/v2/post/publish/inbox/video/init/"),
  "the draft must be uploaded through the inbox endpoint",
);
check(
  adapter.includes('TIKTOK_DRAFT_SCOPE = "video.upload"') && adapter.includes('TIKTOK_DRAFT_SENT_STATUS = "SEND_TO_USER_INBOX"'),
  "the draft scope and its terminal status must be named, not inferred",
);
check(
  !publishing.includes("initVideoPost(") && !publishing.includes("pickPrivacy("),
  "the publisher must not use the direct-post path while the audit is closed",
);
check(
  publishing.includes("awaiting_creator") && publishing.includes("awaitingCreatorPlatforms"),
  "a delivered draft must reach the queue state machine, not a label",
);
check(
  publishing.includes("awaitingCreatorMessage("),
  "the row must carry the caption the person has to paste, since the draft cannot",
);

// 4. The queue's own constraint allows the fourth target.
const migration = readFileSync("supabase/migrations/20261212093000_social_queue_tiktok_target.sql", "utf8");
check(
  migration.includes("'tiktok'") && migration.includes("BETWEEN 1 AND 4"),
  "the queue constraint must allow four targets including tiktok",
);

assert.deepEqual(failures, [], `tiktok publish path:\n  ${failures.join("\n  ")}`);
console.log("tiktok-publish-path: legal target, gated by its own flag, adapter wired, honest status handling");
