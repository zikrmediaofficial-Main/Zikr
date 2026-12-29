// Every cookie this application writes, and the one question the Worker's cache asks about it.
//
// The public cache refuses any request that carries a reader's identity (carriesReaderIdentity),
// so a signed-in reader is never served the signed-out render. That guarantee rests on a list of
// cookie prefixes, and a list is only worth having if it fails when someone adds a cookie it does
// not know about. So this test enumerates the cookie names the codebase actually writes, pins each
// one to a decision, and goes red on a new one until somebody decides whether it identifies a
// reader. A silent hole is the failure mode: a session cookie under a new name would not leak one
// reader's page to another - the stored copy is the signed-out render - it would quietly hand a
// signed-in reader the public site, which nobody would report as a caching bug.
//
// Two directions are asserted. For each cookie marked identity, a request carrying it must be
// refused by the gate. For each cookie marked not-identity, a request carrying it must still be
// cacheable, because that is the decision, and it should have to be re-made deliberately.

import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  READER_COOKIE_PREFIXES,
  carriesReaderIdentity,
} from "../../src/lib/worker-cache-policy";

// ── What the code writes ────────────────────────────────────────────────────
// Read out of the source rather than trusted to a comment, so a new cookie in any file under
// src/ shows up here without anyone remembering to add it.

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) sourceFiles(path, out);
    else if (/\.(ts|tsx)$/.test(entry)) out.push(path);
  }
  return out;
}

