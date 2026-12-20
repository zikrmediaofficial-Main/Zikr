import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hasEnglishMirror, localizeHref, localizePath } from "../../src/lib/i18n/paths";
import { loginHrefFor } from "../../src/lib/auth/login-path";

// An English reader clicking Sign in or Create an account must stay in the English tree.
// /en/auth/login and /en/auth/register both exist and answer with English chrome; before the
// register mirror existed, an English reader who chose English had no way to sign up at all.
assert.equal(hasEnglishMirror("/auth/login"), true, "the login page has an English route");
assert.equal(
  hasEnglishMirror("/en/auth/login?next=%2Fen"),
  true,
  "a prefixed login link with a query is still the login page",
);
assert.equal(hasEnglishMirror("/auth/register"), true, "the register page has an English route");
assert.equal(hasEnglishMirror("/auth"), false, "the auth root has no English route of its own");
assert.equal(hasEnglishMirror("/admin/overview"), false, "admin is Arabic only");
assert.equal(hasEnglishMirror("/en/quran"), true, "ordinary routes keep their mirror");

// LocaleLink keeps the prefix only when hasEnglishMirror says so; this is the exact call it
// makes for the sign-in href on an English page.
assert.equal(
  localizeHref("/en/auth/login?next=%2Fen", "en"),
  "/en/auth/login?next=%2Fen",
  "the prefixed login link must survive localisation with its query",
);
// localizePath stays the canonical helper: it drops the query and the hash on purpose, and
// scripts/tests/en-locale-paths.test.ts pins that.
assert.equal(localizePath("/en/auth/login?next=%2Fen", "en"), "/en/auth/login");

// And the href the nav builds carries the prefix and the return path.
assert.equal(loginHrefFor("/en", "en"), "/en/auth/login?next=%2Fen");
assert.equal(loginHrefFor("/en/quran", "en"), "/en/auth/login?next=%2Fen%2Fquran");
assert.equal(loginHrefFor("/quran", "ar"), "/auth/login?next=%2Fquran");

// The nav passes the locale it is rendering in, so the link cannot depend on what the router
// reports for the pathname. A refactor that drops the second argument fails here.
const navActions = readFileSync(
  new URL("../../src/components/layout/auth-nav-actions.tsx", import.meta.url),
  "utf8",
);
assert.match(
  navActions,
  /loginHrefFor\(pathname, isEnglish \? 'en' : 'ar'\)/,
  "the header must pass the page's locale to loginHrefFor",
);
const mobileNav = readFileSync(
  new URL("../../src/components/layout/mobile-nav.tsx", import.meta.url),
  "utf8",
);
assert.match(
  mobileNav,
  /loginHrefFor\(pathname, isEnglish \? 'en' : 'ar'\)/,
  "the mobile drawer must pass the page's locale to loginHrefFor",
);

// No call site hand-builds the English prefix any more. topics/page.tsx used to write
// `/en${route.href}` inside a LocaleLink, which already adds the prefix from the page's
// locale: a hand-workaround that hid the cause and that the next person would have copied.
const topics = readFileSync(
  new URL("../../src/app/(ar)/topics/page.tsx", import.meta.url),
  "utf8",
);
assert.ok(
  !topics.includes('`/en${route.href}`'),
  "topics must not hand-build the English prefix; LocaleLink adds it",
);
assert.equal(localizeHref("/quran", "en"), "/en/quran");
assert.equal(localizeHref("/quran", "ar"), "/quran");

console.log("english-signin-locale tests passed");
