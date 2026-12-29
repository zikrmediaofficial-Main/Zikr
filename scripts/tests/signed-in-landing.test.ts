import assert from "node:assert/strict";
import { signedInLandingPath } from "../../src/lib/auth/signed-in-landing";

/**
 * A signed-in visitor on /auth/login goes where they asked to go.
 *
 * The proxy sends an anonymous request for a protected page to
 * /auth/login?next=<page>. When the session is valid again by the time that
 * request is served, the auth-only branch used to answer /profile and drop the
 * next. Measured on 2026-12-29: /admin 3 of 4 navigations, /admin/video/studio
 * 3 of 6, /admin/seerah 2 of 3 landed on /profile.
 */

// 1. The page the visitor asked for survives.
assert.equal(signedInLandingPath("/admin/video/library"), "/admin/video/library");
assert.equal(signedInLandingPath("/admin/video?filter=failed"), "/admin/video?filter=failed");
assert.equal(signedInLandingPath("/admin/seerah#battles"), "/admin/seerah#battles");
assert.equal(signedInLandingPath("/en/favorites"), "/en/favorites");

// 2. No next, or a next we would not send anyone to, is still the profile.
assert.equal(signedInLandingPath(null), "/profile");
assert.equal(signedInLandingPath(""), "/profile");
assert.equal(signedInLandingPath(undefined), "/profile");
for (const hostile of ["//attacker.example", "https://attacker.example", "javascript:alert(1)", "/\\\\attacker.example", " /admin"]) {
  assert.equal(signedInLandingPath(hostile), "/profile", `hostile next must fall back: ${JSON.stringify(hostile)}`);
}

// 3. A next that is itself an auth page would loop, so it falls back.
assert.equal(signedInLandingPath("/auth/login"), "/profile");
assert.equal(signedInLandingPath("/auth/login?next=/admin"), "/profile");
assert.equal(signedInLandingPath("/auth/register"), "/profile");
assert.equal(signedInLandingPath("/auth/login/anything"), "/profile");

// 4. A page that merely starts with the same letters is not an auth page.
assert.equal(signedInLandingPath("/auth/loginfo"), "/auth/loginfo");

console.log("signed-in landing: 4 groups, next preserved and hostile or looping nexts refused");
