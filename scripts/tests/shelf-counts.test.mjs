import assert from "node:assert/strict";
import test from "node:test";
import { articlesOnShelf, countArticlesPerShelf, isOnShelf } from "../../src/features/articles/services/shelf-counts.ts";

const shelves = [
  { id: "a28d9b3b-f9bd-4801-aa14-01a564cc1b54", slug: "tazkiyah" },
  { id: "1a551c16-fa1a-44e5-81c7-bee2d10e56e1", slug: "quran" },
  { id: "5a972563-1b2f-49e1-9d43-b52cc51a7bad", slug: "duas-adhkar" },
];
const counts = (articles) => Object.fromEntries([...countArticlesPerShelf(articles, shelves)].map(([id, n]) => [shelves.find((s) => s.id === id).slug, n]));

test("a static catalogue that carries slugs counts exactly like a database that carries ids", () => {
  const fromFiles = [{ categoryId: "tazkiyah" }, { categoryId: "tazkiyah" }, { categoryId: "quran" }];
  const fromDatabase = [{ categoryId: shelves[0].id }, { categoryId: shelves[0].id }, { categoryId: shelves[1].id }];
  assert.deepEqual(counts(fromFiles), { tazkiyah: 2, quran: 1, "duas-adhkar": 0 });
  assert.deepEqual(counts(fromDatabase), counts(fromFiles));
});

test("an article on no shelf counts on no chip, and a shelf with no articles still reports zero", () => {
  assert.deepEqual(counts([{ categoryId: null }, {}, { categoryId: "unknown-slug" }]), { tazkiyah: 0, quran: 0, "duas-adhkar": 0 });
  assert.equal(isOnShelf({ categoryId: "Tazkiyah" }, shelves[0]), false);
});

test("the chip total equals the number of rendered articles that carry a known shelf", () => {
  const articles = [{ categoryId: "tazkiyah" }, { categoryId: "quran" }, { categoryId: null }, { categoryId: "removed-shelf" }];
  const total = [...countArticlesPerShelf(articles, shelves).values()].reduce((a, b) => a + b, 0);
  assert.equal(total, 2);
});

test("the shelf page's list and the chip's number are the same array", () => {
  // Different shelves hold different numbers on purpose: a fixture where every shelf held the same
  // count could not tell a per-shelf lookup from a total, so the assertion would pass while broken.
  const articles = [
    { slug: "one", categoryId: "tazkiyah" },
    { slug: "two", categoryId: "tazkiyah" },
    { slug: "three", categoryId: "quran" },
    { slug: "four", categoryId: null },
  ];
  const counts = countArticlesPerShelf(articles, shelves);
  for (const shelf of shelves) {
    assert.equal(articlesOnShelf(articles, shelf).length, counts.get(shelf.id), `${shelf.slug}: the list must be the count`);
  }
  assert.deepEqual(articlesOnShelf(articles, shelves[0]).map((a) => a.slug), ["one", "two"]);
  assert.deepEqual(articlesOnShelf(articles, shelves[2]), []);
});
