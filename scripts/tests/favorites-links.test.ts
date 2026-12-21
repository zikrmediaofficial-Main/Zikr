import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { stripComments, stripSqlComments } from "../lib/source-code.mjs";
import { FAVORITE_ITEM_TYPES, getFavoriteHref, isFavoriteId, isFavoriteItemType } from "../../src/features/favorites/services/favorite-links";

assert.deepEqual(FAVORITE_ITEM_TYPES, ["quran", "hadith", "story", "scholar", "dua"]);
for (const itemType of FAVORITE_ITEM_TYPES) assert.equal(isFavoriteItemType(itemType), true);
for (const invalidType of ["article", "video", "unknown", null, 1]) {
  assert.equal(isFavoriteItemType(invalidType), false);
}

for (const id of [
  "550e8400-e29b-41d4-a716-446655440000",
  "00000000-0000-0000-0000-000000000000",
  "FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF",
]) assert.equal(isFavoriteId(id), true);
for (const id of [
  "",
  "not-a-uuid",
  "550e8400e29b41d4a716446655440000",
  "550e8400-e29b-41d4-a716-446655440000-extra",
  " 550e8400-e29b-41d4-a716-446655440000 ",
  "550e8400-e29b-41d4-a716-44665544000'; delete from favorites; --",
]) assert.equal(isFavoriteId(id), false);
const favoritesEnumMigration = stripSqlComments(readFileSync("supabase/migrations/20260530000400_0004_phase2_auth_foundation.sql", "utf8"));
const favoritesEnumDefinition = favoritesEnumMigration.match(/CREATE TYPE favorite_item_type AS ENUM\s*\(([^)]+)\)/);
assert.ok(favoritesEnumDefinition, "the database favorite_item_type enum must exist");
const databaseFavoriteTypes = [...favoritesEnumDefinition[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
assert.deepEqual([...FAVORITE_ITEM_TYPES], databaseFavoriteTypes, "runtime favorite types must match the database enum");

const favoritesServiceSource = stripComments(readFileSync("src/features/favorites/services/favorites.ts", "utf8"));
assert.match(favoritesServiceSource, /if \(!isFavoriteId\(normalizedId\)\)/, "favorite deletion by id must reject malformed UUIDs before querying Supabase");
assert.equal(
  (favoritesServiceSource.match(/if \(!isFavoriteItemType\(itemType\)\)/g) ?? []).length,
  4,
  "all favorite mutations and item-type reads must enforce the runtime enum guard",
);

assert.equal(getFavoriteHref("quran", "quran:2:255"), "/quran/2/255");
assert.equal(getFavoriteHref("hadith", "hadith:sahih-bukhari:42"), "/hadith/sahih-bukhari/42");
assert.equal(getFavoriteHref("story", "story:prophet-ibrahim"), "/stories/prophet-ibrahim");
assert.equal(getFavoriteHref("scholar", "scholar:ibn-kathir"), "/scholars/ibn-kathir");
assert.equal(getFavoriteHref("dua", "dua:morning-adhkar"), "/dua/morning-adhkar");
// Legacy URL resolution is retained, but article/video are not valid database favorite types.
assert.equal(getFavoriteHref("article", "article:verified-story"), "/library/verified-story");
assert.equal(getFavoriteHref("article", "/articles/verified-story"), "/library/verified-story");
assert.equal(getFavoriteHref("article", "article:/articles/my%20article"), "/library/my%20article");
assert.equal(getFavoriteHref("article", "/articles/%2e%2e"), "/library");
assert.equal(getFavoriteHref("article", "/articles/%ZZ"), "/library");
assert.match(readFileSync("next.config.ts", "utf8"), /source: '\/articles\/:slug', destination: '\/library\/:slug', permanent: true/);
assert.match(readFileSync("next.config.ts", "utf8"), /source: '\/en\/articles\/:slug', destination: '\/en\/library\/:slug', permanent: true/);
assert.equal(getFavoriteHref("video", "video:kids-garden"), "/videos/kids-garden");
assert.equal(getFavoriteHref("unknown", "unknown:record"), "/favorites");
assert.equal(getFavoriteHref("dua", "dua:morning adhkar"), "/dua/morning%20adhkar");

const bookmarkComponent = stripComments(readFileSync("src/features/quran/components/bookmark-button.tsx", "utf8"));
assert.match(bookmarkComponent, /itemType:\s*FavoriteItemType/);
assert.doesNotMatch(bookmarkComponent, /itemType\s*=\s*["']quran["']/);

const favoritesRouteSource = stripComments(readFileSync("src/app/api/user/favorites/route.ts", "utf8"));
assert.match(favoritesRouteSource, /result\.error === "Invalid"[\s\S]*?status: 400/, "malformed favorite IDs must map to HTTP 400");

// The list itself lives in a client view now: the shell is prerendered and the
// session is resolved in the browser, so the page only mounts this component.
const favoritesPage = stripComments(readFileSync("src/app/(ar)/favorites/page.tsx", "utf8"));
assert.match(favoritesPage, /FavoritesView/, "the favorites page must render the client view");
assert.match(favoritesPage, /force-static/, "the favorites shell must stay prerendered");

const favoritesView = stripComments(readFileSync("src/features/favorites/components/favorites-view.tsx", "utf8"));
assert.ok(favoritesView.includes("getFavoriteHref"), "the favorites view must use the tested route resolver");
// The labels may be a plain string per type or a bilingual { ar, en } pair; the guarantee is that
// every FavoriteItemType has a label, not which of the two shapes carries it.
assert.match(favoritesView, /TYPE_LABELS:\s*Record<FavoriteItemType,\s*(?:string|\{)/);
assert.match(favoritesView, /type FavoriteItemType/);
assert.doesNotMatch(favoritesView, /\b(?:article|video):\s*['"]/);

// The surah reader is retired (it redirects to the Mushaf page), so the surah
// favourite now lives in the Mushaf reader and must declare its item type there.
const mushafReader = stripComments(readFileSync("src/features/quran/components/mushaf-reader.tsx", "utf8"));
assert.ok(
  mushafReader.includes('item_type: "quran"'),
  "the Mushaf reader must pass its explicit favorite item type",
);
// The retired surah route is removed outright, so there is no page left to carry a control:
// /quran/{surah} is answered by public/_redirects before the Worker runs.
assert.ok(
  !existsSync("src/app/(ar)/quran/[surah]/page.tsx"),
  "the retired surah route must stay removed",
);

for (const [path, expectedType] of [
  ["src/app/(ar)/quran/[surah]/[ayah]/page.tsx", 'itemType="quran"'],
  ["src/app/(ar)/hadith/[book]/[id]/page.tsx", 'itemType="hadith"'],
] as const) {
  const source = readFileSync(path, "utf8");
  assert.ok(source.includes(expectedType), path + " must pass its explicit favorite item type");
}

console.log("Favorite route resolution and bookmark item-type contracts passed.");
