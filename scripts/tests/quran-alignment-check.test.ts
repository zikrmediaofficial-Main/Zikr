/**
 * The alignment gate: a chapter the recording does not contain is refused, and the refusal names the
 * ayah it could not place.
 *
 * The words below are what a real aligner heard in the bundled recording of surah 105, mishearings
 * included: «الرحين» for «الرحيم», «تركي» for «تر كيف». Those must still confirm, because they are
 * the recording being heard imperfectly, not the wrong chapter. The wrong chapter has to fail.
 */
import assert from "node:assert/strict";

import {
  QURAN_ALIGNMENT_MIN_SCORE,
  checkQuranAlignment,
  normaliseQuranWord,
  type HeardWord,
  type MushafAyah,
} from "../../src/features/videos/services/quran-alignment-check";

const heard105: HeardWord[] = [
  { startSeconds: 0.0, endSeconds: 0.9, text: "بسم" },
  { startSeconds: 0.9, endSeconds: 1.78, text: "الله" },
  { startSeconds: 1.78, endSeconds: 3.32, text: "الرحمن" },
  { startSeconds: 3.32, endSeconds: 5.62, text: "الرحين" },
  { startSeconds: 7.5, endSeconds: 8.3, text: "ألم" },
  { startSeconds: 8.3, endSeconds: 9.44, text: "تركي" },
  { startSeconds: 9.44, endSeconds: 10.4, text: "ففعل" },
  { startSeconds: 10.4, endSeconds: 11.52, text: "ربك" },
  { startSeconds: 11.52, endSeconds: 13.1, text: "بأصحاب" },
  { startSeconds: 13.1, endSeconds: 14.72, text: "الفيل" },
  { startSeconds: 16.24, endSeconds: 17.12, text: "ألم" },
  { startSeconds: 17.12, endSeconds: 18.04, text: "يدعى" },
  { startSeconds: 18.04, endSeconds: 19.3, text: "الكيدهم" },
  { startSeconds: 19.3, endSeconds: 19.86, text: "في" },
  { startSeconds: 19.86, endSeconds: 22.46, text: "تضليل" },
  { startSeconds: 23.34, endSeconds: 24.78, text: "وأرسل" },
  { startSeconds: 24.78, endSeconds: 26.06, text: "عليهم" },
  { startSeconds: 26.06, endSeconds: 27.14, text: "طيرا" },
  { startSeconds: 27.14, endSeconds: 29.24, text: "أبابيل" },
  { startSeconds: 32.36, endSeconds: 33.76, text: "ترميهم" },
  { startSeconds: 33.76, endSeconds: 35.16, text: "بحجارة" },
  { startSeconds: 35.16, endSeconds: 36.3, text: "من" },
  { startSeconds: 36.3, endSeconds: 39.04, text: "سجيل" },
  { startSeconds: 40.72, endSeconds: 42.12, text: "فجعلهم" },
  { startSeconds: 42.12, endSeconds: 43.34, text: "كعصف" },
  { startSeconds: 43.34, endSeconds: 45.34, text: "مأكل" },
];

const ayahs105: MushafAyah[] = [
  { ayahNumber: 1, text: "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ أَلَمْ تَرَ كَيْفَ فَعَلَ رَبُّكَ بِأَصْحَٰبِ ٱلْفِيلِ" },
  { ayahNumber: 2, text: "أَلَمْ يَجْعَلْ كَيْدَهُمْ فِى تَضْلِيلٍۢ" },
  { ayahNumber: 3, text: "وَأَرْسَلَ عَلَيْهِمْ طَيْرًا أَبَابِيلَ" },
  { ayahNumber: 4, text: "تَرْمِيهِم بِحِجَارَةٍۢ مِّن سِجِّيلٍۢ" },
  { ayahNumber: 5, text: "فَجَعَلَهُمْ كَعَصْفٍۢ مَّأْكُولٍۭ" },
];

const ayahs112: MushafAyah[] = [
  { ayahNumber: 1, text: "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ قُلْ هُوَ ٱللَّهُ أَحَدٌ" },
  { ayahNumber: 2, text: "ٱللَّهُ ٱلصَّمَدُ" },
  { ayahNumber: 3, text: "لَمْ يَلِدْ وَلَمْ يُولَدْ" },
  { ayahNumber: 4, text: "وَلَمْ يَكُن لَّهُۥ كُفُوًا أَحَدٌۢ" },
];

