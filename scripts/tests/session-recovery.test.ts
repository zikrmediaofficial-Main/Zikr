import assert from "node:assert/strict";
import { decideAfterRetry, decideSessionRecovery, SESSION_RETRY_COOKIE, SESSION_RETRY_MAX_AGE_SECONDS } from "../../src/lib/auth/session-recovery";

/**
 * A session that fails to resolve once is not a signed-out visitor.
 *
 * Measured 2026-12-29: 7 of 18 admin navigations took 2-6 HTTP redirects through
 * /auth/login because a concurrent request had already rotated the refresh token.
 * The recovery keeps the request on the page it asked for, retries once in-request,
 * and reaches the login form only when a marked retry has also failed.
 */

// 1. A resolved user proceeds, always.
assert.equal(decideSessionRecovery({ carriedSession: true, hasUser: true, isProtected: true, alreadyRetried: false }), "proceed");
assert.equal(decideSessionRecovery({ carriedSession: true, hasUser: true, isProtected: true, alreadyRetried: true }), "proceed");

// 2. No cookie at all: a visitor. Login for a protected path, nothing for a public one.
assert.equal(decideSessionRecovery({ carriedSession: false, hasUser: false, isProtected: true, alreadyRetried: false }), "login");
assert.equal(decideSessionRecovery({ carriedSession: false, hasUser: false, isProtected: false, alreadyRetried: false }), "proceed");

// 3. Cookie but no user on a protected path: retry in-request before anything else.
assert.equal(decideSessionRecovery({ carriedSession: true, hasUser: false, isProtected: true, alreadyRetried: false }), "retry-in-request");

// 4. A public path never redirects, whatever the session did.
assert.equal(decideSessionRecovery({ carriedSession: true, hasUser: false, isProtected: false, alreadyRetried: false }), "proceed");

// 5. A marked request that failed again goes to the login form: the loop stops here.
assert.equal(decideSessionRecovery({ carriedSession: true, hasUser: false, isProtected: true, alreadyRetried: true }), "login");

// 6. After a failed in-request retry: the same URL once, then the login form.
assert.equal(decideAfterRetry(false), "same-url-retry");
assert.equal(decideAfterRetry(true), "login");

// 7. The marker is a cookie name, not a path, and it expires in seconds.
assert.ok(!SESSION_RETRY_COOKIE.includes("/"));
assert.ok(SESSION_RETRY_MAX_AGE_SECONDS > 0 && SESSION_RETRY_MAX_AGE_SECONDS <= 30, "the marker must expire in seconds, not minutes");

console.log("session recovery: 7 groups, retry once, one same-URL hop, then the login form");
