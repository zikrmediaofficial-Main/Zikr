import assert from "node:assert/strict";
import { buildVerseCaption, parseVerseTitle } from "../../src/features/social/services/verse-caption";

const origin = "https://zikrmediaofficial.dpdns.org";

const parsed = parseVerseTitle("آية اليوم — البقرة 2:5 | أُو۟لَٰٓئِكَ عَلَىٰ هُدًۭى مِّن رَّبِّهِمْ…");
assert.deepEqual(parsed, { surahName: "البقرة", ayahNumber: "5", verseText: "أُو۟لَٰٓئِكَ عَلَىٰ هُدًۭى مِّن رَّبِّهِمْ…" });
assert.equal(parseVerseTitle("آية من سورة البقرة"), null, "a title without a verse must not be parsed into one");

const caption = buildVerseCaption({
  verseText: "وَمِنَ ٱلنَّاسِ مَن يَقُولُ ءَامَنَّا",
  reflection: "الآية بتفرّق بين كلام اللسان وحقيقة القلب.",
  surahName: "البقرة",
  ayahNumber: "8",
  publicPath: "/quran/2/8",
  canonicalOrigin: origin,
});
assert.equal(
  caption,
  [
    "وَمِنَ ٱلنَّاسِ مَن يَقُولُ ءَامَنَّا",
    "الآية بتفرّق بين كلام اللسان وحقيقة القلب.",
    "سورة البقرة — الآية 8",
    "التلاوة: Quran data provided by Quran Foundation (quran.com).\n" +
      "النص: Tanzil Quran Text (Uthmani) 1.1 — https://tanzil.net — CC BY 3.0",
    "#القرآن_الكريم #تدبر",
    origin + "/quran/2/8",
  ].join("\n\n"),
);
assert.equal(caption.split(origin).length - 1, 1, "exactly one link, on the canonical host");
assert.ok(!/vercel\.app/u.test(caption));
// The credit line is Arabic and names the party the terms name. It names no reciter here because
// this call carries none, and a caption with no name is a missing credit the publish guard
// reports, which is the honest state, rather than a name the audio did not use.
assert.ok(/التلاوة: Quran data provided by Quran Foundation \(quran\.com\)/u.test(caption));
assert.ok(/Tanzil/u.test(caption), "the text is Tanzil's under CC BY 3.0 and the caption says so");
assert.ok(!/النص والتلاوة/u.test(caption), "the line no longer claims the text for Quran Foundation");
assert.ok(!/مشاري/u.test(caption), "a caption must not name a reciter the row did not record");

const withoutReflection = buildVerseCaption({
  verseText: "نص",
  reflection: null,
  surahName: "البقرة",
  ayahNumber: "9",
  publicPath: "/quran/2/9",
  canonicalOrigin: origin,
});
assert.equal(withoutReflection.split("\n\n").length, 5, "no placeholder line stands in for a missing reflection");

for (const bad of ["", "zikrmediaofficial.dpdns.org", "https://zikrmediaofficial.dpdns.org/quran"]) {
  assert.throws(() => buildVerseCaption({ verseText: "نص", surahName: "البقرة", ayahNumber: "1", publicPath: "/quran/2/1", canonicalOrigin: bad }), /bare https origin/);
}

console.log("verse-caption tests passed");

// The reciter the row carries is the one the caption names.
const named = buildVerseCaption({
  verseText: "نص",
  surahName: "البقرة",
  ayahNumber: "10",
  publicPath: "/quran/2/10",
  canonicalOrigin: origin,
  reciterNameAr: "عبد الباسط عبد الصمد (مرتل)",
});
assert.ok(
  named.includes("التلاوة: Quran data provided by Quran Foundation (quran.com). القارئ: عبد الباسط عبد الصمد (مرتل)"),
  "the caption names the reciter the row was rendered with",
);
assert.ok(!/مشاري/u.test(named), "and not the old fixed name");
