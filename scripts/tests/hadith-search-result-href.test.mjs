/**
 * A hadith search result has to resolve to the hadith, not to the index.
 *
 * This is the guard #646 did not have. It tested `hadithResultHref` on a hand-built object, which
 * passed while the product was still broken: the collection arrives nested on the row
 * (`hadith_books(slug)`), no call site passed it as an argument, and nothing read the nested copy.
 * Every result therefore had no collection, and `hadithResultHref` sent every one to "/hadith" -
 * the index. The fix was correct and inert, and its test could not tell.
 *
 * These cases start from the shape the database actually returns.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  hadithResultHref,
  hadithRowCollectionSlug,
} from "../../src/features/search/services/hadith-result-link.ts";

/** A row as PostgREST returns it for `select=hadith_number,...,hadith_books(slug)`. */
const row = (overrides = {}) => ({
  hadith_number: "1",
  hadith_books: { slug: "bukhari" },
  ...overrides,
});

test("a row from the database resolves to its own hadith", () => {
  assert.equal(hadithResultHref({ number: 1, bookSlug: hadithRowCollectionSlug(row()) }), "/hadith/bukhari/1");
  assert.equal(
    hadithResultHref({ number: 7324, bookSlug: hadithRowCollectionSlug(row({ hadith_number: "7324" })) }),
    "/hadith/bukhari/7324",
  );
});

test("the nested collection survives Array.prototype.map handing in the index", () => {
  // Every call site uses `.map(mapDbHadith)`, and map passes the index as argument two. A row
  // that carries its collection only nested has to come through that unharmed.
  const rows = [row(), row({ hadith_number: "2", hadith_books: { slug: "muslim" } })];
  const slugs = rows.map((entry, index) => hadithRowCollectionSlug(entry, index));
  assert.deepEqual(slugs, ["bukhari", "muslim"]);
  assert.deepEqual(
    slugs.map((slug, index) => hadithResultHref({ number: Number(rows[index].hadith_number), bookSlug: slug })),
    ["/hadith/bukhari/1", "/hadith/muslim/2"],
  );
});

test("an explicit collection wins, and a row with none stays honest", () => {
  assert.equal(hadithRowCollectionSlug(row(), "muslim"), "muslim");
  assert.equal(hadithRowCollectionSlug(row({ hadith_books: null })), undefined);
  assert.equal(hadithRowCollectionSlug(row({ hadith_books: { slug: "   " } })), undefined);
  assert.equal(hadithRowCollectionSlug({}, 3), undefined, "an array index is not a slug");
  assert.equal(hadithResultHref({ number: 1, bookSlug: hadithRowCollectionSlug(row({ hadith_books: null })) }), "/hadith");
});

test("the mapping still asks for the collection", () => {
  // The wiring, not the helper. Without this, a change to mapDbHadith can drop the collection
  // again and every case above still passes - which is exactly how the first fix stayed inert.
  const service = readFileSync("src/features/hadith/services/hadith.ts", "utf8");
  const mapping = service.slice(service.indexOf("function mapDbHadith"), service.indexOf("async function getOfflineHadithBooks"));
  assert.match(mapping, /hadithRowCollectionSlug\(hadith, bookSlug\)/, "mapDbHadith must resolve the collection from the row");
});
