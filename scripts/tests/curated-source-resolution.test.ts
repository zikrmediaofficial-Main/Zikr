import assert from "node:assert/strict";
import { resolveCuratedNarration, type ResolveReaders } from "../../src/features/videos/services/curated-source-resolution";

// The structural half of the brief defect: a curated entry points at a corpus row instead of carrying
// text, so a production note has nowhere to sit and two copies cannot disagree.

const readers: ResolveReaders = {
  hadith: async (id) =>
    id === "h-1" ? { text: "سبحان الله وبحمده، سبحان الله العظيم.", ref: "riyadussalihin:1451", grade: "صحيح" } : null,
  quran: async (surah, ayah) => (surah === 30 && ayah === 17 ? { text: "فسبحان الله حين تمسون وحين تصبحون" } : null),
  dua: async (id) => (id === "d-1" ? { text: "اللهم إني أسألك العفو والعافية", sourceUrl: "https://zikr/x", sourceLabel: "دعاء موثق" } : null),
};

const hadith = await resolveCuratedNarration({ id: "curated-adhkar-subhanallah", sourceRef: { kind: "hadith", id: "h-1" } }, readers);
assert.equal(hadith.ok, true);
assert.equal(hadith.ok ? hadith.narration.text : "", "سبحان الله وبحمده، سبحان الله العظيم.", "the text comes from the row, not the entry");
// The link is not built from row.ref: every published hadith carries a human label there, so a URL built
// from it resolves to nothing. The caller supplies a resolvable link, and without one the field stays empty
// rather than holding a guess.
assert.equal(hadith.ok ? hadith.narration.sourceUrl : "x", "", "no fabricated sunnah.com URL from a label");
const withEntryUrl = await resolveCuratedNarration(
  { id: "curated-adhkar-subhanallah", sourceRef: { kind: "hadith", id: "h-1" }, sourceUrl: "https://zikrmediaofficial.dpdns.org/hadith/book-1" },
  readers,
);
assert.equal(withEntryUrl.ok ? withEntryUrl.narration.sourceUrl : "", "https://zikrmediaofficial.dpdns.org/hadith/book-1");
assert.match(withEntryUrl.ok ? withEntryUrl.narration.sourceLabel : "", /riyadussalihin:1451/, "the label keeps the reference text");

const ayah = await resolveCuratedNarration({ id: "curated-ayah-rum", sourceRef: { kind: "quran", surah: 30, ayah: 17 } }, readers);
assert.equal(ayah.ok, true);
assert.match(ayah.ok ? ayah.narration.sourceLabel : "", /الآية 17/);

// An entry with no reference is refused by name, which is the refusal the guard already writes.
const noRef = await resolveCuratedNarration({ id: "curated-adhkar-morning-evening" }, readers);
assert.equal(noRef.ok, false);
assert.match(noRef.ok ? "" : noRef.reasonAr, /curated-adhkar-morning-evening/);
assert.match(noRef.ok ? "" : noRef.reasonAr, /لا يشير إلى مصدر/);

// A reference that does not resolve is refused by name too, and it is not confused with "no reference".
const missing = await resolveCuratedNarration({ id: "curated-story-x", sourceRef: { kind: "hadith", id: "nope" } }, readers);
assert.equal(missing.ok, false);
assert.match(missing.ok ? "" : missing.reasonAr, /غير موجود/);

// A row that exists but is empty is refused rather than narrated as silence.
const emptyReaders: ResolveReaders = { ...readers, hadith: async () => ({ text: "   ", ref: null, grade: null }) };
const empty = await resolveCuratedNarration({ id: "curated-empty", sourceRef: { kind: "hadith", id: "h-1" } }, emptyReaders);
assert.equal(empty.ok, false);

const dua = await resolveCuratedNarration({ id: "curated-dua-1", sourceRef: { kind: "dua", id: "d-1" } }, readers);
assert.equal(dua.ok, true);
assert.equal(dua.ok ? dua.narration.sourceLabel : "", "دعاء موثق");

console.log("curated source resolution: reference, missing, empty and dua passed.");

// The corpus row id travels with the text: the per-video page needs it to name the row to fix, and a
// source-level claim on duplicates has to key on the row rather than on the curated entry's id.
const withRow = await resolveCuratedNarration({ id: "curated-adhkar-subhanallah", sourceRef: { kind: "hadith", id: "h-1" } }, readers);
assert.equal(withRow.ok ? withRow.narration.sourceRowId : "", "h-1");
const ayahRow = await resolveCuratedNarration({ id: "curated-ayah", sourceRef: { kind: "quran", surah: 30, ayah: 17 } }, readers);
assert.equal(ayahRow.ok ? ayahRow.narration.sourceRowId : "", "30:17", "an ayah identifies itself by surah and number");
