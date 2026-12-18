import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { toArabicIndic } from "../../src/features/videos/services/arabic-numerals";

// One formatter for every verse number that reaches a viewer as Arabic prose. The defect it
// closes: two videos published a minute apart carried «الآية ١٥» and «الآية 17».
assert.equal(toArabicIndic(17), "١٧");
assert.equal(toArabicIndic(15), "١٥");
assert.equal(toArabicIndic(0), "٠");
assert.equal(toArabicIndic(114), "١١٤");
assert.equal(toArabicIndic("2:255"), "٢:٢٥٥");
assert.equal(toArabicIndic("الآية 30"), "الآية ٣٠");
assert.equal(toArabicIndic("no digits"), "no digits", "text without digits passes through untouched");

const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
assert.ok(
  worker.includes('sourceLabel: `القرآن الكريم — سورة ${surahName}، الآية ${toArabicIndic(row.ayah_number)} — ${quranReciterAttribution(reciter)}`,'),
  "the on-screen credit formats the ayah number through the shared formatter",
);
assert.ok(
  worker.includes('`آية الجمعة — سورة ${surahName} — الآية ${toArabicIndic(row.ayah_number)}`'),
  "the Friday title formats the ayah number the same way",
);
assert.ok(
  !/sourceLabel: `[^`]*\$\{row\.ayah_number\}/.test(worker),
  "no credit line writes the raw ayah number",
);

console.log("arabic-numerals: ok");
