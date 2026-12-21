import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments, stripSqlComments } from "../lib/source-code.mjs";
import { isPublicSearchResultType } from "../../src/features/search/services/search-contract";
import { mapPublicSearchRows } from "../../src/features/search/public-search-results";

const migration = stripSqlComments(readFileSync(
  "supabase/migrations/20261030043335_arabic_full_text_search_v2.sql",
  "utf8",
));
const migration2 = stripSqlComments(readFileSync("supabase/migrations/20261030044153_arabic_search_surahs_and_content_library.sql", "utf8"));
const migration3 = stripSqlComments(readFileSync("supabase/migrations/20261030090000_article_tags_and_english_search.sql", "utf8"));
const search = stripComments(readFileSync("src/features/search/services/search.ts", "utf8"));
const navigation = stripComments(readFileSync("src/components/layout/mobile-nav.tsx", "utf8"));

for (const table of [
  "articles", "hadiths", "duas", "quran_ayahs",
  "prophets", "companions", "scholars", "stories",
]) {
  assert.ok(
    new RegExp(`alter\\s+table\\s+public\\.${table}`, "i").test(migration) &&
      migration.includes(table + "_searchable_normalized_idx"),
    "Arabic normalized search column and GIN index must exist for " + table,
  );
}

assert.ok(migration.includes("private.normalize_arabic_search_text"));
assert.ok(migration3.includes("SECURITY INVOKER"));
assert.ok(migration3.includes("st.user_id IS NULL"));
assert.ok(migration3.includes("st.is_approved IS TRUE"));
assert.match(migration3, /revoke all on function public\.search_public_content/i);
assert.match(migration3, /grant execute on function public\.search_public_content\(text, integer\) to anon, authenticated/i);

assert.ok(search.includes("/rest/v1/rpc/search_public_content"));
assert.ok(search.includes("searchIndexedContent"));
// The indexed branch is guarded on the RPC outcome rather than on the mapped rows: the flag
// that says whether the hadith cap bit rides on those rows, so the outcome carries both. This
// anchored on the older literal and failed the pull-request gate when the shape changed, which
// is the test doing its job: the anchor is the shape, and the shape moved on purpose.
assert.ok(search.includes("if (indexed !== null) {"));
assert.ok(search.includes("const indexedResults = indexed.results;"));
assert.ok(search.includes("getBundledLongformArticles"));
assert.ok(search.includes('getPublicContentLibrary(1000, "ar")'));
assert.ok(search.includes('type: "content"'));
assert.ok(search.includes("mapPublicSearchRows(rows)"));
assert.equal(isPublicSearchResultType("content"), true, "approved content-library search results must be retained");
assert.equal(isPublicSearchResultType("ayah"), true, "Quran ayah results from the current search implementation must remain supported");
assert.equal(isPublicSearchResultType("admin"), false, "unknown result types must be rejected");
const searchResults = stripComments(readFileSync("src/features/search/public-search-results.ts", "utf8"));
assert.ok(searchResults.includes("isPublicSearchResultType(type)"));
assert.deepEqual(
  mapPublicSearchRows([
    { id: "ok", type: "content", label_ar: "مادة", title: "مادة منشورة", subtitle: "مكتبة ذِكر", href: "/content/item" },
    { id: "bad-type", type: "admin", label_ar: "خاص", title: "خاص", subtitle: "", href: "/admin" },
    { id: "external", type: "content", label_ar: "مادة", title: "رابط", subtitle: "", href: "//example.com" },
    { id: "absolute", type: "article", label_ar: "مقال", title: "رابط", subtitle: "", href: "https://external.test" },
  ]),
  [{ id: "ok", type: "content", labelAr: "مادة", title: "مادة منشورة", subtitle: "مكتبة ذِكر", href: "/content/item" }],
);
const searchRoute = stripComments(readFileSync("src/app/api/search/route.ts", "utf8"));
const cachedResponse = searchRoute.slice(searchRoute.indexOf("if (cached &&"), searchRoute.indexOf("if (cached)"));
const uncachedResponse = searchRoute.slice(searchRoute.indexOf("const outcome = await searchPage"), searchRoute.indexOf("} catch (error)"));
assert.match(searchRoute, /const SEARCH_CACHE_HEADERS = \{[\s\S]*?["']Cache-Control["']\s*:\s*["']public, max-age=60, stale-while-revalidate=300["']/);
// Both branches now spread SEARCH_CACHE_HEADERS when the answer came from the local copy, so the
// assertion is that the policy is present in each, not that it is the whole object.
assert.match(cachedResponse, /headers:[\s\S]*SEARCH_CACHE_HEADERS/, "cache-hit responses must retain the public cache policy");
assert.match(uncachedResponse, /headers:[\s\S]*SEARCH_CACHE_HEADERS/, "cache-miss responses must use the same public cache policy");
assert.ok(migration2.includes("quran_surahs_searchable_normalized_idx"));
assert.ok(migration2.includes("content_library_searchable_normalized_idx"));
assert.ok(migration3.includes("searchable_tags_normalized"));
assert.ok(migration3.includes("articles_tags_searchable_normalized_idx"));
assert.ok(migration3.includes("a.searchable_tags_normalized @@ q.query"));
assert.ok(migration3.includes("content_en"));
assert.ok(navigation.includes("mobile-platform-menu-search"));
assert.ok(navigation.includes('aria-controls="mobile-navigation-dialog"'));
assert.ok(navigation.includes('event.key !== "Tab"'));
assert.ok(navigation.includes('window.matchMedia("(min-width: 1024px)")'));
assert.ok(navigation.includes("h-[100dvh]"));

console.log("Arabic indexed search contract passed: 8 source tables, two additional indexed catalogs, tag/English article search, RPC permissions, longform preservation, and mobile menu accessibility/search.");
