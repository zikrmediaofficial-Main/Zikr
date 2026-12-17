import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  carriesSupabaseSession,
  supabaseAuthCookiePrefix,
  withRefreshedCookies,
} from "../../src/lib/supabase/forward-refreshed-cookies";

/**
 * Two proxy behaviours, one file and one concern: the proxy doing the wrong
 * amount of auth work.
 *
 * 1. A refreshed session must reach the request the handler reads. On
 *    2026-12-17 it did not - the forwarded headers were snapshotted before the
 *    refresh ran - and the generate-next button answered 401 "Unauthorized" to
 *    a signed-in admin with all 30 permissions.
 * 2. A request with no session cookie must not pay for a Supabase client and a
 *    getUser() call. /auth/login is no-store and that cost lands on the request
 *    that has to start a cold isolate.
 */

const URL = "https://zqtssvlvmkzeeyqghqfk.supabase.co";
const PREFIX = supabaseAuthCookiePrefix(URL);

// 1. The prefix follows the project the deployment talks to.
{
  assert.equal(PREFIX, "sb-zqtssvlvmkzeeyqghqfk-auth-token");
  assert.equal(supabaseAuthCookiePrefix("not a url"), null);
}

// 2. A signed-out request carries no session: locale, analytics and a PKCE
//    verifier are not a session.
{
  assert.equal(
    carriesSupabaseSession([{ name: "zikr-locale" }, { name: "FCCDCF" }, { name: "sb-zqtssvlvmkzeeyqghqfk-auth-token-code-verifier" }], URL),
    false,
    "a request with no session cookie must be recognised as anonymous",
  );
}

// 3. A session cookie counts, whole or chunked.
{
  assert.equal(carriesSupabaseSession([{ name: "sb-zqtssvlvmkzeeyqghqfk-auth-token" }], URL), true);
  assert.equal(carriesSupabaseSession([{ name: "sb-zqtssvlvmkzeeyqghqfk-auth-token.0" }, { name: "sb-zqtssvlvmkzeeyqghqfk-auth-token.1" }], URL), true);
}

// 4. A stale or malformed session still counts: the read has to happen so the
//    refresh can, and so a real failure can be reported rather than skipped.
{
  assert.equal(
    carriesSupabaseSession([{ name: "sb-zqtssvlvmkzeeyqghqfk-auth-token" }], URL),
    true,
    "a stale cookie must still reach getUser(), or the refresh never runs",
  );
  assert.equal(
    carriesSupabaseSession([{ name: "sb-zqtssvlvmkzeeyqghqfk-auth-token" }], "not a url"),
    true,
    "an unknown project must never be treated as anonymous",
  );
}

// 5. The refreshed cookie wins over the stale one the browser sent.
{
  const stale = new Headers({ cookie: "sb-project-auth-token=stale-token; zikr-locale=ar" });
  const forwarded = withRefreshedCookies(stale, [
    { name: "sb-project-auth-token", value: "fresh-token" },
    { name: "zikr-locale", value: "ar" },
  ]);
  assert.equal(forwarded.get("cookie"), "sb-project-auth-token=fresh-token; zikr-locale=ar");
}

// 6. The caller's headers are not mutated, and nothing refreshed leaves them alone.
{
  const stale = new Headers({ cookie: "sb-project-auth-token=stale-token" });
  withRefreshedCookies(stale, [{ name: "sb-project-auth-token", value: "fresh-token" }]);
  assert.equal(stale.get("cookie"), "sb-project-auth-token=stale-token");
  assert.equal(withRefreshedCookies(new Headers({ cookie: "a=1" }), []).get("cookie"), "a=1");
}

// 7. Other forwarded headers survive the rebuild.
{
  const original = new Headers({ cookie: "a=1", "x-zikr-pathname": "/admin/video/library", accept: "application/json" });
  const forwarded = withRefreshedCookies(original, [{ name: "a", value: "2" }]);
  assert.equal(forwarded.get("cookie"), "a=2");
  assert.equal(forwarded.get("x-zikr-pathname"), "/admin/video/library");
  assert.equal(forwarded.get("accept"), "application/json");
}

// 8. Wiring: the skip is decided before the Supabase client is built, the
//    session read only happens for a request that carries one, and the
//    refreshed cookies are forwarded after that read.
{
  const source = readFileSync(resolve(process.cwd(), "src/proxy.ts"), "utf8");
  const skip = source.indexOf("carriesSupabaseSession(request.cookies.getAll()");
  const client = source.indexOf("createMiddlewareClient(request, response)");
  const sessionRead = source.indexOf("supabase.auth.getUser()");
  const forward = source.indexOf("withRefreshedCookies(request.headers");
  assert.ok(skip >= 0, "the proxy must decide the skip");
  assert.ok(client >= 0 && sessionRead >= 0 && forward >= 0);
  assert.ok(skip < client, "the skip must come before the Supabase client is built, or the cost is already paid");
  assert.ok(skip < sessionRead, "the skip must come before getUser()");
  assert.ok(forward > sessionRead, "the refreshed cookies must be forwarded after the session read");
  assert.ok(source.includes("return copyResponseCookies(response, forwarded)"), "the replacement response must carry the Set-Cookie headers");
}

console.log("proxy session handling: 8 assertions passed");
