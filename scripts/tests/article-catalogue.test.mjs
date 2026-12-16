import assert from "node:assert/strict";
import test from "node:test";
import {
  applyCatalogueEntry,
  catalogueEntryFor,
} from "../../src/features/articles/services/article-catalogue.ts";

/**
 * The catalogue's rules, tested with values that differ from each other. A fixture whose two sides
 * are the same cannot fail, and a rule that cannot fail is not being tested.
 */
const catalogue = {
  "moved-in-the-rows": { shelf: "quran", published: true },
  "left-unshelved-by-the-rows": { shelf: null, published: true },
  "held-by-the-file": { shelf: "fiqh", published: true },
  "unpublished-in-the-rows": { shelf: "tazkiyah", published: false },
  "held-out-by-name": { shelf: "history", published: true },
};

const article = (slug, categoryId, published) => ({ slug, categoryId, published, title: slug, id: slug });

test("a shelf set in the rows replaces the one the source shipped with", () => {
  const [after] = [applyCatalogueEntry(article("moved-in-the-rows", "tazkiyah", false), catalogue, { publishedState: "file" })];
  assert.equal(after.categoryId, "quran");
});

test("an article the rows leave unshelved stays unshelved rather than keeping the source value", () => {
  const after = applyCatalogueEntry(article("left-unshelved-by-the-rows", "duas-adhkar", false), catalogue, { publishedState: "file" });
  assert.equal(after.categoryId, undefined);
  assert.equal(catalogueEntryFor(catalogue, "left-unshelved-by-the-rows").shelf, null);
});

test("a slug the catalogue has never heard of keeps what its source shipped with", () => {
  assert.equal(catalogueEntryFor(catalogue, "an-article-added-after-this-build"), undefined);
  const after = applyCatalogueEntry(article("an-article-added-after-this-build", "fiqh", false), catalogue, {
    publishedState: "database",
  });
  assert.equal(after.categoryId, "fiqh");
  assert.equal(after.published, false);
});

test("with publishedState file the row's published state does not take effect, but the shelf does", () => {
  const after = applyCatalogueEntry(article("held-by-the-file", "tazkiyah", false), catalogue, { publishedState: "file" });
  assert.equal(after.published, false, "the file still decides");
  assert.equal(after.categoryId, "fiqh", "the row's shelf is applied either way");
});

test("with publishedState database the row publishes an article its file hides", () => {
  const after = applyCatalogueEntry(article("held-by-the-file", "tazkiyah", false), catalogue, { publishedState: "database" });
  assert.equal(after.published, true);
});

test("with publishedState database the row unpublishes an article its file publishes", () => {
  const after = applyCatalogueEntry(article("unpublished-in-the-rows", "tazkiyah", true), catalogue, { publishedState: "database" });
  assert.equal(after.published, false);
});

test("a hold withholds an exported row too, where no file is left to hold it", () => {
  const held = new Set(["held-out-by-name"]);
  const exported = { slug: "held-out-by-name", categoryId: "history", published: true, title: "t", id: "i" };
  const after = applyCatalogueEntry(exported, catalogue, { publishedState: "file", holds: held });
  assert.equal(after.published, false, "the file decides everywhere except where a hold says otherwise");
});

test("a hold withholds an article the row publishes, and never publishes one it does not", () => {
  const held = new Set(["held-out-by-name"]);
  const withheld = applyCatalogueEntry(article("held-out-by-name", "history", false), catalogue, {
    publishedState: "database",
    holds: held,
  });
  assert.equal(withheld.published, false);

  const notHeld = applyCatalogueEntry(article("held-by-the-file", "tazkiyah", false), catalogue, {
    publishedState: "database",
    holds: held,
  });
  assert.equal(notHeld.published, true, "a hold on another slug changes nothing");
});

test("an article already matching the catalogue is returned untouched", () => {
  const before = article("moved-in-the-rows", "quran", false);
  const after = applyCatalogueEntry(before, catalogue, { publishedState: "file" });
  assert.equal(after, before);
});
