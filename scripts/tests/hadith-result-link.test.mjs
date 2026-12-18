import assert from "node:assert/strict";
import test from "node:test";
import { hadithResultHref } from "../../src/features/search/services/hadith-result-link.ts";

test("a result that knows its collection links to the hadith itself", () => {
  assert.equal(hadithResultHref({ number: 1, bookSlug: "bukhari" }), "/hadith/bukhari/1");
  assert.equal(hadithResultHref({ number: 6000, bookSlug: "muslim" }), "/hadith/muslim/6000");
});

test("a result with no collection gets no link at all", () => {
  // It used to fall back to "/hadith". The index is a wrong destination that looks right: the
  // reader clicks a hadith and lands on a list of books, with nothing to tell them it failed.
  // An unlinked row is an honest gap and it is visible.
  assert.equal(hadithResultHref({ number: 12 }), undefined);
  assert.equal(hadithResultHref({ number: 12, bookSlug: "   " }), undefined);
  assert.equal(hadithResultHref({ number: Number.NaN, bookSlug: "bukhari" }), undefined);
  assert.equal(hadithResultHref({ number: 0, bookSlug: "bukhari" }), undefined);
});