function writtenCookieNames(): Map<string, string> {
  const found = new Map<string, string>();
  for (const file of sourceFiles("src")) {
    const text = readFileSync(file, "utf8");
    // const STATE_COOKIE = "zikr-facebook-oauth-state"
    for (const match of text.matchAll(/(?:const|let)\s+[A-Za-z0-9_]*COOKIE[A-Za-z0-9_]*\s*=\s*["']([^"']+)["']/g)) {
      const name = match[1];
      if (/^[A-Za-z0-9_.-]{3,}$/.test(name) && !found.has(name)) found.set(name, file);
    }
    // cookies().set("name", ...) and response.cookies.set("name", ...)
    for (const match of text.matchAll(/cookies\(\)?\.set\(\s*["']([^"']+)["']/g)) {
      const name = match[1];
      if (!found.has(name)) found.set(name, file);
    }
  }
  return found;
}

// ── The decisions ───────────────────────────────────────────────────────────
// identity: true  - a request carrying it is a reader, and must not touch the cache.
// identity: false - it is a preference or a flow token, and the cached render is still correct.
// Anything not listed here fails the test below.

const KNOWN_COOKIES: Record<string, { identity: boolean; why: string }> = {
  "zikr-locale": {
    identity: false,
    why:
      "The visitor's language preference, written by the language switcher (language-provider.tsx, " +
      "device-mirror.ts). Pages do not read it: getRequestLocale resolves the locale from the URL " +
      "tree and reads no header and no cookie (src/lib/i18n/server.ts), so each locale has one " +
      "stable render per path. The only reader is getVisitorLocale(), which no page calls.",
  },
  "zikr-facebook-oauth-state": {
    identity: false,
    why:
      "CSRF state for the Facebook connect flow, set on /api/admin/social/facebook/*. Those paths " +
      "are outside the cache allowlist, and the cookie carries no reader identity.",
  },
  "zikr-youtube-oauth-state": {
    identity: false,
    why: "CSRF state for the YouTube connect flow, set on /api/admin/social/youtube/*. Same as above.",
  },
  "zikr-ga4-oauth-state": {
    identity: false,
    why: "CSRF state for the GA4 connect flow, set on /api/admin/analytics/ga4/*. Same as above.",
  },
  "zikr-auth-retry": {
    identity: false,
    why:
      "A one-shot marker set for ten seconds by the proxy after it has retried a navigation whose " +
      "session refresh wrote cookies after the request had read them (src/lib/auth/session-recovery.ts). " +
      "It says 'this request already took the retry', not who the reader is: the value is always \"1\" " +
      "and it is deleted the next time the proxy answers that reader's login form.",
  },
};

const written = writtenCookieNames();

// ── The enumeration ─────────────────────────────────────────────────────────

for (const [name, file] of written) {
  assert.ok(
    Object.hasOwn(KNOWN_COOKIES, name),
    `a new cookie "${name}" is written in ${file} and this test does not know whether it identifies a reader. ` +
      `Decide: if it is a session or anything else that says who the reader is, add its prefix to ` +
      `READER_COOKIE_PREFIXES; if it is a preference or a flow token, add it to KNOWN_COOKIES with the reason.`,
  );
}

// The Supabase session cookie is written by @supabase/ssr through the cookie adapter, not by a
// literal in this repository, so it cannot be enumerated above. It is the one the gate exists for,
// and it arrives in several shapes: plain, chunked, and the PKCE verifier.
const SUPABASE_SHAPES = [
  "sb-ntflviervzcsrxndbpuk-auth-token",
  "sb-ntflviervzcsrxndbpuk-auth-token.0",
  "sb-ntflviervzcsrxndbpuk-auth-token.1",
  "sb-ntflviervzcsrxndbpuk-auth-token-code-verifier",
  "sb-anything-auth-token",
];

function requestWithCookie(cookie: string): Request {
  return new Request("https://zikrmediaofficial.dpdns.org/search", {
    headers: { cookie },
  });
}

// ── The gate catches every shape of the session ─────────────────────────────

for (const name of SUPABASE_SHAPES) {
  assert.equal(
    carriesReaderIdentity(requestWithCookie(`${name}=whatever`)),
    true,
    `the gate must refuse a request carrying ${name}`,
  );
}

assert.equal(
  carriesReaderIdentity(requestWithCookie("__session=abc")),
  true,
  "the gate keeps __session for a session cookie written under that name",
);
assert.equal(
  carriesReaderIdentity(requestWithCookie("__Host-sb-abc-auth-token=abc")),
  true,
  "a __Host- prefixed Supabase cookie is refused too",
);
assert.equal(
  carriesReaderIdentity(
    new Request("https://zikrmediaofficial.dpdns.org/search", { headers: { authorization: "Bearer x" } }),
  ),
  true,
  "an Authorization header is a reader, cookie or not",
);

// ── The non-identity cookies stay cacheable, deliberately ───────────────────

for (const [name, decision] of Object.entries(KNOWN_COOKIES)) {
  const refused = carriesReaderIdentity(requestWithCookie(`${name}=value`));
  assert.equal(
    refused,
    decision.identity,
    decision.identity
      ? `${name} is marked identity but the gate lets it through`
      : `${name} is marked not-identity but the gate refuses it: the classification and the gate disagree`,
  );
}

assert.equal(
  carriesReaderIdentity(requestWithCookie("zikr-locale=en; theme=dark")),
  false,
  "a reader with a language preference still gets the cached public render: the render does not depend on it",
);
assert.equal(
  carriesReaderIdentity(new Request("https://zikrmediaofficial.dpdns.org/search")),
  false,
  "a request with no cookie is the case the cache is for",
);

// ── The prefix list itself is pinned ────────────────────────────────────────
// Adding a prefix is a decision about every reader's session, so it is a line someone reads.

assert.deepEqual(
  [...READER_COOKIE_PREFIXES],
  ["sb-", "__session", "__host-sb-"],
  "the reader-cookie prefixes are exactly these three; a change here needs the reason in the same commit",
);

// ── No page may resolve its locale from a cookie ────────────────────────────
// getVisitorLocale() reads the locale cookie and opts its caller into dynamic rendering. A page
// that used it would render differently for two readers at the same URL, which the cache key
// cannot express.

function pageFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) pageFiles(path, out);
    else if (/^page\.(tsx|ts)$/.test(entry)) out.push(path);
  }
  return out;
}

for (const page of pageFiles("src/app")) {
  const text = readFileSync(page, "utf8");
  assert.ok(
    !text.includes("getVisitorLocale"),
    `${page} calls getVisitorLocale(), which reads the locale cookie: its render would depend on a cookie the cache does not key on`,
  );
}

console.log(
  `cookie-gate-contract: ${written.size} written cookies classified, ${SUPABASE_SHAPES.length} session shapes refused, ` +
    `${pageFiles("src/app").length} pages render without a cookie`,
);
