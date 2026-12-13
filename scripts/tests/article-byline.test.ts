/**
 * Every byline in the content library has an English form.
 *
 * The English tree rendered four Arabic editorial bylines unchanged, so every article card
 * carried an Arabic author under an English title. The mapping lives in
 * src/features/articles/services/article-byline.ts; this fails when a content file carries a
 * byline that is not in it, so a new signature cannot silently arrive as Arabic on the English
 * tree. A named author is not expected here: those pass through as themselves, by design.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { editorialBylinesEn } from "../../src/features/articles/services/article-byline";

const dir = "content/articles";
const bylines = new Set<string>();
for (const file of readdirSync(dir)) {
  if (!file.endsWith(".json")) continue;
  const row = JSON.parse(readFileSync(`${dir}/${file}`, "utf8")) as { author?: string };
  if (row.author) bylines.add(row.author);
}

assert.ok(bylines.size > 0, "no bylines found in the content library");

for (const byline of bylines) {
  const english = editorialBylinesEn[byline];
  assert.ok(english, `the byline "${byline}" has no English form, so it renders Arabic on the English tree`);
  assert.ok(!/[\u0621-\u064A]/.test(english!), `"${byline}" maps to a string that still contains Arabic`);
}
