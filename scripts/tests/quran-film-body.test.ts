import assert from "node:assert/strict";
import { resolveQuranFilmBody } from "../../src/features/videos/services/quran-film-body";

const AYAH = "أَرَءَيْتَ ٱلَّذِى يُكَذِّبُ بِٱلدِّينِ";
const AYAHS = [
  { ayahNumber: 1, text: AYAH },
  { ayahNumber: 2, text: "فَذَٰلِكَ ٱلَّذِى يَدُعُّ ٱلْيَتِيمَ" },
];
const LABEL = "سورة الماعون، الآيات ١-٧";
const TITLE = "سورة الماعون — الآيات ١-7";

// --- the body that shipped: the label, with no ayahs on the row ---

const labelOnly = resolveQuranFilmBody({ surahId: 107, cardText: TITLE, bodyText: LABEL, ayahs: [] });
assert.equal(labelOnly.ok, false, "a row whose corpus has no ayahs is not seeded at all");
assert.match(labelOnly.ok === false ? labelOnly.reasonAr : "", /107/, "the refusal names the chapter it could not resolve");

// --- the body that IS the title, which is the same defect one field over ---

const titleAsBody = resolveQuranFilmBody({ surahId: 107, cardText: TITLE, bodyText: TITLE, ayahs: AYAHS });
assert.equal(titleAsBody.ok, false, "a body identical to the card title would show the title twice");
assert.match(titleAsBody.ok === false ? titleAsBody.reasonAr : "", /107/);

// The two strings come from different formatters upstream, so they differ by punctuation and spacing
// only - the comma and the dash are not the difference between a verse and a label.
const punctuationOnly = resolveQuranFilmBody({ surahId: 107, cardText: TITLE, bodyText: LABEL, ayahs: AYAHS });
assert.equal(punctuationOnly.ok, false, "a label that differs from the title only by punctuation is still a label");

assert.equal(
  resolveQuranFilmBody({ surahId: 107, cardText: TITLE, bodyText: "   ", ayahs: AYAHS }).ok,
  false,
  "an empty body is refused rather than drawn as a blank panel",
);

// --- and the ordinary case still passes, with the verse carried on the row ---

const good = resolveQuranFilmBody({ surahId: 107, cardText: TITLE, bodyText: `${AYAH} فَذَٰلِكَ ٱلَّذِى يَدُعُّ ٱلْيَتِيمَ`, ayahs: AYAHS });
assert.equal(good.ok, true, "a verse body is seeded");
if (good.ok) {
  assert.equal(good.quranAyahs.length, 2, "the ayahs travel with the row so the render breaks pages between them");
  assert.equal(good.quranAyahs[0].ayahNumber, 1);
  assert.equal(good.textAr, `${AYAH} فَذَٰلِكَ ٱلَّذِى يَدُعُّ ٱلْيَتِيمَ`);
}

// A row that carries only ayah numbers and no text is not a body either.
assert.equal(
  resolveQuranFilmBody({ surahId: 107, cardText: TITLE, bodyText: "x", ayahs: [{ ayahNumber: 1, text: "  " }] }).ok,
  false,
  "an ayah with no text is not an ayah",
);

console.log("quran-film-body: a label can never be the body, the refusal names the chapter, and the verse travels with the row");
