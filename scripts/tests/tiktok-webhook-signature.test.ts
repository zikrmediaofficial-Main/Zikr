import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifyTikTokSignature } from "../../src/features/social/services/tiktok-webhook-signature";

const SECRET = "app-secret-for-tests";
const BODY = JSON.stringify({ event: "post.publish.complete", content: { publish_id: "v_pub_url~v2.1" } });
const NOW = 1_800_000_000;
const sign = (timestamp: number, body: string, secret = SECRET) =>
  createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");

// A correctly signed delivery is accepted.
assert.equal(
  verifyTikTokSignature({ header: `t=${NOW},s=${sign(NOW, BODY)}`, rawBody: BODY, secret: SECRET, nowSeconds: NOW }).ok,
  true,
);

// The exact body is what was signed: one byte different and it fails.
const tampered = BODY.replace("complete", "completE");
const tamperedResult = verifyTikTokSignature({ header: `t=${NOW},s=${sign(NOW, BODY)}`, rawBody: tampered, secret: SECRET, nowSeconds: NOW });
assert.equal(tamperedResult.ok, false);
assert.equal(tamperedResult.reason, "signature_mismatch");

// A signature made with another secret fails.
assert.equal(
  verifyTikTokSignature({ header: `t=${NOW},s=${sign(NOW, BODY, "other")}`, rawBody: BODY, secret: SECRET, nowSeconds: NOW }).ok,
  false,
);

// Replay outside the tolerance window fails even when the signature is valid.
const stale = verifyTikTokSignature({ header: `t=${NOW - 600},s=${sign(NOW - 600, BODY)}`, rawBody: BODY, secret: SECRET, nowSeconds: NOW });
assert.equal(stale.ok, false);
assert.equal(stale.reason, "signature_timestamp_outside_tolerance");

// No secret configured cannot verify, and says so rather than passing.
const noSecret = verifyTikTokSignature({ header: `t=${NOW},s=${sign(NOW, BODY)}`, rawBody: BODY, secret: null, nowSeconds: NOW });
assert.equal(noSecret.ok, false);
assert.equal(noSecret.reason, "no_app_secret_configured");

// Malformed headers are refused, not crashed on.
for (const header of [null, "", "garbage", "t=abc,s=def", `s=${sign(NOW, BODY)}`]) {
  assert.equal(verifyTikTokSignature({ header, rawBody: BODY, secret: SECRET, nowSeconds: NOW }).ok, false);
}

console.log("tiktok-webhook-signature: ok");