function main() {
  // Spelling is folded, not compared: vowel marks, Quranic annotation and the alef forms all go.
  assert.equal(normaliseQuranWord("ٱلرَّحِيمِ"), "الرحيم");
  assert.equal(normaliseQuranWord("مَأْكُولٍۭ"), "ماكول");
  assert.equal(normaliseQuranWord("شَىْءٍ"), "شي");

  const own = checkQuranAlignment({ surahId: 105, ayahs: ayahs105, heard: heard105 });
  assert.equal(own.ok, true, own.ok ? "" : own.reason);
  assert.equal(own.ayahs.length, 5);
  assert.ok(own.score > 0.9, `score ${own.score}`);

  // Every ayah was placed, and the two words the aligner mangled did not cost one: ayah 1 carries the
  // basmala plus «ألم تر كيف», and it is matched whole even though «تركي» is one token.
  for (const ayah of own.ayahs) {
    assert.ok(ayah.matchedWords > 0, `ayah ${ayah.ayahNumber} was not placed`);
    assert.ok(ayah.cutEndSeconds > ayah.cutStartSeconds, `ayah ${ayah.ayahNumber} has no span`);
  }
  assert.equal(own.ayahs[0].matchedWords, own.ayahs[0].mushafWords);
  // The recording's own head carries the basmala, so ayah 1 is cut from zero.
  assert.equal(own.ayahs[0].cutStartSeconds, 0);
  // Cuts fall in the breath between ayahs, so they meet and never overlap.
  for (let index = 1; index < own.ayahs.length; index += 1) {
    assert.ok(own.ayahs[index].cutStartSeconds >= own.ayahs[index - 1].cutEndSeconds, "ayahs overlap");
    assert.ok(own.ayahs[index].cutStartSeconds <= own.ayahs[index].heardStartSeconds, "cut truncates the verse");
    assert.ok(own.ayahs[index - 1].cutEndSeconds >= own.ayahs[index - 1].heardEndSeconds, "cut truncates the verse");
  }

  // A different chapter's text is refused, with the floor in the reason.
  const foreign = checkQuranAlignment({ surahId: 112, ayahs: ayahs112, heard: heard105 });
  assert.equal(foreign.ok, false);
  assert.ok(!foreign.ok && foreign.reason.includes(String(Math.round(QURAN_ALIGNMENT_MIN_SCORE * 100))), "reason names the floor");
  assert.ok(foreign.score < QURAN_ALIGNMENT_MIN_SCORE);

  // One ayah's words missing is refused, and the refusal names that ayah.
  const dropped = heard105.filter((word) => !(word.startSeconds >= 32.3 && word.endSeconds <= 39.1));
  assert.ok(dropped.length < heard105.length);
  const partial = checkQuranAlignment({ surahId: 105, ayahs: ayahs105, heard: dropped });
  assert.equal(partial.ok, false);
  assert.deepEqual(partial.unconfirmedAyahs, [4]);
  assert.ok(!partial.ok && partial.reason.includes("ayah 4"));

  // A word the aligner mangled past recognition still confirms its ayah, and the cut does not start after it.
  // This is Al-Balad 90 as whisper heard it: «فلا اقتحم العقبة» came back as «فلقت حمل عقبه», ayah 11 matched
  // nothing at the old word-shape floor, and the chapter was refused with every word of it in the recording.
  const heard90: HeardWord[] = [
    { startSeconds: 69.42, endSeconds: 70.9, text: "وهديناه" },
    { startSeconds: 70.9, endSeconds: 74.38, text: "النجدين" },
    { startSeconds: 74.38, endSeconds: 76.0, text: "فلقت" },
    { startSeconds: 76.0, endSeconds: 77.4, text: "حمل" },
    { startSeconds: 77.4, endSeconds: 80.22, text: "عقبه" },
    { startSeconds: 80.22, endSeconds: 81.5, text: "وما" },
    { startSeconds: 81.5, endSeconds: 82.9, text: "ادري" },
    { startSeconds: 82.9, endSeconds: 84.4, text: "كما" },
    { startSeconds: 84.4, endSeconds: 86.18, text: "العقبه" },
  ];
  const ayahs90: MushafAyah[] = [
    { ayahNumber: 10, text: "وَهَدَيْنَٰهُ ٱلنَّجْدَيْنِ" },
    { ayahNumber: 11, text: "فَلَا ٱقْتَحَمَ ٱلْعَقَبَةَ" },
    { ayahNumber: 12, text: "وَمَآ أَدْرَىٰكَ مَا ٱلْعَقَبَةُ" },
  ];
  const balad = checkQuranAlignment({ surahId: 90, ayahs: ayahs90, heard: heard90 });
  assert.equal(balad.ok, true, balad.ok ? "" : balad.reason);
  assert.ok(balad.ayahs[1].matchedWords >= 1, "ayah 11 is placed from «عقبه» even though «اقتحم» was lost");
  assert.ok(
    balad.ayahs[1].cutStartSeconds <= 74.38,
    `ayah 11 starts at ${balad.ayahs[1].cutStartSeconds}, which clips «فلقت»`,
  );
  assert.ok(
    balad.ayahs[2].cutStartSeconds <= 80.22,
    `ayah 12 starts at ${balad.ayahs[2].cutStartSeconds}, which clips «وما»`,
  );

  // Nothing heard is a refusal, not an empty success.
  const silent = checkQuranAlignment({ surahId: 105, ayahs: ayahs105, heard: [] });
  assert.equal(silent.ok, false);
  assert.equal(silent.score, 0);

  // No mushaf text to check against is a refusal too.
  const noText = checkQuranAlignment({ surahId: 105, ayahs: [], heard: heard105 });
  assert.equal(noText.ok, false);

  console.log("quran-alignment-check: ok");
}

main();
