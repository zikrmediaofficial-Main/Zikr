import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A reader never sees a note about our content pipeline.
 *
 * Thirty English dua pages showed "The English translation of this supporting quotation is not
 * stored in the current canonical content source" where the quotation should be: a sentence
 * about our database, on a page a person opened to read a supplication. A page with nothing to
 * show says so in the reader's language, or shows the Arabic it does have; it does not explain
 * its own storage to them.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = join(root, "src");

const FORBIDDEN = [
  "not stored in the current canonical content source",
  "canonical content source",
  "no English translation is stored",
  "the database does not have",
  "not present in the content source",
];

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(tsx?|mjs)$/.test(entry)) out.push(full);
  }
  return out;
}

const offenders = [];
for (const file of walk(SRC)) {
  const source = readFileSync(file, "utf8");
  for (const phrase of FORBIDDEN) {
    if (source.includes(phrase)) offenders.push(relative(root, file) + ': "' + phrase + '"');
  }
}

assert.deepEqual(
  offenders,
  [],
  "internal content-pipeline wording is visible to readers:\n  " + offenders.join("\n  "),
);

console.log("no-internal-notes: ok (no page explains our content pipeline to a reader)");
