import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * The query-side clitic expansion, checked in both directions.
 *
 * Arabic proclitics are written onto the word and the search columns are exact-lexeme
 * tsvectors, so a bare-word query missed every prefixed form: ayah 2:153 stores «بالصبر»
 * and a query for «الصبر» returned zero Quran rows. The migration expands each query word
 * into the forms the corpus can carry it in.
 *
 * Two ways this can be wrong, so two assertions:
 *   - dropped: the expansion disappears and the Quran goes quiet again;
 *   - too loose: short words get expanded, and «له» starts matching «الله».
 *
 * Measured on the live table without the guard: «له» matched 253 ayahs bare and 1888 with a
 * naive expansion. The threshold below is what prevents that, so it is asserted rather than
 * described.
 */

const migration = readFileSync(
  "supabase/migrations/20261217090000_search_public_content_quran_branch_cap.sql",
  "utf8",
);

// Fails when the expansion is dropped.
assert.match(migration, /'ال' \|\| w\.word/, "the expansion must add the article to a bare word");
assert.match(migration, /'ب' \|\| w\.word/, "the expansion must add the prepositional prefixes");
assert.match(migration, /'لل' \|\| substr\(w\.word, 3\)/, "the expansion must handle the assimilated lam on a word that already carries the article");
assert.match(migration, /string_agg\(DISTINCT \(plainto_tsquery/, "the forms must be OR-ed into one tsquery");
assert.match(migration, /string_agg\('\(' \|\| wq\.ors \|\| '\)', ' & '\)/, "words must still be AND-ed with each other");

// Fails when it is too loose: the length guard is what stops «له» from matching «الله».
assert.match(
  migration,
  /WHEN char_length\(w\.word\) < 3 THEN ARRAY\[w\.word\]/,
  "words shorter than three letters must not be expanded; «له» plus the article is «الله»",
);

// Query-side only: a rebuild of the column, or a change to the shared normaliser, would move
// ranking across every indexed table and the database is at its disk ceiling.
//
// These two are scoped to the function body, not to the whole file. The file this reads is the
// migration that defines the function today, and it also carries its own table work and its own
// measurements in its header; neither is the expansion. The claim being asserted is about what the
// expansion does, so the assertion is about the body.
const body = migration.slice(migration.indexOf("AS $function$"), migration.lastIndexOf("$function$"));
assert.ok(body.length > 0, "the migration must define the function body");
assert.doesNotMatch(body, /ALTER TABLE/i, "this fix must not rebuild or alter an indexed table");
assert.doesNotMatch(body, /FUNCTION private\.normalize_arabic_search_text/i, "this fix must not replace the shared normaliser");

console.log("Search clitic expansion: present, guarded, and query-side only.");
