import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A redirect out of the English tree must stay in it.
 *
 * Two routes handed an English reader to an Arabic page: /en/profile sent a signed-out visitor
 * to /auth/login?next=/profile, so signing in landed them back on the Arabic profile, and
 * /en/youtube redirected to /videos, an Arabic page with an Arabic <title>. Both were one-line
 * literals, which is why this reads the source instead of trusting a route to behave.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (path: string) => readFileSync(join(root, "src", "app", "(ar)", path), "utf8");

const profile = read("profile/page.tsx");
assert.match(profile, /loginHrefFor\("\/profile", await getRequestLocale\(\)\)/, "the profile sign-in redirect must use the one sign-in path helper");
assert.doesNotMatch(profile, /redirect\("\/auth\/login\?next=\/profile"\)/, "the profile sign-in redirect must not hardcode the Arabic path");

// /youtube is no longer a page that runs to redirect, and it is no longer a next.config.ts rule
// either: measured 2026-12-29, a next.config rule answers with cfWorker;dur=1, one Worker
// invocation per redirect. It lives in the generated public/_redirects, which the edge answers
// before the Worker runs. The locale rule is the same rule, one directory over: an English reader
// stays in the English tree.
const edgeRedirects = readFileSync(join(root, "public", "_redirects"), "utf8");
assert.match(edgeRedirects, /^\/youtube \/videos 308$/m, "the youtube redirect must exist as an edge rule");
assert.match(edgeRedirects, /^\/en\/youtube \/en\/videos 308$/m, "an English reader on /en/youtube must land on the English page, not the Arabic one");
assert.equal(existsSync(join(root, "src", "app", "(ar)", "youtube", "page.tsx")), false, "the youtube page file must be gone, or the config rule and the page disagree about which answers");

// Every entry point builds the sign-in URL from the same helper, so two of them cannot
// disagree about where an English reader signs in.
for (const file of ["src/components/layout/auth-nav-actions.tsx", "src/components/layout/mobile-nav.tsx", "src/features/favorites/components/favorites-view.tsx"]) {
  const source = readFileSync(join(root, file), "utf8");
  assert.match(source, /loginHrefFor\(/, `${file} must build its sign-in link with loginHrefFor`);
  assert.doesNotMatch(source, /\/auth\/login\?next=/, `${file} must not build the sign-in URL by hand`);
}

console.log("en-redirect-locale: ok");
