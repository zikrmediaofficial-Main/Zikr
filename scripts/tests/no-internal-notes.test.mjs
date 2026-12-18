import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A reader never sees a note about our content pipeline, or a raw catalog key.
 *
 * This started as a guard on one sentence that thirty English dua pages printed where a
 * quotation should have been. It was a list of five phrases, so when the English prophet
 * pages shipped a whole "Content status" panel ("Content follows the publishing and review
 * record", "Content is shown as stored in the published catalog...") and printed raw
 * section keys ("stories", "legacy") as chips, the guard passed.
 *
 * The rule is the class, not the sentence: no page explains our pipeline to a reader, and
 * no page prints a catalog key where a label belongs.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = join(root, "src");

/** Wording that talks about how we store, review or publish content rather than about the content. */
const FORBIDDEN = [
  // The original dua-page sentence and its variants.
  "not stored in the current canonical content source",
  "canonical content source",
  "no English translation is stored",
  "the database does not have",
  "not present in the content source",
  // The prophet-page panel and notes.
  "publishing and review record",
  "shown as stored in the published catalog",
  "as stored in the published catalog",
  "original editorial summary",
  "content status",
  // The general shape.
  "content pipeline",
  "pipeline stage",
  "not yet ingested",
];

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(tsx?|mjs)$/.test(entry)) out.push(full);
  }
  return out;
}

const files = walk(SRC);

// 1. No source file, and no i18n message, carries pipeline wording to a reader.
const offenders = [];
for (const file of files) {
  const source = readFileSync(file, "utf8");
  const lower = source.toLowerCase();
  for (const phrase of FORBIDDEN) {
    if (lower.includes(phrase.toLowerCase())) offenders.push(relative(root, file) + ': "' + phrase + '"');
  }
}

assert.deepEqual(
  offenders,
  [],
  "internal content-pipeline wording is visible to readers:\n  " + offenders.join("\n  "),
);

// 2. A section chip renders a label, never the catalog key. In English mode the key used
//    to be the fallback, which printed "stories" and "legacy" to the reader.
const rawKeyRenders = [];
for (const file of files.filter((f) => f.endsWith(".tsx"))) {
  const source = readFileSync(file, "utf8");
  if (/\{\s*isEnglish\s*\?\s*section\.sectionType\s*:/.test(source) || /\{\s*section\.sectionType\s*\}/.test(source)) {
    rawKeyRenders.push(relative(root, file));
  }
}
assert.deepEqual(
  rawKeyRenders,
  [],
  "a page renders a raw section key instead of a label:\n  " + rawKeyRenders.join("\n  "),
);

// 3. Every section type the catalog can carry has a label in both languages, so the
//    English page has no reason to fall back to the key.
const labelsSource = readFileSync(join(root, "src/features/seerah/section-labels.ts"), "utf8");
function keysOf(exportName) {
  const at = labelsSource.indexOf("export const " + exportName);
  assert.notEqual(at, -1, exportName + " is missing from section-labels.ts");
  const open = labelsSource.indexOf("{", at);
  const close = labelsSource.indexOf("};", open);
  return [...labelsSource.slice(open, close).matchAll(/^\s*([A-Za-z0-9_-]+):/gm)].map((m) => m[1]);
}
const arabicKeys = keysOf("SECTION_TYPE_LABELS");
const englishKeys = keysOf("SECTION_TYPE_LABELS_EN");
const missingEnglish = arabicKeys.filter((key) => !englishKeys.includes(key));
assert.deepEqual(missingEnglish, [], "section types with no English label: " + missingEnglish.join(", "));

console.log("no-internal-notes: ok (no page explains our pipeline or prints a raw section key)");
