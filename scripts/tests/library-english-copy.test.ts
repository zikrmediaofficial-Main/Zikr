/**
 * An English article field holds English.
 *
 * The library's live content is content/articles/*.json. Thirteen of those files carried the
 * Arabic summary in `summary_en`, so the English card grid showed an English title above an
 * Arabic sentence: the field looked filled, and a count of empty fields said the page was done.
 * Thirty-one files carry Arabic in `content_en` for the same reason; those are counted by this
 * test's companion report rather than asserted, because the body is a separate unit of work.
 *
 * So the guard is on the content, not on presence: no English field may contain an Arabic letter.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const ARABIC_LETTER = /[\u0621-\u064A]/;
const dir = "content/articles";

const offenders: string[] = [];
for (const file of readdirSync(dir)) {
  if (!file.endsWith(".json")) continue;
  const row = JSON.parse(readFileSync(`${dir}/${file}`, "utf8")) as Record<string, unknown>;
  for (const field of ["title_en", "summary_en"]) {
    const value = row[field];
    if (typeof value === "string" && ARABIC_LETTER.test(value)) {
      offenders.push(`${file} ${field}`);
    }
  }
}

assert.deepEqual(
  offenders,
  [],
  `English fields holding Arabic, which render as Arabic on the English tree:\n${offenders.join("\n")}`
);
