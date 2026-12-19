/**
 * The verse gate's producer, tested on the films it exists to refuse.
 *
 * Every case below is a film we have actually published wrongly, or the one
 * negative control that proves the gate is not a rubber stamp: a request whose
 * card differs from the mushaf by a single letter has to be refused, and the
 * refusal has to name the ayah. A gate that has only ever returned "match" has
 * not been tested.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  buildMushafCorpus,
  checkHadithCard,
  checkQuranCard,
  measureVerseCheck,
  MUSHAF_PUBLIC_PATH,
  type MushafAyahRow,
} from "../../src/features/videos/services/verse-gate";
import { evaluateAutoApproval } from "../../src/features/videos/services/video-auto-approval";

const corpus = buildMushafCorpus(
  JSON.parse(readFileSync(MUSHAF_PUBLIC_PATH, "utf8")) as MushafAyahRow[]
);

function bodyOf(surahId: number, fromAyah: number, toAyah: number): string {
  const ayahs: string[] = [];
  for (let ayah = fromAyah; ayah <= toAyah; ayah += 1) {
    const text = corpus.ayah(surahId, ayah);
    assert.ok(text, `the mushaf is missing ${surahId}:${ayah}`);
    ayahs.push(text);
  }
  return ayahs.join(" ");
}

function ayahsOf(surahId: number, fromAyah: number, toAyah: number) {
  const ayahs: Array<{ ayahNumber: number; text: string }> = [];
  for (let ayah = fromAyah; ayah <= toAyah; ayah += 1) {
    ayahs.push({ ayahNumber: ayah, text: String(corpus.ayah(surahId, ayah)) });
  }
  return ayahs;
}

// ---------------------------------------------------------------------------
// The seven rows that shipped with the card label in the verse body.
// Their `textAr` is verbatim what the rows carried on 17-18 December, and none
// of them carried quranAyahs. Every one must be refused, and the refusal must
// name the surah and the first ayah it could not find.
// ---------------------------------------------------------------------------
const SEVEN_LABEL_ROWS = [
  { surahId: 103, name: "العصر", label: "سورة العصر، الآيات ١-٣" },
  { surahId: 108, name: "الكوثر", label: "سورة الكوثر، الآيات ١-٣" },
  { surahId: 106, name: "قريش", label: "سورة قريش، الآيات ١-٤" },
  { surahId: 105, name: "الفيل", label: "سورة الفيل، الآيات ١-٥" },
  { surahId: 1, name: "الفاتحة", label: "سورة الفاتحة، الآيات ١-٧" },
  { surahId: 107, name: "الماعون", label: "سورة الماعون، الآيات ١-٧" },
  { surahId: 109, name: "الكافرون", label: "سورة الكافرون، الآيات ١-٦" },
];

for (const row of SEVEN_LABEL_ROWS) {
  const verdict = checkQuranCard({
    surahId: row.surahId,
    cardText: row.label,
    corpus,
  });
  assert.equal(
    verdict.state,
    "mismatch",
    `${row.name} (${row.surahId}) with a label for a body must be refused, got ${verdict.state}`
  );
  assert.match(
    verdict.detail,
    new RegExp(row.name),
    "the refusal names the surah"
  );
  assert.match(
    verdict.detail,
    /ayah 1\b/,
    `the refusal names the first ayah that is missing: ${verdict.detail}`
  );
  // And the predicate refuses the film at the verse gate, not somewhere else.
  const decision = evaluateAutoApproval({
    verses: verdict,
    audio: { sourceId: "aqib-azeez-cc0", urls: ["bundled-quran://surah/1"] },
    copy: {
      title: row.label,
      description: row.label,
      credit: "Tanzil",
      platforms: [],
    },
    media: { seconds: 28, firstFrameLuma: 40, motionShare: 0.8 },
  });
  assert.equal(decision.approved, false, `${row.name} must not be approved`);
  assert.equal(
    !decision.approved && decision.gate,
    "verses",
    `${row.name} must fail at the verse gate`
  );
  assert.match(!decision.approved ? decision.reason : "", new RegExp(row.name));
}

// ---------------------------------------------------------------------------
// A card that carries the verse passes, including the two shapes that break a
// naive comparison: a whole chapter whose first ayah carries the basmala in the
// corpus, and Al-Fatiha, whose first ayah IS the basmala and carries a BOM.
// ---------------------------------------------------------------------------
const goodWindow = checkQuranCard({
  surahId: 107,
  cardText: bodyOf(107, 2, 7),
  quranAyahs: ayahsOf(107, 2, 7),
  fromAyah: 2,
  toAyah: 7,
  corpus,
});
assert.equal(goodWindow.state, "match", goodWindow.detail);
assert.match(goodWindow.detail, /6 of 6 ayahs/);

const wholeSurahWithBasmala = checkQuranCard({
  surahId: 105,
  cardText: bodyOf(105, 1, 5),
  quranAyahs: ayahsOf(105, 1, 5),
  corpus,
});
assert.equal(
  wholeSurahWithBasmala.state,
  "match",
  wholeSurahWithBasmala.detail
);

const fatiha = checkQuranCard({
  surahId: 1,
  cardText: bodyOf(1, 1, 7),
  quranAyahs: ayahsOf(1, 1, 7),
  corpus,
});
assert.equal(fatiha.state, "match", fatiha.detail);

// The database's own text, without the basmala on ayah 1, is the shape the seed
// actually writes. It has to match too, or the gate refuses every healthy film.
const fromDatabaseShape = checkQuranCard({
  surahId: 110,
  fromAyah: 1,
  toAyah: 3,
  cardText: [
    "إِذَا جَآءَ نَصْرُ ٱللَّهِ وَٱلْفَتْحُ",
    "وَرَأَيْتَ ٱلنَّاسَ يَدْخُلُونَ فِى دِينِ ٱللَّهِ أَفْوَاجًۭا",
    "فَسَبِّحْ بِحَمْدِ رَبِّكَ وَٱسْتَغْفِرْهُ ۚ إِنَّهُۥ كَانَ تَوَّابًۢا",
  ].join(" "),
  corpus,
});
assert.equal(fromDatabaseShape.state, "match", fromDatabaseShape.detail);

// ---------------------------------------------------------------------------
// THE NEGATIVE CONTROL. One letter changed in one ayah, everything else right:
// the film must be refused at the verse gate, and the ayah must be named.
// «وَلَا يَحُضُّ» (ayah 3 of Al-Ma'un) becomes «وَلَا يَحُظُّ».
// ---------------------------------------------------------------------------
const intact = bodyOf(107, 2, 7);
// One character, changed by code point so the control cannot silently be a
// no-op: the ḍaad in «يَحُضُّ» becomes a dhaa. Same length, one letter.
const ayahThree = String(corpus.ayah(107, 3));
const damagedAyahThree = ayahThree.replace("\u0636", "\u0638");
assert.notEqual(damagedAyahThree, ayahThree, "the control changed nothing");
const oneLetterWrong = intact.replace(ayahThree, damagedAyahThree);
assert.notEqual(oneLetterWrong, intact, "the control changed nothing");
assert.equal(
  oneLetterWrong.length,
  intact.length,
  "the control has to differ by exactly one character"
);
const negativeControl = checkQuranCard({
  surahId: 107,
  cardText: oneLetterWrong,
  quranAyahs: ayahsOf(107, 2, 7),
  fromAyah: 2,
  toAyah: 7,
  corpus,
});
assert.equal(
  negativeControl.state,
  "mismatch",
  `one changed letter must be refused, got ${negativeControl.state}`
);
assert.match(negativeControl.detail, /ayah 3\b/, negativeControl.detail);
const controlDecision = evaluateAutoApproval({
  verses: negativeControl,
  audio: { sourceId: "aqib-azeez-cc0", urls: ["bundled-quran://surah/107"] },
  copy: {
    title: "سورة الماعون",
    description: "سورة الماعون",
    credit: "Tanzil",
    platforms: [],
  },
  media: { seconds: 28, firstFrameLuma: 40, motionShare: 0.8 },
});
assert.equal(controlDecision.approved, false);
assert.equal(!controlDecision.approved && controlDecision.gate, "verses");
assert.match(
  !controlDecision.approved ? controlDecision.reason : "",
  /ayah 3\b/
);

// ---------------------------------------------------------------------------
// The gate reads the card's own field, never the request's narration. This is
// the adhkar defect: `textAr` empty, `text` full, the card drew nothing.
// ---------------------------------------------------------------------------
const emptyCardFullNarration = await measureVerseCheck({
  content: {
    type: "quran",
    surahId: 107,
    textAr: "",
    text: bodyOf(107, 1, 7),
    script: bodyOf(107, 1, 7),
  },
  corpus,
});
assert.equal(
  emptyCardFullNarration.state,
  "not_measured",
  "an empty card body is not measured, however full the narration is"
);
assert.match(emptyCardFullNarration.detail, /no body/);

const adhkarEmptyCard = await measureVerseCheck({
  content: { type: "adhkar", textAr: "", prompt: "", text: "" },
  corpus,
});
assert.equal(adhkarEmptyCard.state, "not_measured");

// The row behind JuOV5ssu4KA drew a count-and-reference caption, so its card text was not empty; what
// was empty was the dhikr. A row with no body anywhere is not measured even when the render recorded a
// caption.
const adhkarCaptionOnly = await measureVerseCheck({
  content: {
    type: "adhkar",
    textAr: "",
    text: "",
    prompt: "",
    render: { cardText: "٣ مرات — المرجع: صحيح مسلم" },
  },
  corpus,
});
assert.equal(adhkarCaptionOnly.state, "not_measured");

// A dhikr kept in `text` rather than `textAr` is not a defect: the narration reads it and the card
// draws its caption.
const adhkarInTextField = await measureVerseCheck({
  content: { type: "adhkar", textAr: "", text: "سبحان الله وبحمده، سبحان الله العظيم" },
  corpus,
});
assert.equal(adhkarInTextField.state, "match");

// A row whose own ayah list disagrees with the mushaf is refused even when the
// body as a whole carries the verse: the render breaks its pages on that list.
const badAyahList = checkQuranCard({
  surahId: 107,
  cardText: bodyOf(107, 2, 7),
  quranAyahs: [
    { ayahNumber: 2, text: String(corpus.ayah(107, 2)) },
    { ayahNumber: 3, text: "وَلَا يَحُظُّ عَلَىٰ طَعَامِ ٱلْمِسْكِينِ" },
  ],
  fromAyah: 2,
  toAyah: 7,
  corpus,
});
assert.equal(badAyahList.state, "mismatch");
assert.match(badAyahList.detail, /ayah 3\b/);

// ---------------------------------------------------------------------------
// Hadith, in the same pass. The card draws the matn with the chain stripped, so
// a suffix of the library text is a match; a missing reference or grade is not.
// ---------------------------------------------------------------------------
const report =
  "حدثنا عبد الله بن يوسف قال أخبرنا مالك عن أبي الزناد عن الأعرج عن أبي هريرة أن رسول الله صلى الله عليه وسلم قال من صام رمضان إيمانا واحتسابا غفر له ما تقدم من ذنبه";
const matn =
  "أن رسول الله صلى الله عليه وسلم قال من صام رمضان إيمانا واحتسابا غفر له ما تقدم من ذنبه";

const hadithWhole = checkHadithCard({
  cardText: report,
  libraryText: report,
  ref: "صحيح البخاري 38",
  gradeAr: "صحيح",
});
assert.equal(hadithWhole.state, "match", hadithWhole.detail);

const hadithMatn = checkHadithCard({
  cardText: matn,
  libraryText: report,
  ref: "صحيح البخاري 38",
  gradeAr: "صحيح",
});
assert.equal(hadithMatn.state, "match", hadithMatn.detail);
assert.match(hadithMatn.detail, /chain stripped/);

assert.equal(
  checkHadithCard({
    cardText: matn,
    libraryText: report,
    ref: "",
    gradeAr: "صحيح",
  }).state,
  "not_measured",
  "a hadith with no reference is not measured, not matched"
);
assert.equal(
  checkHadithCard({
    cardText: matn,
    libraryText: report,
    ref: "صحيح البخاري 38",
    gradeAr: "",
  }).state,
  "not_measured"
);
const differentHadith = checkHadithCard({
  cardText: "من قال لا إله إلا الله دخل الجنة",
  libraryText: report,
  ref: "صحيح البخاري 38",
  gradeAr: "صحيح",
});
assert.equal(differentHadith.state, "mismatch", differentHadith.detail);

// The hadith path through measureVerseCheck, with the library reader injected.
const hadithFromRender = await measureVerseCheck({
  content: { type: "hadith", sourceId: "hadith-1", textAr: matn },
  corpus,
  loadHadith: async () => ({
    text_ar: report,
    ref: "صحيح البخاري 38",
    grade_ar: "صحيح",
  }),
});
assert.equal(hadithFromRender.state, "match", hadithFromRender.detail);

const hadithMissingRow = await measureVerseCheck({
  content: { type: "hadith", sourceId: "hadith-404", textAr: matn },
  corpus,
  loadHadith: async () => null,
});
assert.equal(hadithMissingRow.state, "not_measured");

// A category that claims no scripture is measured for the body it draws, and an
// empty one is refused.
const dua = await measureVerseCheck({
  content: { type: "dua", textAr: "اللهم إني أسألك العفو والعافية" },
  corpus,
});
assert.equal(dua.state, "match");
assert.match(dua.detail, /no verse or hadith is claimed/);

// The render's own record of the drawn string wins over the field, so a row
// edited between seed and render cannot approve a card that drew the old text.
const renderRecorded = await measureVerseCheck({
  content: {
    type: "quran",
    surahId: 107,
    textAr: bodyOf(107, 2, 7),
    render: { cardText: "سورة الماعون، الآيات ١-٧" },
  },
  corpus,
});
assert.equal(
  renderRecorded.state,
  "mismatch",
  "the string the render recorded is what gets measured"
);

console.log(
  "verse-gate: the seven label rows refused by name, the negative control refused at ayah 3, " +
    "the matn matched as the matn, and an empty card refused however full the narration"
);
