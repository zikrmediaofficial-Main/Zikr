/**
 * The offline export walks every table by keyset, so the predicate has to be exactly right.
 *
 * It used to page with LIMIT/OFFSET, which is O(offset) per page: the walk got slower the deeper it
 * went and died at offset 20000 on hadiths with a statement timeout. Keyset costs the same at any
 * depth - and has one failure mode OFFSET does not, because a predicate that is subtly wrong skips
 * rows silently. These cases pin the predicate's shape; the count guard in fetchAll is what catches
 * a wrong predicate against a real table.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { filterValue, keysetPredicate, pageSizeFor, parseOrder } from "../lib/offline-export-keyset.mjs";

/**
 * How many cases this file declares, and how many actually ran.
 *
 * The first version of this test imported the exporter instead of the helpers. The exporter runs on
 * import, printed «No Supabase credentials», exited zero, and the runner reported «pass 1» over five
 * cases that never executed. A test that can pass while running nothing is worse than no test, so the
 * last case asserts the count: if a future import ends the process early again, this fails instead of
 * reporting a green that proves nothing.
 */
const EXPECTED_CASES = 7;
let ran = 0;
const counted = (name, fn) => test(name, async (t) => {
  ran += 1;
  return fn(t);
});

counted("an order declaration becomes its columns and directions", () => {
  assert.deepEqual(parseOrder("order=book_id.asc,hadith_number.asc,id.asc"), [
    { column: "book_id", ascending: true },
    { column: "hadith_number", ascending: true },
    { column: "id", ascending: true },
  ]);
  assert.deepEqual(parseOrder("order=created_at.desc,id.asc"), [
    { column: "created_at", ascending: false },
    { column: "id", ascending: true },
  ]);
});

counted("numbers and booleans are bare, everything else is quoted", () => {
  assert.equal(filterValue(42), "42");
  assert.equal(filterValue(0), "0");
  assert.equal(filterValue(true), "true");
  assert.equal(filterValue("bukhari"), '"bukhari"');
  assert.equal(filterValue("2026-12-18T00:00:00Z"), '"2026-12-18T00:00:00Z"');
  assert.equal(filterValue('a"b'), '"a\\"b"');
  assert.equal(filterValue(null), "null");
});

counted("the predicate continues after the last row, in the declared order", () => {
  const order = parseOrder("order=book_id.asc,hadith_number.asc,id.asc");
  const predicate = keysetPredicate(order, { book_id: 1, hadith_number: 2, id: "abc" });
  assert.equal(
    predicate,
    'or=(book_id.gt.1,and(book_id.eq.1,hadith_number.gt.2),and(book_id.eq.1,hadith_number.eq.2,id.gt."abc"))',
  );
});

counted("a descending column compares the other way, and the later columns stay ascending", () => {
  const order = parseOrder("order=created_at.desc,id.asc");
  const predicate = keysetPredicate(order, { created_at: "2026-12-18T00:00:00Z", id: "abc" });
  assert.equal(
    predicate,
    'or=(created_at.lt."2026-12-18T00:00:00Z",and(created_at.eq."2026-12-18T00:00:00Z",id.gt."abc"))',
  );
});

counted("a single-column order is one comparison, not a nested and()", () => {
  const predicate = keysetPredicate(parseOrder("order=id.asc"), { id: 7 });
  assert.equal(predicate, "or=(id.gt.7)");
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

// This case is deliberately not counted: it asserts the seven above it ran. It cannot catch a process
// that exits during import - nothing runs then, including this - which is why the module under test
// is a helpers file with no side effects, and why the exporter's own main guard matters.
test("every case in this file ran", () => {
  assert.equal(ran, EXPECTED_CASES, `expected ${EXPECTED_CASES} cases to run, ${ran} did - something ended the process early`);
});
