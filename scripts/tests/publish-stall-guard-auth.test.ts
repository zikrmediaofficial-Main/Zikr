import assert from "node:assert/strict";
import { describeAuthFailures, findAuthClassFailures, reauthHint } from "../jobs/publish-stall-guard";

// The guard alerts on a rejected credential and deliberately stays quiet on anything that a
// retry can fix. These are the two halves of that rule, on rows shaped like the ones the
// publisher writes into social_publish_queue.metadata.

const youtubeRejected = {
  id: "row-yt",
  status: "failed",
  metadata: {
    platformResults: {
      youtube: { platform: "youtube", ok: false, error: "YouTube OAuth token refresh failed (HTTP 400): invalid_grant" },
      facebook: { platform: "facebook", ok: true, remoteId: "123_456" },
    },
  },
};

const rejected = findAuthClassFailures([youtubeRejected]);
assert.equal(rejected.length, 1, "a rejected YouTube token is an auth-class failure");
assert.equal(rejected[0].platform, "youtube");
assert.equal(rejected[0].rowId, "row-yt");
assert.match(rejected[0].error, /invalid_grant/);

// A row that published somewhere and failed on the credential still names the credential.
const facebookExpired = {
  id: "row-fb",
  status: "partial",
  metadata: { platformResults: { facebook: { ok: false, error: "Error validating access token: Session has expired" } } },
};
assert.equal(findAuthClassFailures([facebookExpired])[0]?.platform, "facebook");

// Transient failures do not alert. Each of these is a retry, not a reconnect.
for (const error of [
  "request timed out after 30000ms",
  "HTTP 502 from the provider",
  "rate limit reached, try again in 60s",
  "fetch failed",
  "YouTube upload failed: quota exceeded",
]) {
  const rows = [{ id: "row-transient", status: "failed", metadata: { platformResults: { youtube: { ok: false, error } } } }];
  assert.deepEqual(findAuthClassFailures(rows), [], error + " must not alert");
}

// A row with no platform results is not evidence of anything.
assert.deepEqual(findAuthClassFailures([{ id: "row-bare", status: "failed", metadata: null }]), []);
assert.deepEqual(findAuthClassFailures([]), []);

// Rows written before platformResults carried the message name the platform in
// authBlockedPlatforms instead, and the same platform is never counted twice.
const legacy = { id: "row-legacy", status: "failed", metadata: { authBlocked: true, authBlockedPlatforms: ["youtube"] } };
assert.equal(findAuthClassFailures([legacy]).length, 1);
const both = {
  id: "row-both",
  status: "failed",
  metadata: {
    authBlockedPlatforms: ["youtube"],
    platformResults: { youtube: { ok: false, error: "invalid_grant" } },
  },
};
assert.equal(findAuthClassFailures([both]).length, 1, "one row and one platform is one failure");

// The message says what happened, on which platform, and that a retry is not the answer.
const sentence = describeAuthFailures(rejected);
assert.ok(sentence);
assert.match(sentence!, /youtube/);
assert.match(sentence!, /invalid_grant/);
assert.match(sentence!, /retry does not fix this/);
assert.equal(describeAuthFailures([]), null);

// The same platform failing on ten rows is one clause, not ten.
const many = Array.from({ length: 10 }, (_, index) => ({ ...youtubeRejected, id: "row-" + index }));
const oneClause = describeAuthFailures(findAuthClassFailures(many));
assert.equal(oneClause!.match(/youtube/g)?.length, 1);

assert.equal(reauthHint("youtube"), "https://zikrmediaofficial.dpdns.org/api/admin/social/youtube/connect");

console.log("publish-stall-guard auth path: ok");
