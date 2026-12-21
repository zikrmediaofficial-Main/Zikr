import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

/**
 * No settings request without a session.
 *
 * On 2026-12-19 /api/user/settings served 1,870 requests in 24 hours and 382 of them - a fifth -
 * were 401s: visitors with no session asking for settings and being refused. Neither call could
 * have returned anything, so neither should have been made.
 *
 * Two callers reach that endpoint from the browser: the settings sync, which pulls the account's
 * settings once per page load, and the language provider, which saves the chosen language as a
 * setting. Both now check the session cookie before they call, and this holds them to it. The
 * check is asserted in the source rather than by mocking a browser because the thing that
 * regressed is the order of two statements, and a reader of the diff can see it here.
 */

const helper = stripComments(readFileSync("src/lib/supabase/has-auth-cookie.ts", "utf8"));
const sync = stripComments(readFileSync("src/features/settings/components/settings-sync.tsx", "utf8"));
const language = stripComments(readFileSync("src/components/layout/language-provider.tsx", "utf8"));

// The check itself: the cookie @supabase/ssr writes, and nothing on the server.
assert.match(helper, /sb-/, "the check must look for the sb- prefixed cookie");
assert.match(helper, /-auth-token/, "the check must look for the auth token cookie");
assert.match(helper, /typeof document === "undefined"/, "it must be safe to call on the server");

// An expired cookie is not a session: the language save asks for a live one, because it is a
// fire-and-forget convenience and a dead token would make the same request and take the same 401.
assert.match(language, /hasLiveSessionCookie\(\)/, "the language save must require a live session, not just a cookie");
assert.match(helper, /expires_at/, "the live check must read the session's own expiry");
assert.match(helper, /Math\.floor\(Date\.now\(\) \/ 1000\)/, "and compare it against now in seconds");
// The assertion used to match `return true; // unreadable is not proof of expiry`, which is the
// code and the comment together - so it was satisfied by the comment alone. Comments are stripped
// now, and what is asserted is the branch: a null expiry returns true before the comparison runs.
assert.match(
  helper,
  /if \(expiresAt === null\) return true;/,
  "an unreadable value must not switch a reader's sync off: the null-expiry branch returns true",
);

for (const [name, source, gateName] of [["settings sync", sync, "hasSupabaseAuthCookie()"], ["language provider", language, "hasLiveSessionCookie()"]]) {
  const gate = source.indexOf(gateName);
  const call = source.indexOf("/api/user/settings");
  assert.ok(gate !== -1, `${name} must check for a session cookie before calling settings`);
  assert.ok(call !== -1, `${name} is expected to call settings at all`);
  assert.ok(
    gate < call,
    `${name} must check the cookie BEFORE the request: the check is at ${gate}, the request at ${call}`,
  );
}

// The sync also stops at a 401 rather than carrying on to the migration PUT, which would be a
// second refused request in the same page load.
assert.match(sync, /if \(!response\.ok\) return;/, "a refused read must end the sync, not continue it");
