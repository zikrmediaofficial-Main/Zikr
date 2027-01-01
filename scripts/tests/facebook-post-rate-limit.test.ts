import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  extractFacebookPostNextAllowedAt,
  facebookPostThrottledError,
  FACEBOOK_POST_THROTTLE_COOLDOWN_MS,
  isFacebookPostThrottledError,
  isFacebookThrottleResponse,
} from "../../src/features/social/services/facebook-post-rate-limit";

// The codes Meta answers a page that posts too fast. All of them mean "slow down", none of them
// mean "this picture is wrong".
for (const code of [4, 17, 32, 613]) {
  const verdict = isFacebookThrottleResponse(400, { error: { code, message: "whatever Meta says" } });
  assert.equal(verdict.throttled, true, "code " + code + " is a throttle");
  assert.match(verdict.reason, new RegExp("code " + code));
}
assert.equal(isFacebookThrottleResponse(429, "").throttled, true, "HTTP 429 is a throttle");
assert.equal(isFacebookThrottleResponse(400, { error: { code: 100, message: "Invalid parameter" } }).throttled, false, "a bad parameter is not a throttle");
assert.equal(isFacebookThrottleResponse(500, "internal").throttled, false);
assert.equal(
  isFacebookThrottleResponse(400, { error: { message: "Application request limit reached" } }).throttled,
  true,
  "the phrase is enough when the code is missing",
);
assert.equal(
  isFacebookThrottleResponse(400, { error: { message: "Page request limit reached" } }).throttled,
  true,
);
// The reason is Meta's own words, kept for the row, not replaced by a guess.
assert.match(isFacebookThrottleResponse(400, { error: { code: 4, message: "Application request limit reached" } }).reason, /Application request limit reached/);

const until = new Date(Date.now() + FACEBOOK_POST_THROTTLE_COOLDOWN_MS).toISOString();
const error = facebookPostThrottledError("HTTP 400 code 4", until);
assert.equal(isFacebookPostThrottledError(error), true);
assert.equal(extractFacebookPostNextAllowedAt(error), until);
assert.match(error.message, /not published/);
assert.equal(isFacebookPostThrottledError(new Error("HTTP 500")), false);
assert.equal(extractFacebookPostNextAllowedAt("nothing here"), null);

// Where it is wired: the photo and the story calls both detect it, and a throttled failure is
// deferred rather than spent as a failure - the row keeps its place and stays queued.
const publishing = readFileSync("src/features/social/services/social-publishing.ts", "utf8");
assert.equal((publishing.match(/isFacebookThrottleResponse\(/g) ?? []).length >= 3, true, "the photo post and both story calls check for a throttle");
assert.match(publishing, /failure\.platform === "facebook" && isFacebookPostThrottledError\(failure\.error\)/, "a throttled photo is a deferred failure");
assert.match(publishing, /facebookPostNextAllowedAt \?\?/, "and the row waits for the cooldown before it is retried");

// And the worker spaces the calls, so the batch is seconds apart rather than simultaneous.
const worker = readFileSync("scripts/jobs/social-publishing.ts", "utf8");
assert.match(worker, /FACEBOOK_PUBLISH_SPACING_SECONDS/);
assert.match(worker, /await pauseBetweenFacebookPosts\(item\)/, "the pause is in the publish loop");

console.log("facebook-post-rate-limit: all assertions passed");
