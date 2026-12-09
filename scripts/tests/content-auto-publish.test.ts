import assert from "node:assert/strict";
import {
  decideAutoPublish,
  decideHadithPublish,
  decideQuranPublish,
  decideTafsirPublish,
  hadithBookSlug,
  normalizeArabic,
  parseTafsirKey,
  parseVerseKey,
} from "../../supabase/functions/source-verified-content-agent/auto-publish";

const verse = (body: string) => ({
  content_type: "quran",
  external_id: "qf:verse:1:1",
  body,
  source_url: "https://quran.com/1/1",
  metadata: { verseKey: "1:1", chapterId: 1 },
});

assert.equal(parseVerseKey("qf:verse:1:1")?.ayah, 1);
assert.equal(parseVerseKey("qf:verse:115:1"), null, "there is no surah 115");
assert.equal(parseVerseKey("qf:tafsir:16:1:1"), null);
assert.equal(parseTafsirKey("qf:tafsir:16:1:1")?.resource, 16);
assert.equal(parseTafsirKey("qf:tafsir:16:1:1")?.surah, 1);
assert.equal(parseTafsirKey("qf:verse:1:1"), null);

assert.equal(normalizeArabic("بِسْمِ ٱللَّهِ"), normalizeArabic("بسم الله"), "diacritics and tatweel are ignored");

// Quran verses attest the canonical text and never rewrite it.
const matching = decideQuranPublish(verse("بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ"), {
  textUthmani: "بسم الله الرحمن الرحيم",
  textAr: null,
});
assert.equal(matching.publish, true);
const mismatched = decideQuranPublish(verse("نص مختلف تماما"), { textUthmani: "بسم الله الرحمن الرحيم", textAr: null });
assert.equal(mismatched.publish, false);
assert.equal(mismatched.reason, "canonical_text_mismatch");
assert.equal(decideQuranPublish(verse("بسم الله"), null).reason, "canonical_verse_missing");
assert.equal(decideQuranPublish(verse(""), { textUthmani: "بسم الله", textAr: null }).publish, false);

const tafsir = {
  content_type: "tafsir",
  external_id: "qf:tafsir:16:1:1",
  body: "أبتدئ قراءة القرآن باسم الله مستعينا به، وهو الذي يخلق ويرزق ويرحم",
  source_url: "https://quran.com/1/1",
  metadata: { authorName: "المیسر", resourceName: "Tafsir Muyassar" },
};
const tafsirDecision = decideTafsirPublish(tafsir);
assert.equal(tafsirDecision.publish, true);
assert.equal(tafsirDecision.author, "المیسر");
assert.equal(decideTafsirPublish({ ...tafsir, metadata: {} }).reason, "missing_tafsir_author");
assert.equal(decideTafsirPublish({ ...tafsir, body: "قصير" }).publish, false);
assert.equal(decideTafsirPublish({ ...tafsir, external_id: "bad" }).reason, "invalid_tafsir_reference");

const hadith = {
  content_type: "hadith",
  external_id: "sunnah:bukhari:1",
  body: "إنما الأعمال بالنيات وإنما لكل امرئ ما نوى",
  source_url: "https://sunnah.com/bukhari:1",
  metadata: { collection: "bukhari", hadithNumber: "1", grades: [{ graded_by: "Al-Albani", grade: "صحيح" }] },
};
const hadithDecision = decideHadithPublish(hadith);
assert.equal(hadithDecision.publish, true);
assert.equal(hadithDecision.bookSlug, "bukhari");
assert.equal(decideHadithPublish({ ...hadith, metadata: { ...hadith.metadata, grades: [] } }).reason, "missing_hadith_grade");
assert.equal(decideHadithPublish({ ...hadith, metadata: { ...hadith.metadata, collection: "unknown" } }).reason, "unknown_hadith_book");
assert.equal(decideHadithPublish({ ...hadith, source_url: "http://sunnah.com/bukhari:1" }).publish, false, "attribution must be https");
assert.equal(hadithBookSlug("malik"), "muwatta", "the Muwatta collection slug differs from its book slug");

assert.equal(decideAutoPublish({ ...hadith, content_type: "article" }).reason, "unsupported_content_type");

console.log("content auto-publish validation passed");
