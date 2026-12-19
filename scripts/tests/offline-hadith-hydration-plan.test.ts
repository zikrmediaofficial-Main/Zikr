/**
 * The decision the split turns on: which files a manifest asks to be hydrated, and which shape it
 * is in. Written as a test of the plan rather than of IndexedDB, because the repository has no
 * IndexedDB harness - and the decision is where the two defects lived: a pack judged against a
 * fixed list of stores (so a split pack reported itself broken forever), and a legacy bare hadith
 * entry taking the per-book path (so the sweep deleted the eight books it had just written).
 */
import assert from "node:assert/strict";
import test from "node:test";

import { planHadithHydration } from "../../src/lib/offline-hadith-plan";

const definition = (count: number) => ({ path: `/offline-content/v1/hadith/${count}.json`, count });

test("a split manifest plans nine books and no legacy entry", () => {
  const plan = planHadithHydration({
    datasets: {
      hadith_books: { path: "/offline-content/v1/hadith_books.json", count: 9 },
      hadith_bukhari: definition(7539),
      hadith_muslim: definition(7442),
      hadith_nasai: definition(5661),
    },
  });
  assert.equal(plan.legacy, undefined);
  assert.deepEqual(plan.books.map(([name]) => name), ["hadith_bukhari", "hadith_muslim", "hadith_nasai"]);
  // hadith_books is a catalogue of books, not a book: if it were treated as one, the sweep would
  // try to keep a book_id that no hadith row carries.
  assert.ok(!plan.books.some(([name]) => name === "hadith_books"));
});

test("a legacy manifest plans the whole-corpus entry and no books", () => {
  const plan = planHadithHydration({ datasets: { hadith: { path: "/offline-content/v1/hadith.json", count: 36296 } } });
  assert.equal(plan.legacy?.count, 36296);
  assert.deepEqual(plan.books, []);
});

test("a manifest carrying both shapes is refused rather than resolved", () => {
  assert.throws(
    () => planHadithHydration({
      datasets: {
        hadith: { path: "/offline-content/v1/hadith.json", count: 36296 },
        hadith_bukhari: definition(7539),
      },
    }),
    /both a bare hadith entry and per-book/,
  );
});
