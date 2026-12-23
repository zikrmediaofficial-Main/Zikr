/**
 * No verse is spoken by a synthetic voice outside a recitation film.
 *
 * The defect: three reflections quoted the verse they discuss at the top of the script, the films
 * rendered, the automated QA passed them, and nothing objected - because every Quran check keys on
 * `category === "quran"` and those rows were "other". The row's own audio record said
 * `quranTtsAllowed: false` while a TTS voice read scripture.
 *
 * The exemption is the other half of the rule and it is tested as hard as the refusal: the basmala is
 * ayah text and opens most scripts here, الحمد لله is ayah text and ordinary speech, and a gate that
 * refuses those refuses good films and gets switched off. The last case below is the one that matters:
 * a script that opens with the basmala and then reproduces the passage is still refused, so the
 * exemption cannot be used to smuggle a verse through.
 */
import assert from "node:assert/strict";

import {
  assertNoSpokenVerse,
  declaredSpan,
  findSpokenVerse,
  SPOKEN_VERSE_ALLOWLIST,
  SPOKEN_VERSE_RUN,
} from "../../src/features/videos/services/verse-in-narration-gate";

const ASR = [
  { ayahNumber: 1, text: "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ وَٱلْعَصْرِ" },
  { ayahNumber: 2, text: "إِنَّ ٱلْإِنسَٰنَ لَفِى خُسْرٍ" },
  { ayahNumber: 3, text: "إِلَّا ٱلَّذِينَ ءَامَنُوا۟ وَعَمِلُوا۟ ٱلصَّٰلِحَٰتِ وَتَوَاصَوْا۟ بِٱلْحَقِّ وَتَوَاصَوْا۟ بِٱلصَّبْرِ" },
];
const span = { surah: 103, fromAyah: 1, toAyah: 3 };
const span = { fromAyah: 1, toAyah: 3 };
const other = { reviewedAgainstRange: { fromAyah: 1, toAyah: 3 }, surahId: 103 };

// ── the refusal ─────────────────────────────────────────────────────────────────────────────
const quoting = findSpokenVerse({
  script: "والعصر إن الإنسان لفي خسر إلا الذين آمنوا وعملوا الصالحات. الوقت رأس المال.",
  ayahs: ASR,
  ...span,
});
assert.ok(quoting, "a script that reproduces the passage is caught");
assert.equal(quoting!.ayah, ASR[1].text, "the refusal names the ayah the script speaks");
assert.ok(quoting!.run.length > 0, "the refusal names the words it matched");

// A short ayah is caught whole: 103:2 is four words, and a fragment of it is still the ayah.
const shortAyah = findSpokenVerse({ script: "تأمل: إن الإنسان لفي خسر.", ayahs: ASR, ...span });
assert.ok(shortAyah, "a short ayah is caught");

// A three-word ayah, below the four-word run, is caught by the whole-ayah path.
const short = findSpokenVerse({
  script: "ثم يقول: الرحمن علم القرآن.",
  ayahs: [{ ayahNumber: 1, text: "ٱلرَّحْمَٰنُ عَلَّمَ ٱلْقُرْءَانَ" }],
  fromAyah: 1,
  toAyah: 2,
});
assert.ok(short, "an ayah shorter than the run threshold is still caught whole");

// Normalisation: diacritics, tatweel and spacing cannot hide a quote.
const disguised = findSpokenVerse({
  script: "إِنَّ الإِنسَـانَ لَفِي خُسْرٍ",
  ayahs: ASR,
  ...span,
});
assert.ok(disguised, "a verse written with different marks is still the verse");

// ── the exemption ───────────────────────────────────────────────────────────────────────────
const basmalaOpening = findSpokenVerse({
  script: "بسم الله الرحمن الرحيم. سورة العصر تتحدث عن الزمن والخسارة والاستثناء.",
  ayahs: ASR,
  ...span,
});
assert.equal(basmalaOpening, null, "a script opening with the basmala passes");

const hamd = findSpokenVerse({
  script: "نبدأ بالحمد لله على نعمة الوقت، ثم نتأمل في السورة.",
  ayahs: ASR,
  ...span,
});
assert.equal(hamd, null, "الحمد لله inside ordinary narration passes");

// The case that proves the exemption is not a hole: basmala AND the passage.
const smuggled = findSpokenVerse({
  script: "بسم الله الرحمن الرحيم. والعصر إن الإنسان لفي خسر إلا الذين آمنوا وعملوا الصالحات وتواصوا بالحق وتواصوا بالصبر.",
  ayahs: ASR,
  ...span,
});
assert.ok(smuggled, "the basmala does not carry a quoted passage through");

// The allowlist is phrases, not a category: every entry must be short enough to be a formula.
assert.ok(SPOKEN_VERSE_ALLOWLIST.length <= 16, "the allowlist stays short enough to read");
for (const phrase of SPOKEN_VERSE_ALLOWLIST) {
  assert.ok(phrase.split(/\s+/).length <= 7, `allowlisted phrase is a formula: ${phrase}`);
}

// ── the gate itself ────────────────────────────────────────────────────────────────────────
// A reflection that speaks a verse is refused...
assert.throws(
  () => assertNoSpokenVerse({
    category: "other",
    content: other,
    script: "والعصر إن الإنسان لفي خسر، ثم استثنى الله أربعة.",
    ayahs: ASR,
  }),
  /النص يتلو آية/,
);

// ...and the same words in a recitation film are its licensed content, so the gate stays out of it.
assert.doesNotThrow(() => assertNoSpokenVerse({
  category: "quran",
  content: other,
  script: "والعصر إن الإنسان لفي خسر، ثم استثنى الله أربعة.",
  ayahs: ASR,
}));

// A reflection that refers to the passage without quoting it passes - the rewritten scripts, which
// are the reason this gate exists.
assert.doesNotThrow(() => assertNoSpokenVerse({
  category: "other",
  content: other,
  // The phrasing matters and this is the case that taught me: «وتواصوا بالحق وتواصوا بالصبر» is four
  // consecutive words of 103:3, so a reflection that lists the four exceptions in the verse's own words
  // is quoting it. The gate refused my first rewrite for exactly that, which is the gate working.
  script: "سورة العصر قصيرة وحكمها واسع: قسم بالزمن، ثم حكم على الإنسان بالخسارة، ثم استثنى المؤمنين العاملين الذين يتواصون بالحق ويتواصون بالصبر.",
  ayahs: ASR,
}));

// No declared span, no comparison: the gate does not guess what a row is about.
assert.equal(declaredSpan({}), null);
assert.equal(declaredSpan({ reviewedAgainstRange: { fromAyah: 2, toAyah: 1 }, surahId: 103 }), null);
assert.deepEqual(declaredSpan(other), { surah: 103, fromAyah: 1, toAyah: 3 });

// The case that stays for good: my own first rewrite of the al-asr reflection, which claimed to refer
// to the passage while speaking four consecutive words of it. If this ever stops being refused, the
// gate has been weakened.
assert.throws(
  () => assertNoSpokenVerse({
    category: "other",
    content: other,
    script: "سورة العصر قصيرة وحكمها واسع: قسم بالزمن، ثم حكم على الإنسان بالخسارة، ثم استثناء بأربعة: إيمان، وعمل صالح، وتواصٍ بالحق، وتواصٍ بالصبر.",
    ayahs: ASR,
  }),
  /وتواصوا بالحق/,
  "a reflection that lists the verse's own words is quoting it, not referring to it",
);

console.log(
  "verse in narration: a spoken verse is refused outside a recitation, the basmala and الحمد لله are not verses when a person says them, and neither exemption carries a passage through",
);
