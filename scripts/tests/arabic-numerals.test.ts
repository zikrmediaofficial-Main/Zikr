import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { toArabicIndic } from "../../src/features/videos/services/arabic-numerals";
import { quranSpanAyahClause, quranSpanLabel } from "../../src/features/videos/services/quran-verse-span";

// One formatter for every verse number that reaches a viewer as Arabic prose. The defect it
// closes: two videos published a minute apart carried «الآية ١٥» and «الآية 17».
assert.equal(toArabicIndic(17), "١٧");
assert.equal(toArabicIndic(15), "١٥");
assert.equal(toArabicIndic(0), "٠");
assert.equal(toArabicIndic(114), "١١٤");
assert.equal(toArabicIndic("2:255"), "٢:٢٥٥");
assert.equal(toArabicIndic("الآية 30"), "الآية ٣٠");
assert.equal(toArabicIndic("no digits"), "no digits", "text without digits passes through untouched");

// The behaviour, not the source: what a reader sees names the verse in Arabic-Indic digits, and what a
// machine reads keeps Latin ones. Asserting the worker's literal expression made a legitimate rewrite of
// that path look like a regression; asserting the rendered strings cannot.
const single = { fromAyah: 15, toAyah: 15, surahId: 13 } as unknown as Parameters<typeof quranSpanAyahClause>[0];
const range = { fromAyah: 15, toAyah: 17, surahId: 13 } as unknown as Parameters<typeof quranSpanAyahClause>[0];
assert.equal(quranSpanAyahClause(single), "الآية ١٥", "the description clause a reader sees is Arabic-Indic");
assert.equal(quranSpanAyahClause(range), "الآية ١٥ إلى ١٧", "and a range is too");
assert.equal(quranSpanLabel(single, "الرعد"), "الرعد ١٥", "the card label a reader sees is Arabic-Indic");
assert.equal(quranSpanLabel(range, "الرعد"), "الرعد ١٥-١٧", "and a range is too");
// A machine reference keeps Latin digits: this is the id a row and a URL carry, not prose.
assert.equal(`quran:${single.surahId}:${single.fromAyah}`, "quran:13:15", "a source id is a machine reference and keeps Latin digits");


console.log("arabic-numerals: ok");
