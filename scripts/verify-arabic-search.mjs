import { readFile } from "node:fs/promises";

const files = {
  normalizer: "src/lib/search/arabic-normalization.ts",
  quran: "src/features/quran/services/quran-server.ts",
  hadith: "src/features/hadith/services/hadith.ts",
  articles: "src/features/articles/services/articles.ts",
  duas: "src/features/dua/services/dua.ts",
  stories: "src/features/stories/services/stories.ts",
  prophets: "src/features/prophets/services/prophets.ts",
  companions: "src/features/companions/services/companions.ts",
  scholars: "src/features/scholars/services/scholars.ts",
  search: "src/features/search/services/search.ts",
  searchContract: "src/features/search/services/search-contract.ts",
  searchResults: "src/features/search/public-search-results.ts",
  migrationOne: "supabase/migrations/20261030043335_arabic_full_text_search_v2.sql",
  migrationTwo: "supabase/migrations/20261030044153_arabic_search_surahs_and_content_library.sql",
};
const contents = Object.fromEntries(
  await Promise.all(Object.entries(files).map(async ([key, path]) => [key, await readFile(path, "utf8")])),
);

const failures = [];
const normalizedFields = ["hadith", "articles", "duas", "stories", "prophets", "companions", "scholars"];
if (!contents.normalizer.includes("normalizeArabicSearchText")) failures.push("shared Arabic normalizer missing");
// The local corpus search normalises both sides, in two folds since 2026-12-19: the strip fold
// answers «الصبر» and the mapped fold answers «الصلاة» and «الزكاة», because the Uthmani text writes
// those with a waw carrying a dagger alef. One fold alone returned nothing for the two most common
// devotional words - the same defect the database columns above exist to avoid.
if (!contents.quran.includes("folds.strip.includes(cleanQuery)") ||
    !contents.quran.includes("folds.mapped.includes(cleanQuery)")) {
  failures.push("local Quran search is not normalized, or reads only one of the two folds")
}
if (!contents.quran.includes('replace(/\\u0648\\u0670/gu, "ا")')) failures.push("the local Quran mapped fold does not read waw+dagger alef as one alef")
// A dagger-alef word is stored in one fold and not the other, so a Quran search that reads one
// column tells a reader «الصلاة» is not in the Quran. Measured on 2026-12-14: 0 rows in
// searchable_normalized, 55 in searchable_normalized_mapped. The reader-visible assertion that
// would have caught it is this one.
if (!contents.quran.includes('"searchable_normalized", "searchable_normalized_mapped"')) failures.push("Quran search reads one vector fold, so dagger-alef words return nothing")
if (!contents.quran.includes("mergeAyahPages")) failures.push("Quran search does not merge the two fold pages");
for (const key of normalizedFields) {
  if (!contents[key].includes("searchable_normalized=plfts(simple).")) failures.push(`${key} service does not query the normalized FTS index`);
  if (!contents[key].includes('import { normalizeArabicSearchText } from "@/lib/search/arabic-normalization";')) failures.push(`${key} service does not import the shared Arabic normalizer`);
}
for (const key of ["migrationOne", "migrationTwo"]) {
  if (!contents[key].includes("searchable_normalized")) failures.push(`${key} does not define normalized search schema`);
}
if (!contents.migrationOne.includes("private.normalize_arabic_search_text")) failures.push("canonical database normalizer is missing from migration history");
if (!contents.searchContract.includes('"content"')) failures.push("public search result contract omits the content-library type");
if (!contents.search.includes('getPublicContentLibrary(1000, "ar")')) failures.push("legacy search fallback omits approved content-library items");
if (!contents.search.includes("mapPublicSearchRows(rows)")) failures.push("indexed search response does not use the shared safe result mapper");
if (!contents.searchResults.includes("isPublicSearchResultType(type)")) failures.push("public search row mapper does not validate result types");
for (const key of normalizedFields) {
  if (!contents[key].includes("searchable_normalized=plfts(simple).")) failures.push(`${key} does not use PostgREST configured plain-text search syntax`);
}
if (!contents.articles.includes("withLongformArticles(matches, locale)")) failures.push("indexed article search must retain bundled longform editorial results");

if (failures.length) {
  console.error("Arabic search contract failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("Arabic search contract passed.");
