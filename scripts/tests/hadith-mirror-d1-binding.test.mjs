import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const mirror = readFileSync("src/lib/hadith-mirror-d1.ts", "utf8");
const wrangler = readFileSync("wrangler.jsonc", "utf8");

// The public Worker exposes the consolidated D1 resource only as env.DB.
// A stale CACHE_DB lookup silently disabled all 36k-row indexed mirror reads and
// sent Supabase-restricted requests into the 38.5 MB offline snapshot parser.
assert.match(mirror, /const binding = \(env as \{ DB\?: D1Binding \}\)\.DB/);
assert.doesNotMatch(mirror, /CACHE_DB/);
assert.match(wrangler, /"binding":\s*"DB"[\s\S]*"database_name":\s*"zikr-queue"/);

// Keep the exact mirror's tables and its read API aligned with the consolidated D1 resource.
assert.match(mirror, /from hadith_mirror_rows where book_slug = \?1 and hadith_number = \?2/);
assert.match(mirror, /from hadith_mirror_books order by slug asc/);
assert.match(mirror, /export const HADITH_MIRROR_SCHEMA/);

console.log("hadith-mirror-d1-binding: all indexed mirror readers use the canonical DB binding");
