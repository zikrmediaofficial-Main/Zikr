import assert from "node:assert/strict";
import { resolveCuratedNarration, type ResolveReaders } from "../../src/features/videos/services/curated-source-resolution";

// The structural half of the brief defect: a curated entry points at a corpus row instead of carrying
// text, so a production note has nowhere to sit and two copies cannot disagree.

const readers: ResolveReaders = {
  hadith: async (id) =>
    id === "h-1" ? { text: "سبحان الله وبحمده، سبحان الله العظيم.", ref: "riyadussalihin:1451", grade: "صحيح" } : null,
  quran: async (surah, ayah) => (surah === 30 && ayah === 17 ? { text: "فسبحان الله حين تمسون وحين تصبحون" } : null),
  quranRange: async (surah, fromAyah, toAyah) => {
    if (surah !== 12 || fromAyah !== 4 || toAyah !== 6) return null;
    return { text: "إذ قال يوسف لأبيه — إنا رأيت — أحد عشر كوكبا", ayahCount: toAyah - fromAyah + 1 };
  },
  dua: async (id) => (id === "d-1" ? { text: "اللهم إني أسألك العفو والعافية", sourceUrl: "https://zikr/x", sourceLabel: "دعاء موثق" } : null),
  corpus: async (category, includes) =>
    category === "morning" && includes === "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ"
      ? { text: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ", sourceLabel: "رياض الصالحين 1451", sourceUrl: "https://sunnah.com/riyadussalihin:1451", rowId: "morning:سبحان الله وبحمده" }
      : null,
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

// A story spans more than one verse, so its reference is a span. The narration is the verses in mushaf
// order, the label names the span, and the link opens the surah at the first verse of it.
const span = await resolveCuratedNarration(
  { id: "curated-story-yusuf", sourceRef: { kind: "quran-range", surah: 12, fromAyah: 4, toAyah: 6 } },
  readers,
);
assert.equal(span.ok, true);
assert.match(span.ok ? span.narration.text : "", /^إذ قال يوسف/, "the span is narrated from its first verse");
assert.equal(span.ok ? span.narration.sourceLabel : "", "القرآن الكريم — سورة 12، الآيات 4–6");
assert.equal(span.ok ? span.narration.sourceUrl : "", "https://quran.com/12?startingVerse=4");
assert.equal(span.ok ? span.narration.sourceRowId : "", "12:4-6");

// A span that comes back short is refused, not narrated: a hole in the middle of a story is invisible to
// whoever watches the video, which is worse than a quiet slot.
const shortReaders: ResolveReaders = { ...readers, quranRange: async (surah, fromAyah, toAyah) => ({ text: "آية واحدة", ayahCount: 1 }) };
const short = await resolveCuratedNarration(
  { id: "curated-story-musa", sourceRef: { kind: "quran-range", surah: 28, fromAyah: 3, toAyah: 9 } },
  shortReaders,
);
assert.equal(short.ok, false);
assert.match(short.ok ? "" : short.reasonAr, /نطاق ناقص/);

// A span the corpus does not have at all is refused by name, like any other missing reference.
const missingSpan = await resolveCuratedNarration(
  { id: "curated-story-nuh", sourceRef: { kind: "quran-range", surah: 11, fromAyah: 900, toAyah: 910 } },
  readers,
);
assert.equal(missingSpan.ok, false);
assert.match(missingSpan.ok ? "" : missingSpan.reasonAr, /غير موجود/);

console.log("curated source resolution: verse spans narrate the range and refuse a short read.");

// ── The union: a corpus pointer is a reference ───────────────────────────────
// An entry carrying only `corpus` is narratable, and its text comes from the corpus rather than
// from anything the entry wrote down.
const corpusOnly = await resolveCuratedNarration(
  { id: "curated-corpus-only", corpus: { category: "morning", includes: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ" } },
  readers,
);
assert.equal(corpusOnly.ok, true, "an entry with only a corpus pointer must be narratable");
assert.equal(
  corpusOnly.ok && corpusOnly.narration.text,
  "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ",
  "the card text must come from the corpus row, not from the entry",
);

// A corpus pointer to a phrase the corpus no longer holds is refused by name, not silently.
const corpusGone = await resolveCuratedNarration(
  { id: "curated-corpus-gone", corpus: { category: "morning", includes: "عبارة لم تعد موجودة" } },
  readers,
);
assert.equal(corpusGone.ok, false, "a corpus pointer that resolves to nothing must be refused");
assert.match(corpusGone.ok ? "" : corpusGone.reasonAr, /curated-corpus-gone/, "the refusal must name the entry");

// An entry with neither a sourceRef nor a corpus pointer is still refused.
const neither = await resolveCuratedNarration({ id: "curated-nothing", sourceUrl: "https://zikr/x" }, readers);
assert.equal(neither.ok, false, "an entry with no reference at all must be refused");

