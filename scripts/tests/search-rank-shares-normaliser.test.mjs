import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * The rank and the match must come from the same normalised input.
 *
 * The ayah branch matches against the expanded twelve-form query and ranks against the plain one,
 * because the match decides which rows exist and the rank decides only their order. The risk is
 * not speed: it is that someone later edits one of the two expressions and the results reorder
 * quietly with every test still green. Both are built in query_terms from one normalised column,
 * and this fails if that stops being true.
 */

const migration = readFileSync(
  "supabase/migrations/20261213140000_search_rank_single_form.sql",
  "utf8",
);

// The match keeps the expansion.
assert.ok(migration.includes("wq.ors"), "the match must keep the expanded forms");
assert.ok(migration.includes("' & '"), "words must still be AND-ed in the match");
assert.ok(migration.includes("a.searchable_normalized @@ q.query"), "the ayah branch must still match against the expanded forms");

// The rank uses the plain normalised query, built from the same column.
assert.ok(
  migration.includes("plainto_tsquery('simple'::regconfig, n.normalized) AS rank_query"),
  "the rank query must be built from the same normalised column",
);
assert.ok(
  migration.includes("ts_rank_cd(a.searchable_normalized, q.rank_query) AS score"),
  "the ayah branch must rank against the single form",
);
assert.ok(migration.includes("GROUP BY n.normalized"), "both expressions must come from one grouped normalised row");

// One normaliser, one source: the query is normalised once and shared, not normalised again for
// the rank. A second call is how the two sides drift apart.
const normaliserCalls = [...migration.matchAll(/normalize_arabic_search_text/g)].length;
assert.equal(normaliserCalls, 1, "the query must be normalised once and shared, not normalised again for the rank");

console.log("Search rank and match share one normalised input.");
