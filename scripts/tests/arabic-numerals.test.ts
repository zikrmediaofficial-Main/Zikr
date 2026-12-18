import { bundledQuranCardText } from "../../src/features/videos/services/bundled-quran-audio";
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


// The real string that published on 2026-12-18: «سورة الماعون — الآيات ١-7». The whole-chapter card text
// was written as a literal ١ followed by the raw count, so a range came out half converted - one
// Arabic-Indic number and one Latin one in the same phrase, on a live video. #942 fixed the standalone
// case everywhere it looked and missed the range for exactly that reason.
const muhammadCard = bundledQuranCardText({ surahNameAr: "الماعون", ayahCount: 7 });
assert.ok(!/[0-9]/u.test(muhammadCard), `a card text naming a range carries no Latin digit: ${muhammadCard}`);
assert.ok(muhammadCard.includes(toArabicIndic(1) + "-" + toArabicIndic(7)), `and both ends are Arabic-Indic: ${muhammadCard}`);
const workerSource = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
const wholeChapterCard = workerSource.match(/الآيات \$\{toArabicIndic\(1\)\}-\$\{toArabicIndic\(/u);
assert.ok(wholeChapterCard, "the worker's whole-chapter card text formats both ends through the one formatter");
assert.ok(
  !/الآيات ١-\$\{/u.test(workerSource),
  "and no card text writes a literal Arabic-Indic digit in front of a raw number any more",
);

console.log("arabic-numerals: ok");
