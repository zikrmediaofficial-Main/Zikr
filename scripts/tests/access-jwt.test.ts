import assert from "node:assert/strict";
import { createSign, generateKeyPairSync } from "node:crypto";
import { accessAppliesTo, isAdminPath, verifyAccessJwt } from "../../src/lib/auth/access-jwt";

/**
 * Cloudflare Access: the assertion is verified, not read, and the gate covers the API too.
 *
 * These assertions hold the three ways this can be decorative: a token for another application, a
 * token whose signature does not check out, and an admin API path that the gate never reached.
 */

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...(publicKey.export({ format: "jwk" }) as Record<string, unknown>), kid: "test-kid" };
const AUD = "aud-tag-for-the-panel";
const NOW = Date.parse("2026-12-20T03:00:00Z");

function b64url(value: string | Buffer): string {
  const buffer = typeof value === "string" ? Buffer.from(value, "utf8") : value;
  return buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function token(claims: Record<string, unknown>, kid = "test-kid"): string {
  const header = b64url(JSON.stringify({ alg: "RS256", kid, typ: "JWT" }));
  const payload = b64url(JSON.stringify(claims));
  const signature = createSign("RSA-SHA256").update(`${header}.${payload}`).sign(privateKey);
  return `${header}.${payload}.${b64url(signature)}`;
}

const fetchKeys = (async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200 })) as unknown as typeof fetch;
const base = { teamDomain: "zikr.cloudflareaccess.com", audience: AUD, now: () => NOW, fetchImpl: fetchKeys };

// 1. A valid token for this application verifies and names the reader.
{
  const claims = await verifyAccessJwt(
    token({ email: "Owner@Example.com", aud: [AUD], exp: Math.floor(NOW / 1000) + 300, iat: Math.floor(NOW / 1000) }),
    base,
  );
  assert.ok(claims);
  assert.equal(claims.email, "owner@example.com", "the email is normalised, so a role lookup cannot miss on case");
}

// 2. A token issued for ANOTHER Access application is refused. This is the one that would let any
//    Access-protected site on the account into the panel.
{
  const claims = await verifyAccessJwt(
    token({ email: "owner@example.com", aud: ["some-other-app"], exp: Math.floor(NOW / 1000) + 300 }),
    base,
  );
  assert.equal(claims, null);
}

// 3. A tampered payload is refused: the signature covers the claims, not the header alone.
{
  const valid = token({ email: "owner@example.com", aud: [AUD], exp: Math.floor(NOW / 1000) + 300 });
  const [header, , signature] = valid.split(".");
  const forged = b64url(JSON.stringify({ email: "attacker@example.com", aud: [AUD], exp: Math.floor(NOW / 1000) + 300 }));
  assert.equal(await verifyAccessJwt(`${header}.${forged}.${signature}`, base), null);
}

// 4. An expired token is refused, and the skew is sixty seconds rather than generous.
{
  const expired = (offset: number) => token({ email: "owner@example.com", aud: [AUD], exp: Math.floor(NOW / 1000) + offset });
  assert.equal(await verifyAccessJwt(expired(-120), base), null);
  assert.ok(await verifyAccessJwt(expired(-30), base), "thirty seconds of skew is tolerated");
}

// 5. No token, a malformed one, and one with no email are all refusals rather than errors.
{
  assert.equal(await verifyAccessJwt(null, base), null);
  assert.equal(await verifyAccessJwt("not-a-jwt", base), null);
  assert.equal(await verifyAccessJwt(token({ aud: [AUD], exp: Math.floor(NOW / 1000) + 300 }), base), null);
}

// 6. A key set that cannot be read is a refusal, not a pass.
{
  // A different team domain on purpose: the key set is cached per domain for the isolate's life, so
  // reusing the domain here would serve the keys the earlier cases already fetched and the failure
  // would never be exercised.
  const broken = {
    ...base,
    teamDomain: "broken.cloudflareaccess.com",
    fetchImpl: (async () => new Response("nope", { status: 503 })) as unknown as typeof fetch,
  };
  assert.equal(await verifyAccessJwt(token({ email: "owner@example.com", aud: [AUD], exp: Math.floor(NOW / 1000) + 300 }), broken), null);
}

// 7. THE GATE COVERS THE API, NOT JUST THE PAGES. This is the decorative-gate case: /admin/*
//    behind Access while /api/admin/* is reachable without it.
{
  assert.ok(isAdminPath("/admin"));
  assert.ok(isAdminPath("/admin/videos"));
  assert.ok(isAdminPath("/api/admin/videos/create"));
  assert.ok(accessAppliesTo("/api/admin/videos/create"), "an admin API route must need the assertion");
  assert.ok(accessAppliesTo("/admin"));
  assert.equal(accessAppliesTo("/"), false);
  assert.equal(accessAppliesTo("/videos"), false);
  assert.equal(accessAppliesTo("/api/health"), false);
}

// 8. The one deliberate exception: the deploy runner's probe, which carries its own secret.
{
  assert.equal(accessAppliesTo("/api/admin/data-health"), false);
  assert.ok(isAdminPath("/api/admin/data-health"), "it is an admin path; it is exempt from the assertion, not from being admin");
}

console.log("Access JWT passed: verified against the team keys and the application's audience, and the gate covers the API routes.");
