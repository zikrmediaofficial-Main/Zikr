// The admin panel looped in production on 2026-12-29: with a signed-in browser,
// /auth/login?next=/admin/health forwarded the visitor straight into the admin page, the admin
// guard resolved no user, and sent them back to /auth/login?next=/admin/health - for ever, until
// the browser refused the chain and showed its own error page.
//
// This walks the cycle in both directions and asserts it ends. It also walks the shape the guard
// had before the fix, and asserts that shape does not end: a test that passes on the broken code
// is not a test of anything.

import assert from "node:assert/strict";
import { carriesSessionCookie, decideAdminAnonymous } from "@/lib/auth/admin-anonymous-destination";

const ADMIN_PATH = "/admin/health";

type ProxyView = "signed-in" | "signed-out";

/** Where the login page sends a visitor. `next` is honoured only for a signed-in visitor. */
function loginPageAnswer(url: string, proxy: ProxyView, honoursNext: boolean): string {
  const next = new URL(url, "https://example.test").searchParams.get("next");
  if (proxy === "signed-out") return "FORM"; // the login form renders and the chain ends
  if (honoursNext && next) return next; // #2119's behaviour
  return "/profile"; // before #2119, and after its revert
}

/**
 * One full cycle from the admin path. Returns the hops taken. `guardDestination` is the only thing
 * under test; the two login-page behaviours are walked because either can be live on main.
 */
function walk(options: {
  carriesSession: boolean;
  guardDestination: (input: { carriesSession: boolean; requestedPath: string }) => string;
  honoursNext: boolean;
  maxHops?: number;
}): string[] {
  const maxHops = options.maxHops ?? 8;
  const hops: string[] = [];
  let url = ADMIN_PATH;
  for (let hop = 0; hop < maxHops; hop += 1) {
    hops.push(url);
    if (url.startsWith("/auth/login")) {
      const answer = loginPageAnswer(url, options.carriesSession ? "signed-in" : "signed-out", options.honoursNext);
      hops.push(answer);
      if (answer === "FORM" || answer === "/profile") return hops; // the chain ends here
      url = answer; // the login page forwarded the visitor onwards, so the walk continues
      continue;
    }
    if (url.startsWith("/admin")) {
      // The guard resolved anonymous on every pass - that is the disagreement itself.
      url = options.guardDestination({ carriesSession: options.carriesSession, requestedPath: ADMIN_PATH });
      continue;
    }
    return hops; // anywhere else is the end of the chain
  }
  return hops;
}

// ── The fix: a session cookie the guard could not resolve goes to the form, without a next ──
// Built exactly as admin.ts builds it: the decision comes from the module, the deep-link URL stays in
// the admin service, because that is the shape the governance check asserts.
const fixed = ({ carriesSession, requestedPath }: { carriesSession: boolean; requestedPath: string }) =>
  decideAdminAnonymous({ carriesSession }) === "login"
    ? "/auth/login"
    : `/auth/login?next=${encodeURIComponent(requestedPath)}`;

for (const honoursNext of [true, false]) {
  const withSession = walk({ carriesSession: true, guardDestination: fixed, honoursNext });
  assert.deepEqual(
    withSession,
    ["/admin/health", "/auth/login", "/profile"],
    `a request carrying a session cookie must end at the form's answer, not loop (honoursNext=${honoursNext}): ${withSession.join(" -> ")}`,
  );
  assert.ok(!withSession.slice(2).some((hop) => hop.startsWith("/admin")), "the chain never returns to /admin");

  const withoutSession = walk({ carriesSession: false, guardDestination: fixed, honoursNext });
  assert.deepEqual(
    withoutSession,
    ["/admin/health", "/auth/login?next=%2Fadmin%2Fhealth", "FORM"],
    `a signed-out visitor keeps their destination and sees the form (honoursNext=${honoursNext}): ${withoutSession.join(" -> ")}`,
  );
}

// The decision itself, stated plainly.
assert.equal(decideAdminAnonymous({ carriesSession: true }), "login");
assert.equal(decideAdminAnonymous({ carriesSession: false }), "login-with-destination");
assert.equal(fixed({ carriesSession: true, requestedPath: ADMIN_PATH }), "/auth/login");
assert.equal(fixed({ carriesSession: false, requestedPath: ADMIN_PATH }), "/auth/login?next=%2Fadmin%2Fhealth");

// ── The shape that looped, so this test cannot pass on the code it replaced ──
const oldDestination = ({ requestedPath }: { carriesSession: boolean; requestedPath: string }) =>
  `/auth/login?next=${encodeURIComponent(requestedPath)}`;

const looped = walk({ carriesSession: true, guardDestination: oldDestination, honoursNext: true });
assert.ok(
  looped.length >= 7 && looped.filter((hop) => hop.startsWith("/admin")).length >= 3,
  `the old destination must visibly loop when the login page honours next, or this test proves nothing: ${looped.join(" -> ")}`,
);
assert.ok(
  !looped.includes("FORM") && !looped.includes("/profile"),
  "the old shape never reaches the form or the profile - it only ever bounces",
);

// ── What counts as a session cookie ──
assert.ok(carriesSessionCookie(["sb-ntflviervzcsrxndbpuk-auth-token"]), "a Supabase auth cookie is a session");
assert.ok(carriesSessionCookie(["__session"]), "the legacy session cookie is a session");
assert.ok(carriesSessionCookie(["__Host-sb-abc-auth-token"]), "the host-scoped variant is a session");
assert.ok(!carriesSessionCookie(["zikr-locale"]), "a language preference is not a session");
assert.ok(!carriesSessionCookie(["zikr-auth-retry"]), "the retry marker is not a session");
assert.ok(!carriesSessionCookie([]), "no cookies is not a session");

console.log("admin anonymous loop: one hop in both directions, and the shape that looped still loops");
