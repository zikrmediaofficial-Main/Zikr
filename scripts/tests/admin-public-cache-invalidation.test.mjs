import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");

// The public and admin Workers must write the same D1 version row. Without this binding,
// the admin UI could commit an unpublish while every public Worker continued serving old pages.
const publicWrangler = read("wrangler.jsonc");
const adminWrangler = read("wrangler.admin.jsonc");
const d1Binding = /"binding"\s*:\s*"DB"[\s\S]*?"database_id"\s*:\s*"([^"]+)"/;
const publicD1Id = d1Binding.exec(publicWrangler)?.[1];
const adminD1Id = d1Binding.exec(adminWrangler)?.[1];
assert.ok(publicD1Id, "public Worker declares the shared DB binding");
assert.equal(adminD1Id, publicD1Id, "admin Worker binds the exact same D1 database");

// The one shared helper must call the tested D1 version writer, not a different cache token.
const server = read("src/lib/supabase/server.ts");
assert.match(server, /export async function bumpPublicContentCacheVersion\(reason: string\): Promise<boolean>/);
assert.match(server, /await bumpD1CacheVersion\(env,/);
assert.match(server, /public content invalidation failed after/);

// Every direct admin mutation of a cached public table retires the shared D1 version after its write.
const contentActions = read("src/app/(ar)/admin/content-actions.ts");
assert.ok(contentActions.indexOf("await toggleManagedContent(table, id, next, updatedAt)") < contentActions.indexOf("await bumpPublicContentCacheVersion("), "article/story publish change bumps only after the write");
assert.ok(contentActions.indexOf("await deleteManagedContent(table, id, updatedAt)") < contentActions.lastIndexOf("await bumpPublicContentCacheVersion("), "article/story delete bumps only after the write");

const editorial = read("src/app/(ar)/admin/editorial-actions.ts");
assert.ok((editorial.match(/await bumpPublicContentCacheVersion\(/g) ?? []).length >= 3, "editorial review, publish and unpublish each retire the cache");

const sources = read("src/app/(ar)/admin/sources/actions.ts");
assert.match(sources, /await supabaseServerAdminRequest\([\s\S]*?content_sources[\s\S]*?\);[\s\S]*?await bumpPublicContentCacheVersion\(/, "source verification changes and any resulting withdrawals retire library rows");

const occasions = read("src/app/(ar)/admin/occasions/actions.ts");
assert.ok((occasions.match(/await bumpPublicContentCacheVersion\(/g) ?? []).length >= 2, "occasion publish and announced-date edits retire the catalogue");
const reminders = read("src/app/(ar)/admin/occasions/reminder-actions.ts");
assert.ok((reminders.match(/await bumpPublicContentCacheVersion\(/g) ?? []).length >= 2, "reminder toggle and enable-all retire nested occasion responses");

const knowledge = read("src/app/(ar)/admin/knowledge/actions.ts");
assert.ok((knowledge.match(/await bumpPublicContentCacheVersion\(/g) ?? []).length >= 2, "scholar and hadith edits retire their public catalogues");

for (const [path, label] of [
  ["src/features/admin/services/battles.ts", "battle"],
  ["src/features/admin/services/prophets.ts", "prophet"],
]) {
  const source = read(path);
  assert.ok((source.match(/await bumpPublicContentCacheVersion\(/g) ?? []).length >= 2, label + " metadata and publication changes retire the public catalogue");
}

const categories = read("src/app/(ar)/admin/categories/actions.ts");
assert.ok((categories.match(/await bumpPublicContentCacheVersion\\(/g) ?? []).length >= 2, "article/dua category creation and visibility changes retire their cached catalogues");

const videoPurge = read("src/app/api/admin/video-purge/route.ts");
assert.ok(videoPurge.indexOf("await bumpPublicContentCacheVersion(") > videoPurge.indexOf('"/rest/v1/videos?id=eq."'), "video purge retires cached public slugs only after catalog rows change");

// Search queries and relation lookups are high-cardinality; the D1 contract test separately proves
// searchable_normalized and content_relations stay outside the public cache allowlist.
console.log("Admin public-content cache invalidation contract passed.");
