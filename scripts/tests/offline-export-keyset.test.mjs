/**
 * The offline export walks every table by keyset, one page at a time, and the page is asked for by
 * an RPC because PostgREST cannot express a row comparison.
 *
 * These cases pin the request the export builds: the order and its directions, the filters as
 * structure, and the last row that continues the walk. The row comparison itself lives in
 * supabase/migrations/20261218180000_offline_export_page.sql, and the count guard in fetchAll is
 * what catches a walk that comes back short.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { pageRequest, pageSizeFor, parseFilters, parseOrder } from "../lib/offline-export-keyset.mjs";

/**
 * How many cases this file declares, and how many actually ran.
 *
 * The first version of this test imported the exporter instead of the helpers. The exporter runs on
 * import, printed «No Supabase credentials», exited zero, and the runner reported «pass 1» over five
 * cases that never executed. A test that can pass while running nothing is worse than no test, so the
 * last case asserts the count: if a future import ends the process early again, this fails instead of
 * reporting a green that proves nothing.
 */
const EXPECTED_CASES = 9;
let ran = 0;
const counted = (name, fn) => test(name, async (t) => {
  ran += 1;
  await fn(t);
});

counted("an order is read as columns and directions", () => {
  assert.deepEqual(parseOrder("order=book_id.asc,hadith_number.asc,id.asc"), [
    { column: "book_id", ascending: true },
    { column: "hadith_number", ascending: true },
    { column: "id", ascending: true },
  ]);
});

counted("a descending column keeps its direction", () => {
  assert.deepEqual(parseOrder("order=created_at.desc,id.asc"), [
    { column: "created_at", ascending: false },
    { column: "id", ascending: true },
  ]);
});

counted("an equality filter becomes a predicate", () => {
  assert.deepEqual(parseFilters(["published=eq.true"]), [
    { column: "published", op: "eq", value: "true" },
  ]);
});

counted("an is-null filter is its own operator, not an equality with the word null", () => {
  assert.deepEqual(parseFilters(["user_id=is.null"]), [{ column: "user_id", op: "is_null" }]);
});

counted("an in-list keeps every value", () => {
  assert.deepEqual(parseFilters(["prophet_id=in.(a,b,c)"]), [
    { column: "prophet_id", op: "in", value: ["a", "b", "c"] },
  ]);
});

counted("a filter the page function cannot express is refused here, not in the database", () => {
  assert.throws(() => parseFilters(["title=fts.prayer"]), /cannot translate the filter/);
});

counted("the first page carries no last row and the later ones do", () => {
  const order = parseOrder("order=book_id.asc,hadith_number.asc,id.asc");
  const first = pageRequest({ table: "hadiths", order, predicates: [], after: null, limit: 250 });
  assert.equal(first.p_after, null);
  const next = pageRequest({
    table: "hadiths",
    order,
    predicates: [{ column: "published", op: "eq", value: "true" }],
    after: { book_id: "b", hadith_number: "5526", id: "i" },
    limit: 250,
  });
  assert.deepEqual(next.p_after, { book_id: "b", hadith_number: "5526", id: "i" });
  assert.deepEqual(next.p_order, ["book_id", "hadith_number", "id"]);
  assert.deepEqual(next.p_descending, [false, false, false]);
  assert.deepEqual(next.p_filters, [{ column: "published", op: "eq", value: "true" }]);
  assert.equal(next.p_limit, 250);
});

counted("the wide tables page at 250 and everything else keeps 1,000", () => {
  for (const table of ["hadiths", "quran_ayahs", "quran_tafsir"]) {
    assert.equal(pageSizeFor(table), 250, `${table} carries thousand-character bodies, so its page is 250`);
  }
  for (const table of ["quran_audio", "quran_surahs", "hadith_books", "articles"]) {
    assert.equal(pageSizeFor(table), 1000, `${table} is narrow or small enough for a full page`);
  }
});

counted("a table nobody declared pages at the default rather than at zero", () => {
  assert.equal(pageSizeFor("a_table_added_next_month"), 1000);
});

// This case is deliberately not counted: it asserts the nine above it ran. It cannot catch a process
// that exits during import - nothing runs then, including this - which is why the module under test
// is a helpers file with no side effects, and why the exporter's own main guard matters.
test("every case in this file ran", () => {
  assert.equal(ran, EXPECTED_CASES, `expected ${EXPECTED_CASES} cases to run, ${ran} did - something ended the process early`);
});
