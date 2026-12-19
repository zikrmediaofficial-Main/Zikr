/**
 * A migration that exists and is not in the apply list is invisible.
 *
 * On 2026-12-18 the hadith index apply workflow was dispatched for
 * 20261218160000_hadiths_published_export_order_index.sql and finished GREEN with
 * "migrations applied inside one transaction each" - having applied the three files typed into
 * its own MIGRATIONS list and never the one that was asked for. The list is hardcoded, and
 * nothing compared it to the directory, so the gap looked exactly like success.
 *
 * This is that comparison, scoped to what the workflow claims to manage: every migration whose
 * name says it is a hadith index must appear in that workflow's list, or be named in the skip
 * list below with the reason it is not applied there.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const WORKFLOW = ".github/workflows/apply-hadith-index-migrations.yml";
const MIGRATIONS_DIR = "supabase/migrations";

/**
 * Files in the directory that match the scope but are deliberately applied elsewhere, each with
 * the reason. A deliberate omission has a reason; a forgotten one has this test.
 */
const APPLIED_ELSEWHERE = new Map([
  [
    "20261218070000_hadiths_text_ar_trigram_index.sql",
    "applied by the search-index work; it was verified live on 2026-12-18 and re-applying it through this workflow would run a second index build against the same table",
  ],
  [
    "20261219040000_hadiths_trigram_indexes_cover_the_search.sql",
    "applied by .github/workflows/apply-supabase-migration.yml on 2026-12-19 and verified in pg_index, not by this workflow: its four statements are CONCURRENTLY builds, which cannot run inside the transaction this workflow wraps each file in. Applied state on production: hadiths_text_ar_trgm_full_idx, hadiths_grade_ar_trgm_idx and hadiths_searchable_normalized_full_idx all indisvalid, and both partial predecessors dropped.",
  ],
  [
    "20261212113000_hadiths_book_sort_index_without_partial_predicate.sql",
    "not idempotent: it creates hadiths_book_sort_number_idx with no `if not exists`, so a second run through this workflow fails on an index that is already there. The index it creates is asserted live by the workflow's explain step instead.",
  ],
]);

const workflow = readFileSync(WORKFLOW, "utf8");
const listed = new Set(
  [...workflow.matchAll(/supabase\/migrations\/([A-Za-z0-9_.-]+\.sql)/g)].map((match) => match[1]),
);

assert.ok(listed.size > 0, "the workflow must list migrations at all");

// Every listed path must exist, so a typo cannot make a real migration look applied.
for (const file of listed) {
  assert.doesNotThrow(
    () => readFileSync(`${MIGRATIONS_DIR}/${file}`, "utf8"),
    `listed but missing on disk: ${file}`,
  );
}

// The scope: a migration whose name says it is a hadith index.
const HADITH_INDEX = /hadiths?_.*index.*\.sql$/;
const inScope = readdirSync(MIGRATIONS_DIR).filter((file) => HADITH_INDEX.test(file));
assert.ok(inScope.length >= 5, "the scope should find the hadith index migrations that exist");

const uncovered = inScope.filter((file) => !listed.has(file) && !APPLIED_ELSEWHERE.has(file));
assert.deepEqual(
  uncovered,
  [],
  "hadith index migrations that exist and are in no apply list:\n" + uncovered.join("\n"),
);

// And the specific file whose absence made a green run a lie on 2026-12-18.
assert.ok(
  listed.has("20261218160000_hadiths_published_export_order_index.sql"),
  "the export-order index must be in the list: it exists in main and was not applied",
);

console.log(
  `migration-apply-list: ok — ${listed.size} listed, ${inScope.length} hadith index migrations in scope, ${APPLIED_ELSEWHERE.size} applied elsewhere with a reason`,
);
