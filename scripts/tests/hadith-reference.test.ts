import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LAYL_EPISODES } from "../../src/features/videos/data/layl-program";
import {
  arabicIndicDigits,
  hadithReferenceLabel,
  hadithReferenceUrl,
  parseHadithReference,
  resolveHadithReference,
  type HadithRow,
} from "../../src/features/videos/services/hadith-reference";

// A label is built from the row it names, and every number in the data is resolved against the corpus
// the site serves. On 30 December 2026 episode 4 labelled the report of the man who killed a hundred as
// Muslim 2766; in the corpus that number is a hadith about Laylat al-Qadr, and the report is 7008. The
// label had been written by hand from a different edition's numbering, which is a mistake no test could
// see while the number was a string beside the text.

const PACK = "public/offline-content/v1/hadith";
const cache = new Map<string, Map<string, HadithRow>>();

function rowsFor(bookSlug: string): Map<string, HadithRow> {
  const cached = cache.get(bookSlug);
  if (cached) return cached;
  const rows = JSON.parse(readFileSync(`${PACK}/${bookSlug}.json`, "utf8")) as Array<{ hadith_number: string; text_ar: string; grade_ar?: string | null }>;
  const byNumber = new Map<string, HadithRow>();
  for (const row of rows) byNumber.set(String(row.hadith_number), { ...row, book_slug: bookSlug });
  cache.set(bookSlug, byNumber);
  return byNumber;
}

const lookup = (reference: { bookSlug: string; number: number }): HadithRow | null =>
  rowsFor(reference.bookSlug).get(String(reference.number)) ?? null;

// ---- the builder -------------------------------------------------------------------------------
assert.equal(hadithReferenceLabel({ bookSlug: "muslim", number: 7008 }), "صحيح مسلم — حديث ٧٠٠٨", "the label is built, in the digits the catalogue writes");
assert.equal(hadithReferenceLabel({ bookSlug: "bukhari", number: 6018 }), "صحيح البخاري — حديث ٦٠١٨");
assert.equal(arabicIndicDigits(2449), "٢٤٤٩");
assert.equal(hadithReferenceUrl({ bookSlug: "bukhari", number: 2449 }), "/hadith/bukhari/2449", "and it links to the row the store serves");
assert.deepEqual(parseHadithReference("https://sunnah.com/muslim:7008"), { bookSlug: "muslim", number: 7008 });
assert.deepEqual(parseHadithReference("/hadith/bukhari/2449"), { bookSlug: "bukhari", number: 2449 });
assert.equal(parseHadithReference("https://example.com/x"), null);

// ---- every reference in the data resolves -------------------------------------------------------
// This is the check that would have caught the ep4 label: the number must name a row, and the label
// printed on the film must carry that row's own number.
let checked = 0;
for (const episode of LAYL_EPISODES) {
  for (const reference of episode.references ?? []) {
    const resolved = resolveHadithReference(reference, lookup);
    checked += 1;
    assert.ok(resolved.present, `episode ${episode.number}: ${reference.bookSlug} ${reference.number} must exist in the corpus`);
    assert.ok(resolved.grade, `episode ${episode.number}: the row must carry a grade, not an empty string`);
    assert.ok(
      episode.referenceLabel.includes(arabicIndicDigits(reference.number)),
      `episode ${episode.number}: the label «${episode.referenceLabel}» must carry the number ${reference.number} it resolves to`,
    );
  }
}
assert.ok(checked >= 4, `the check must cover every hadith reference in the programme, not ${checked}`);

// The two corrections, asserted by name so a revert is visible rather than quiet.
const ep4 = LAYL_EPISODES.find((episode) => episode.number === 4);
assert.deepEqual(ep4?.references, [{ bookSlug: "muslim", number: 7008 }], "episode 4 tells the report at Muslim 7008");
assert.ok(ep4?.referenceHistory?.some((entry) => entry.referenceLabel.includes("٢٧٦٦")), "and it keeps the old label so queued rows still resolve");
const ep7 = LAYL_EPISODES.find((episode) => episode.number === 7);
// Episode 7 tells two reports: the speech, which both collections carry (Bukhari 6018, Muslim 67),
// and the backbiting report at Muslim 2589. The pin listed the first two until the episode was
// rebuilt to tell the second, so it was asserting a citation set the film had outgrown - the same
// shape as the layl ceiling pin: a literal that outlived the thing it described.
assert.deepEqual(
  ep7?.references,
  [
    { bookSlug: "bukhari", number: 6018 },
    { bookSlug: "muslim", number: 67 },
    { bookSlug: "muslim", number: 2589 },
  ],
  "episode 7 tells the speech in both collections (Bukhari 6018, Muslim 67) and the backbiting report at Muslim 2589, not 47",
);

// The wrong numbers, recorded here so the next reader sees why they are wrong rather than finding a
// bare correction: both resolve in the corpus, to different hadiths.
const old4 = resolveHadithReference({ bookSlug: "muslim", number: 2766 }, lookup);
assert.ok(old4.present, "2766 exists - which is exactly why the mistake was invisible");
assert.ok(!old4.opening.includes("تسعة وتسعين"), `2766 is not the report of the hundred: ${old4.opening.slice(0, 60)}`);
const old7 = resolveHadithReference({ bookSlug: "muslim", number: 47 }, lookup);
assert.ok(!old7.opening.includes("فليقل خير"), `47 is not the speech report: ${old7.opening.slice(0, 60)}`);

console.log(`Hadith references: ${checked} resolved against the corpus, labels built from the rows.`);
