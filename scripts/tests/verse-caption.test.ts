import assert from "node:assert/strict";
import { buildVerseCaption, parseVerseTitle } from "../../src/features/social/services/verse-caption";

const origin = "https://zikrmediaofficial.dpdns.org";

const parsed = parseVerseTitle("آية اليوم — البقرة 2:5 | أُو۟لَٰٓئِكَ عَلَىٰ هُدًۭى مِّن رَّبِّهِمْ…");
assert.deepEqual(parsed, { surahName: "البقرة", ayahNumber: "5", verseText: "أُو۟لَٰٓئِكَ عَلَىٰ هُدًۭى مِّن رَّبِّهِمْ…" });
assert.equal(parseVerseTitle("آية من سورة البقرة"), null, "a title without a verse must not be parsed into one");

// A caption carries no licence unless the row gives it one. The credit used to be produced here from
// nothing, which is how a caption named a source the audio had not been shown to come from. Now the
// caller passes the line only when it can name one - the owner's instruction on 20 December, and the
// state the Quran audio is in until its provenance is recorded.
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
    "#القرآن_الكريم #تدبر",
    origin + "/quran/2/8",
  ].join("\n\n"),
);
assert.equal(caption.split(origin).length - 1, 1, "exactly one link, on the canonical host");
assert.ok(!/vercel\.app/u.test(caption));
assert.ok(!/Quran Foundation|Tanzil/u.test(caption), "no licence line is invented when the row names none");
assert.ok(!/مشاري/u.test(caption), "a caption must not name a reciter the row did not record");
// And when the row does carry one, it is used verbatim and the caption says so.
const licensed = buildVerseCaption({
  verseText: "نص",
  surahName: "البقرة",
  ayahNumber: "8",
  publicPath: "/quran/2/8",
  canonicalOrigin: origin,
  licenceLine: "التلاوة: Quran data provided by Quran Foundation (quran.com). القارئ: عاقب عزيز",
});
assert.match(licensed, /Quran Foundation/u, "the licence line the row carries is in the caption");
assert.match(licensed, /عاقب عزيز/u, "including the reciter it names");

const withoutReflection = buildVerseCaption({
  verseText: "نص",
  reflection: null,
  surahName: "البقرة",
  ayahNumber: "9",
  publicPath: "/quran/2/9",
  canonicalOrigin: origin,
});
assert.equal(withoutReflection.split("\n\n").length, 4, "no placeholder line stands in for a missing reflection, and no licence line appears");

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
  licenceLine: "التلاوة: Quran data provided by Quran Foundation (quran.com). القارئ: عبد الباسط عبد الصمد (مرتل)",
});
assert.ok(
  named.includes("التلاوة: Quran data provided by Quran Foundation (quran.com). القارئ: عبد الباسط عبد الصمد (مرتل)"),
  "the caption names the reciter the row was rendered with",
);
assert.ok(!/مشاري/u.test(named), "and not the old fixed name");
