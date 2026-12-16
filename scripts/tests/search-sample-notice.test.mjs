import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

const view = read("src/features/search/components/search-view.tsx");
const service = read("src/features/search/services/search.ts");
const page = read("src/app/(ar)/search/page.tsx");

// The notice exists in both languages. A locale that loses it ships an English page that shows a
// sample as if it were the whole answer.
assert.match(view, /sampled: \(count: number\) =>/, "the Arabic sample line is missing");
assert.equal(
  (view.match(/sampled: \(count: number\) =>/g) ?? []).length,
  2,
  "the sample line must exist in both locales",
);

// It renders only when the cap bit. A line that shows on every search stops being read, and a
// line that never shows is the defect this exists to fix.
assert.match(
  view,
  /capped \? copy\.sampled\(results\.length\) : copy\.results\(results\.length\)/,
  "the count line must choose the sample line from the capped flag",
);

// It must not claim a total. The only count the function can give is a lower bound, and a number
// a reader takes for the whole truth is worse than no number.
for (const phrase of ["من أصل", "of 500", "total matches", "إجمالي"]) {
  assert.ok(!view.includes(phrase), `the sample line must not imply a total (found ${phrase})`);
}

// The page passes the flag, and the service reads it from the rows the function returned.
assert.match(page, /capped=\{capped\}/, "the page must pass the capped flag to the view");
assert.match(service, /export async function searchPage/, "searchPage must exist");
assert.match(
  service,
  /\(row as Record<string, unknown>\)\.capped === true/,
  "the flag must be read from the RPC rows",
);
assert.match(
  service,
  /export async function globalSearch[\s\S]*?searchPage\(query(?:, locale)?\)\)\.results/,
  "globalSearch must delegate to searchPage so the API and the page answer the same way",
);

// The migration adds the column by replacing the function: CREATE OR REPLACE cannot change a
// return type, and a migration that tried would fail at apply time rather than in review.
const migrations = readdirSync(new URL("../../supabase/migrations/", import.meta.url))
  .filter((name) => name.includes("capped_flag"))
  .sort();
assert.equal(migrations.length, 1, "expected exactly one capped-flag migration");
const migration = read(`supabase/migrations/${migrations[0]}`);
assert.match(migration, /capped boolean/, "the return type must carry the flag");
assert.match(migration, /DROP FUNCTION IF EXISTS public\.search_public_content/, "a return type change needs a drop");
assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.search_public_content/, "a dropped function loses its grants");
assert.match(migration, /LIMIT 57/, "the cap must ask for one row past the sample size");
assert.match(migration, /bool_or\(per_book >= 57\)/, "the flag must come from the per-book counts");

console.log("search-sample-notice tests passed");
