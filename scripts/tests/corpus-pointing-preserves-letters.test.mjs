import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Pointing is ours; the letters are the edition's.
//
// When a quotation was copied out of the stored OCR it carried no harakat, and pointing it by hand
// can silently change a letter — a wrong pointing is invisible to a reader and to the quote gate,
// which strips harakat before comparing. So the rule is mechanical: strip the harakat from every
// quotation in the entry and what remains must be found, letter for letter, in the stored source.
// A vowel may be added; a letter may not change.

const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const strip = (text) => String(text ?? "").replace(MARKS, "");
const norm = (text) =>
  strip(text)
    .normalize("NFKC")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/\u0621/g, "")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\u0621-\u064A0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const entry = JSON.parse(readFileSync("content/narrative-corpus/prophets/yusuf.json", "utf8"));
const sources = JSON.parse(readFileSync("content/narrative-corpus/prophets/sources/yusuf-qisas-j1-p306-359.json", "utf8"));
const pageText = norm(sources.pages.map((page) => page.text).join(" ")).replace(/ /g, "");

let checked = 0;
const bad = [];
for (const station of entry.stations ?? []) {
  for (const match of String(station.body ?? "").matchAll(/«([^»]{4,})»/g)) {
    const quote = match[1];
    if (quote.includes("﴿") || quote.includes("﴾")) continue;
    checked += 1;
    const letters = norm(quote).replace(/ /g, "");
    if (!pageText.includes(letters)) bad.push(`station ${station.order}: ${quote.slice(0, 50)}`);
  }
}
assert.ok(checked > 30, `expected the entry's quotations to be checked, saw ${checked}`);
assert.deepEqual(bad, [], `quotations whose letters are not in the edition:\n  ${bad.join("\n  ")}`);
console.log(`corpus-pointing tests passed (${checked} quotations, letters only)`);
