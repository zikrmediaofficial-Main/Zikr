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
    "تلاوة: مشاري راشد العفاسي · النص من quran.com",
    "#القرآن_الكريم #تدبر",
    origin + "/quran/2/8",
  ].join("\n\n"),
);
assert.equal(caption.split(origin).length - 1, 1, "exactly one link, on the canonical host");
assert.ok(!/vercel\.app/u.test(caption));
assert.ok(!/Quran Foundation/u.test(caption), "the credit is Arabic, not an English sentence");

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
