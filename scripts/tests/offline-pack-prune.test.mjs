import assert from "node:assert/strict";
import { test } from "node:test";

import {
  PACK_FILES,
  RETIRED_DATASET_FILES,
  planPackPrune,
} from "../lib/offline-pack-prune.mjs";

const declaredPaths = [
  "/offline-content/v1/hadith_books.json",
  "/offline-content/v1/ayahs.json",
];

test("a declared pack file survives the prune even though no dataset carries it", () => {
  const { remove, keep } = planPackPrune({
    files: ["manifest.json", "kids_level_catalog.json", "ayahs.json"],
    declaredPaths,
    previousPaths: [],
  });
  assert.deepEqual(remove, []);
  assert.deepEqual(keep, ["kids_level_catalog.json"]);
});

test("the generated search index survives, which is the file the first prune deleted", () => {
  // The defect this exists for: article-search-index.json is written by a build step and read by the
  // app, so "no dataset declares it" was never the same question as "the pack does not need it".
  // The prune deleted it, the snapshot branch lost it, and scripts/tests/article-search-index-parity
  // failed on the missing file instead of the export noticing what it had done.
  const { remove, keep } = planPackPrune({
    files: ["manifest.json", "article-search-index.json", "ayahs.json"],
    declaredPaths,
    previousPaths: [],
  });
  assert.deepEqual(remove, []);
  assert.deepEqual(keep, ["article-search-index.json"]);
});

test("an undeclared file stops the prune instead of being deleted", () => {
  assert.throws(
    () =>
      planPackPrune({
        files: ["manifest.json", "someone-elses-file.json"],
        declaredPaths,
        previousPaths: [],
      }),
    /someone-elses-file\.json, which is neither a dataset in this manifest nor a declared pack file/,
    "the prune must refuse a file it cannot place, and name it",
  );
});

test("a retired dataset is removed, and so is a path the previous manifest declared", () => {
  const { remove } = planPackPrune({
    files: ["manifest.json", "hadith.json", "ayahs.json"],
    declaredPaths,
    previousPaths: ["/offline-content/v1/tafsir.json"],
  });
  assert.deepEqual(
    remove.sort(),
    ["/offline-content/v1/hadith.json", "/offline-content/v1/tafsir.json"].sort(),
    "a retired dataset and a dropped dataset both go; nothing else does",
  );
});

test("every declared pack file says where it comes from and whether the repository carries it", () => {
  for (const [file, declaration] of Object.entries(PACK_FILES)) {
    assert.ok(
      typeof declaration.generatedBy === "string" && declaration.generatedBy.length > 0,
      `${file} must name the script that writes it; a bare name is how the next one gets missed`,
    );
    // "May live in this directory" and "is carried in the repository" are different questions. The
    // sitemap artefact answers yes then no, and the refresh's restore step reads this field so the
    // difference does not fail it.
    assert.equal(
      typeof declaration.carriedInRepository,
      "boolean",
      `${file} must say whether the repository carries it, because the restore step cannot restore what main does not have`,
    );
  }
  assert.ok(RETIRED_DATASET_FILES.includes("hadith.json"));
});

test("a file the repository does not carry is still kept by the prune", () => {
  const { keep } = planPackPrune({
    files: ["manifest.json", "sitemap-entries.json", "ayahs.json"],
    declaredPaths,
    previousPaths: [],
  });
  assert.deepEqual(keep, ["sitemap-entries.json"], "the sitemap artefact lives in the pack directory and must not be pruned");
  // The prune keeps a declared file whatever the repository carries, and that is the property here.
  // This used to assert the sitemap artefact's carriedInRepository was false, which froze a fact about
  // one file on one day: the artefact was baked and never committed then, and #1291 committed it as the
  // short-bake baseline. The flag follows the file, so pinning its value here made a correct change look
  // like a regression. What the restore step needs is that the field exists and is a boolean, which the
  // test above already asserts for every declaration.
  assert.equal(typeof PACK_FILES["sitemap-entries.json"].carriedInRepository, "boolean");
});
