import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

// Three things the quote checker must do after the 2026-12-30 repair, and one it must not stop doing:
//   1. an elided quotation («a ... b») passes when BOTH segments are on the stored page — Ibn Kathir
//      elides, and forbidding the marker forbade his own abridgement;
//   2. the same quotation fails when one segment is not on the page — the elision must not become a
//      hole a wrong quotation can pass through;
//   3. a Quran verse written ﴿…﴾ is not a page quotation and is not counted;
//   4. a bare hamza in quranic orthography («ءَالِ») still matches the page's «آل».

const page = {
  work: "السيرة النبوية لابن هشام",
  pages: [{ page: "1", page_id: "1", url: "https://example.invalid/1", section: "", header: "", text: "قال ابن إسحاق: وَلَمْ يُقِمْ رَسُولُ اللَّهِ بِالْمَدِينَةِ إِلَّا لَيَالِيَ قَلَائِلَ. ثم أغار كرز بن جابر على سرح المدينة. وقال في آل فرعون ما قال." }],
};
const base = (body) => ({ kind: "battle", slug: "fixture", title: "fixture", stations: [{ order: 1, title: "t", section_type: "events", body }], sources: [{ work: "السيرة النبوية لابن هشام", locator: "ج١ ص١", url: "https://example.invalid/1" }] });

function run(body) {
  const dir = mkdtempSync(join(tmpdir(), "corpus-quote-"));
  mkdirSync(join(dir, "sources"));
  writeFileSync(join(dir, "sources", "fixture-x.json"), JSON.stringify(page));
  writeFileSync(join(dir, "fixture.json"), JSON.stringify(base(body)));
  try {
    const out = execFileSync("node", ["scripts/verify-corpus-quotes.mjs", "--dir", relative(process.cwd(), dir)], { encoding: "utf8" });
    return { code: 0, out };
  } catch (error) {
    return { code: error.status, out: String(error.stdout ?? "") };
  }
}

const good = run("قال: «وَلَمْ يُقِمْ رَسُولُ اللَّهِ بِالْمَدِينَةِ إِلَّا لَيَالِيَ قَلَائِلَ ... ثم أغار كرز بن جابر على سرح المدينة» (ابن هشام، ج١ ص١).");
assert.equal(good.code, 0, `an elided quotation whose segments are both on the page must pass:\n${good.out}`);

const bad = run("قال: «وَلَمْ يُقِمْ رَسُولُ اللَّهِ بِالْمَدِينَةِ إِلَّا لَيَالِيَ قَلَائِلَ ... ثم أغار خالد بن الوليد على سرح المدينة» (ابن هشام، ج١ ص١).");
assert.equal(bad.code, 1, "an elided quotation with a segment that is not on the page must fail");
assert.match(bad.out, /جزء من الاقتباس لم يُوجد/, "the failure must name the missing segment");

const verse = run("قيل له: ﴿إني أنا ربك فاخلع نعليك﴾ [طه: ١٢]، وقال في عدوه: «وقال في آل فرعون ما قال» (ابن هشام، ج١ ص١).");
assert.equal(verse.code, 0, `a Quran verse is not a page quotation:\n${verse.out}`);
assert.match(verse.out, /1 اقتباسًا/, "the verse must not be counted as a quotation");

const hamza = run("قال فيهم: «وقال في ءَالِ فرعون ما قال» (ابن هشام، ج١ ص١).");
assert.equal(hamza.code, 0, "quranic orthography (ءَال) must match the page's آل after normalisation");


// The comparison ignores word division («يابن الخطاب» vs «يا ابن الخطاب») because the printed text's
// spacing is not stable. It must not ignore letters: one wrong letter still fails.
const spaced = run("قال: «ثم أغار كرز بن جابر على سرح المدينة» (ابن هشام، ج١ ص١).");
assert.equal(spaced.code, 0, `a quote matching the page must pass:\n${spaced.out}`);
const letter = run("قال: «ثم أغار كرو بن جابر على سرح المدينة» (ابن هشام، ج١ ص١).");
assert.equal(letter.code, 1, "one wrong letter must fail even though word division is ignored");


// A space change that alters a word must still fail: «إنما» and «إن ما» are not the same text, and
// the relaxation covers word division, not word identity.
const merge = run("قال: «ثم أغار كرز بن جابر على سرح المدينة» (ابن هشام، ج١ ص١).");
assert.equal(merge.code, 0, `the page's own words must pass:\n${merge.out}`);
const clitic = run("قال: «وَلَمْ يُقِمْ رَسُولُ اللَّهِ بِالْمَدِينَةِ إِلَّا لَيَالِيَ قَلَائِلَ» (ابن هشام، ج١ ص١).");
assert.equal(clitic.code, 0, `a quote matching word for word must pass:\n${clitic.out}`);
const split = run("قال: «ثم أ غار كرز بن جابر على سرح المدينة» (ابن هشام، ج١ ص١).");
assert.equal(split.code, 1, "splitting a word with a space must fail: the letters are no longer one word");

console.log("corpus-quote-elision tests passed");
