/**
 * An archived Meta app is not a missing Page permission.
 *
 * On 2026-12-16 the Zikr app was archived. Every Graph call then answered code 200 with subcode
 * 5258004 ("API access deactivated"), the health check classified it as permission_error, and from
 * 08:09Z every video enqueue refused with "missing required Page permissions. Reconnect the Page" -
 * a screen that cannot fix an archived app, while the Page token was valid and carried all four
 * publishing permissions. The last successful publish to facebook_reels was 00:31Z that morning.
 *
 * So the classification is asserted here: the archived case is its own answer with its own message,
 * and the genuine permission case still classifies as it did.
 */
import assert from "node:assert/strict";
import { classifyGraphFailure } from "../../src/features/social/services/facebook-credentials";

const archived = classifyGraphFailure(
  "200",
  "API access deactivated. To reactivate, go to the My Apps page to unarchive it.",
  "5258004",
);
assert.equal(archived.status, "error", "an archived app is a health state we could not verify, not a permission refusal");
assert.match(archived.safeMessage, /Unarchive/, "the message must name the action that fixes it");
assert.match(archived.safeMessage, /developers\.facebook\.com/, "the message must name the screen");
assert.doesNotMatch(
  archived.safeMessage,
  /أعد الربط/,
  "the message must not send the operator to reconnect a Page that is not the problem",
);

// The subcode alone is enough, even when the message is not the English one.
assert.equal(
  classifyGraphFailure("200", "تم رفض الوصول", "5258004").status,
  "error",
  "subcode 5258004 must classify on its own",
);

// A real permission refusal is unchanged.
const permission = classifyGraphFailure("200", "(#200) Requires extended permission: pages_manage_posts");
assert.equal(permission.status, "permission_error");
assert.match(permission.safeMessage, /pages_manage_posts/);

// An expired session is unchanged.
assert.equal(classifyGraphFailure("190", "Session has expired").status, "reauthorization_required");
assert.equal(classifyGraphFailure("1", "unknown error").status, "error");

console.log("facebook-app-archive-classification: ok");
