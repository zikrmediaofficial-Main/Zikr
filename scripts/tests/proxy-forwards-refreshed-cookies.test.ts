import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { withRefreshedCookies } from "../../src/lib/supabase/forward-refreshed-cookies";

/**
 * The proxy refreshes an expired access token and writes the new cookies onto
 * `request.cookies`, but the headers forwarded to the route were snapshotted
 * before that refresh. The handler's own client then read the expired token and
 * answered 401 "Unauthorized" to a signed-in admin - the red badge on
 * generate-next on 2026-12-17. These assertions hold the fix in place: the
 * forwarded request carries the refreshed cookie, and the proxy applies it
 * after the session read rather than before it.
 */

// 1. The refreshed cookie wins over the stale one the browser sent.
{
  const stale = new Headers({ cookie: "sb-project-auth-token=stale-token; zikr-locale=ar" });
  const forwarded = withRefreshedCookies(stale, [
    { name: "sb-project-auth-token", value: "fresh-token" },
    { name: "zikr-locale", value: "ar" },
  ]);
  assert.equal(
    forwarded.get("cookie"),
    "sb-project-auth-token=fresh-token; zikr-locale=ar",
    "the forwarded request must carry the refreshed session cookie",
  );
}

// 2. The caller's headers are not mutated in place.
{
  const stale = new Headers({ cookie: "sb-project-auth-token=stale-token" });
  withRefreshedCookies(stale, [{ name: "sb-project-auth-token", value: "fresh-token" }]);
  assert.equal(
    stale.get("cookie"),
    "sb-project-auth-token=stale-token",
    "the incoming headers must not be rewritten",
  );
}

// 3. With nothing refreshed the cookie header is left exactly as it was.
{
  const original = new Headers({ cookie: "sb-project-auth-token=live-token" });
  const forwarded = withRefreshedCookies(original, []);
  assert.equal(forwarded.get("cookie"), "sb-project-auth-token=live-token");
}

// 4. Other forwarded headers survive the rebuild.
{
  const original = new Headers({ cookie: "a=1", "x-zikr-pathname": "/admin/video/library", accept: "application/json" });
  const forwarded = withRefreshedCookies(original, [{ name: "a", value: "2" }]);
  assert.equal(forwarded.get("cookie"), "a=2");
  assert.equal(forwarded.get("x-zikr-pathname"), "/admin/video/library");
  assert.equal(forwarded.get("accept"), "application/json");
}

// 5. The proxy applies it after the session read, and returns the replacement
//    response that still carries the Set-Cookie headers.
{
  const source = readFileSync(resolve(process.cwd(), "src/proxy.ts"), "utf8");
  const sessionRead = source.indexOf("supabase.auth.getUser()");
  const forward = source.indexOf("withRefreshedCookies(request.headers");
  assert.ok(sessionRead >= 0, "the proxy must still read the session");
  assert.ok(forward >= 0, "the proxy must forward the refreshed cookies");
  assert.ok(
    forward > sessionRead,
    "the refreshed cookies must be forwarded after the session read, or the refresh has not happened yet",
  );
  assert.ok(
    source.includes("return copyResponseCookies(response, forwarded)"),
    "the replacement response must carry the Set-Cookie headers the refresh wrote",
  );
}

console.log("proxy forwards refreshed cookies: 5 assertions passed");
