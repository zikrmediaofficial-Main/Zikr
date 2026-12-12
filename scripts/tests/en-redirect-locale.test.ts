import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

const youtube = read("youtube/page.tsx");
assert.match(youtube, /localizePath\('\/videos', locale\)/, "the youtube redirect must keep the reader's locale");
assert.doesNotMatch(youtube, /^\s*redirect\('\/videos'\);$/m, "the youtube redirect must not hardcode the Arabic path");

// Every entry point builds the sign-in URL from the same helper, so two of them cannot
// disagree about where an English reader signs in.
for (const file of ["src/components/layout/auth-nav-actions.tsx", "src/components/layout/mobile-nav.tsx", "src/features/favorites/components/favorites-view.tsx"]) {
  const source = readFileSync(join(root, file), "utf8");
  assert.match(source, /loginHrefFor\(/, `${file} must build its sign-in link with loginHrefFor`);
  assert.doesNotMatch(source, /\/auth\/login\?next=/, `${file} must not build the sign-in URL by hand`);
}

console.log("en-redirect-locale: ok");
