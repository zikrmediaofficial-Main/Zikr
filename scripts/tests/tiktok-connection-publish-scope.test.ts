/**
 * A linked TikTok account is not a publishing TikTok account.
 *
 * The panel showed «متصل» for a grant that carries user.info.basic only, which is exactly the
 * shape of a card that tells the owner something works when it cannot. Linking and publishing
 * are two grants and the connection record has to report them separately, naming the scope that
 * is missing rather than counting the ones that are present: "١ صلاحية" reads as complete when
 * the missing one is the only one that could publish.
 *
 * These assert the rule, not the shape: a grant without video.publish never reports itself ready
 * to publish, whatever else it carries.
 */
import assert from "node:assert/strict";
import { evaluateTikTokRow } from "../../src/features/social/services/tiktok-connection";

const linkedOnly = evaluateTikTokRow({
  refresh_token: "stored-token",
  channel_id: "open-id-1",
  channel_name: "Zikr Media",
  granted_scopes: ["user.info.basic"],
  connected_at: "2026-12-12T12:23:13.215+00:00",
});

// The link itself is fine: identity is readable.
assert.equal(linkedOnly.state, "connected");
// The publish grant is not.
assert.equal(linkedOnly.publishReady, false, "a login-only grant must not report itself publishable");
assert.deepEqual(linkedOnly.missingPublishScopes, ["video.publish"]);
assert.ok(
  linkedOnly.publishMessage && linkedOnly.publishMessage.includes("video.publish"),
  "the message names the missing scope instead of a count",
);

const publishable = evaluateTikTokRow({
  refresh_token: "stored-token",
  channel_id: "open-id-1",
  channel_name: "Zikr Media",
  granted_scopes: ["user.info.basic", "video.publish"],
  connected_at: "2026-12-12T12:23:13.215+00:00",
});

assert.equal(publishable.publishReady, true);
assert.deepEqual(publishable.missingPublishScopes, []);
assert.equal(publishable.publishMessage, null, "nothing to warn about when publishing is granted");

const unlinked = evaluateTikTokRow(null);
assert.equal(unlinked.state, "not_configured");
assert.equal(unlinked.publishReady, false, "an unlinked account never claims a publish grant");

console.log("tiktok-connection-publish-scope: ok");
