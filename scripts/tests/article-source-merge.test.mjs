import assert from "node:assert/strict";
import test from "node:test";
import { mergeArticleSources } from "../../src/lib/content/article-source-merge.ts";

const file = (slug, published) => ({ slug, published, origin: "file" });
const row = (slug, published) => ({ slug, published, origin: "database" });

test("a row replaces the file with the same slug", () => {
  const { merged, overridden } = mergeArticleSources([file("a", false)], [row("a", true)]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].origin, "database");
  assert.deepEqual(overridden, ["a"]);
});

test("a file the rows do not cover is kept and named, not dropped", () => {
  const { merged, fileOnly } = mergeArticleSources([file("kept", true), file("a", true)], [row("a", true)]);
  assert.deepEqual(merged.map((m) => m.slug).sort(), ["a", "kept"]);
  assert.deepEqual(fileOnly, ["kept"]);
});

test("a row with no file is added, which is how a row-only article becomes renderable", () => {
  const { merged, fileOnly } = mergeArticleSources([], [row("only-in-rows", true)]);
  assert.deepEqual(merged.map((m) => m.slug), ["only-in-rows"]);
  assert.deepEqual(fileOnly, []);
});

test("the same slug twice in the rows keeps the last one and does not duplicate the article", () => {
  const { merged } = mergeArticleSources([file("a", false)], [row("a", false), row("a", true)]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].published, true);
});
