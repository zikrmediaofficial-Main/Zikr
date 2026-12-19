/**
 * English fields hold English, in the source and in the artifact that ships.
 *
 * The failure this guards against happened twice over. Thirteen content files carried the Arabic
 * summary in `summary_en`, so the English card grid showed an English title above an Arabic
 * sentence; the field looked filled, so a count of empty fields called the page done. And the page
 * does not read content/articles at all: it reads public/content-bundles/article-files.json, so
 * fixing the source changed nothing on screen until the bundle was rebuilt.
 *
 * Hence two assertions with different messages. The source one names the file and the field, which
 * is what a person needs to fix it. The artifact one fails if anything Arabic reaches the render,
 * whatever the source says.
 *
 * `content_en` is not asserted here: 31 articles carry Arabic bodies, some of them fragments rather
 * than the whole article, and writing those is a separate piece of work with its own review.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { buildContentBundles } from "../build-content-bundles.mjs";

const ARABIC_LETTER = /[\u0621-\u064A]/;
const ENGLISH_FIELDS = ["title_en", "summary_en"] as const;

function offenders(rows: Array<Record<string, unknown>>, label: string): string[] {
  const found: string[] = [];
  for (const row of rows) {
    for (const field of ENGLISH_FIELDS) {
      const value = row[field];
      if (typeof value === "string" && ARABIC_LETTER.test(value)) {
        found.push(`${label}: ${String(row.slug ?? row.id)} ${field}`);
      }
    }
  }
  return found;
}

const source: Array<Record<string, unknown>> = [];
for (const file of readdirSync("content/articles")) {
  if (!file.endsWith(".json")) continue;
  source.push(JSON.parse(readFileSync(`content/articles/${file}`, "utf8")) as Record<string, unknown>);
}

// Built here rather than read from public/content-bundles/article-files.json: that file is a
// prebuild artefact and is not in git, so a fresh clone has no copy and this test died on ENOENT
// with a stack trace that reads like a code defect. Building it in memory writes nothing, and the
// assertion still asks the question it was written for - does anything Arabic reach the bundle
// that renders on the English tree.
const bundle = (await buildContentBundles())["article-files.json"] as Array<Record<string, unknown>>;

assert.ok(source.length > 100, "the content library lost files");
assert.ok(bundle.length > 100, "the article bundle lost rows");

assert.deepEqual(
  offenders(source, "content/articles"),
  [],
  "English fields holding Arabic in the source, which render as Arabic on the English tree"
);

assert.deepEqual(
  offenders(bundle, "article-files.json"),
  [],
  "English fields holding Arabic in the shipped bundle: rebuild it with node scripts/build-content-bundles.mjs"
);
