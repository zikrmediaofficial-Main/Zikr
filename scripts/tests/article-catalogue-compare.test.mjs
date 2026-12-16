import assert from "node:assert/strict";
import test from "node:test";
import { compareCatalogueToDatabase } from "../lib/article-catalogue-compare.mjs";

const database = { published: 5, byShelf: { tazkiyah: 3, fiqh: 1 }, unshelved: 1 };
const catalogue = { published: 5, byShelf: { tazkiyah: 3, fiqh: 1 }, unshelved: 1 };

test("equal counts produce no problems", () => {
  assert.deepEqual(compareCatalogueToDatabase(database, catalogue), []);
});

test("a catalogue one article short fails, naming both counts", () => {
  const problems = compareCatalogueToDatabase(database, { ...catalogue, published: 4 });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /the database counts 5, the catalogue holds 4/);
});

test("a shelf that moved fails, and the total alone would not have caught it", () => {
  const problems = compareCatalogueToDatabase(database, {
    published: 5,
    byShelf: { tazkiyah: 2, fiqh: 2 },
    unshelved: 1,
  });
  assert.equal(problems.length, 2);
  assert.match(problems.join("\n"), /shelf fiqh: the database counts 1, the catalogue holds 2/);
  assert.match(problems.join("\n"), /shelf tazkiyah: the database counts 3, the catalogue holds 2/);
});

test("a shelf present on only one side fails in both directions", () => {
  const problems = compareCatalogueToDatabase(
    { published: 4, byShelf: { tazkiyah: 2, hadith: 1 }, unshelved: 1 },
    { published: 4, byShelf: { tazkiyah: 2, usrah: 1 }, unshelved: 1 },
  );
  const text = problems.join("\n");
  assert.match(text, /shelf hadith: the database counts 1, the catalogue holds 0/);
  assert.match(text, /shelf usrah: the database counts 0, the catalogue holds 1/);
});

test("a count that is not a number fails instead of comparing as zero", () => {
  const problems = compareCatalogueToDatabase(database, { published: null, byShelf: {}, unshelved: 0 });
  assert.match(problems.join("\n"), /catalogue: the published count is not a number/);
});

test("a database whose own counts do not add up fails, so the comparison cannot pass on a bad instrument", () => {
  const problems = compareCatalogueToDatabase(
    { published: 9, byShelf: { tazkiyah: 3, fiqh: 1 }, unshelved: 1 },
    { published: 9, byShelf: { tazkiyah: 3, fiqh: 1 }, unshelved: 1 },
  );
  assert.match(problems.join("\n"), /the database's own counts do not add up: 9 published in total, but 5/);
});
