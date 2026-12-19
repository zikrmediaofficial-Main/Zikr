import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Search answers in the reader's language, and the cache knows it.
 *
 * Search used to take only a query: the Quran lookup was hardcoded to Arabic, every row
 * carried an Arabic badge and an Arabic subtitle, and the API cached on the query alone.
 * The last part is the one that hides the others. Fix the chrome and leave the cache key
 * query-only, and the first Arabic search of a phrase serves its result set to the next
 * English reader for a minute: the bug looks fixed in a test and comes back in production
 * the moment two readers share a query.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const ROUTE = readFileSync(join(root, "src/app/api/search/route.ts"), "utf8");
const SERVICE = readFileSync(join(root, "src/features/search/services/search.ts"), "utf8");

// 1. The cache key carries the locale.
assert.match(
  SERVICE,
  /export function searchCacheKey\(\s*query: string,\s*locale: SearchLocale,?\s*\)/,
  "searchCacheKey must take the query and the locale",
);
assert.match(ROUTE, /searchCacheKey\(query, locale\)/, "the route must build its cache key from searchCacheKey(query, locale)");
assert.doesNotMatch(
  ROUTE,
  /searchCache\.(get|set)\(query\b/,
  "the route caches on the bare query, so one language serves the other",
);

// 2. The locale reaches the service, from the route and from the page that renders results.
// searchPage rather than globalSearch since 2026-12-19: the route needs the local-fallback flag
// as well as the rows, and globalSearch returns the rows alone.
assert.match(ROUTE, /searchPage\(query, locale\)/, "the route must pass the locale to searchPage");
assert.match(
  SERVICE,
  /export async function globalSearch\(\s*query: string,\s*locale: SearchLocale = "ar",?\s*\)/,
  "globalSearch must take the locale",
);

// 3. The verse budget is per language, and Arabic keeps the budget it had.
assert.match(SERVICE, /const MAX_VERSE_RESULTS: Record<SearchLocale, number> = \{ ar: 40, en: 8 \}/);

// 4. The verse frame is translated, the verse is not.
assert.match(SERVICE, /locale === "en"\s*\n?\s*\? `Qur'an · Surah \$\{surahNameEn/, "the verse subtitle must follow the reader's language");

// 5. The view names the badge by type, not by the stored Arabic label.
const VIEW = readFileSync(join(root, "src/features/search/components/search-view.tsx"), "utf8");
assert.match(VIEW, /resultLabel\(result, isEnglish\)/, "the result badge must follow the reader's language");
assert.doesNotMatch(VIEW, /\{result\.labelAr\}/, "the badge renders the stored Arabic label in both languages");

console.log("search-locale: ok (locale in the cache key, in the results, and in the verse budget)");
