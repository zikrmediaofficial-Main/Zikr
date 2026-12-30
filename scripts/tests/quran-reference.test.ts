import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LAYL_EPISODES } from "../../src/features/videos/data/layl-program";
import {
  arabicSkeleton,
  checkVerseQuotations,
  normalizeArabic,
  parseQuranReference,
  quranReferenceLabel,
  quranReferenceUrl,
  type AyahRow,
} from "../../src/features/videos/services/quran-reference";

// A verse reference is a number and a quotation, and both are checked against the Quran the site
// serves. On 30 December 2026 episode 3 named «آل عمران ١٣٥–١٣٦» while quoting at-Tawbah 117; the
// hadith references had a gate by then and the verses had none, so the only thing that caught it was
// a person reading. This is that gate.

const ayahs = JSON.parse(readFileSync("public/offline-content/v1/ayahs.json", "utf8")) as AyahRow[];
const surahs = JSON.parse(readFileSync("public/offline-content/v1/surahs.json", "utf8")) as Array<{ id: number; name_ar: string }>;
const surahName = (surah: number) => surahs.find((row) => row.id === surah)?.name_ar ?? "";

// ---- the builder -------------------------------------------------------------------------------
assert.deepEqual(parseQuranReference("https://quran.com/39/53"), { surah: 39, from: 53, to: 53 });
assert.deepEqual(parseQuranReference("https://quran.com/9/117-118"), { surah: 9, from: 117, to: 118 });
assert.equal(parseQuranReference("https://quran.com/103"), null, "a surah on its own names no verse");
assert.equal(parseQuranReference("https://example.com/x"), null);
assert.equal(quranReferenceLabel({ surah: 9, from: 117, to: 118 }, surahName(9)), "التوبة ١١٧–١١٨");
assert.equal(quranReferenceLabel({ surah: 39, from: 53, to: 53 }, surahName(39)), "الزمر ٥٣");
assert.equal(quranReferenceUrl({ surah: 9, from: 117, to: 118 }), "https://quran.com/9/117-118");

// The two orthographies the repository carries must compare equal, or every quotation fails.
assert.equal(normalizeArabic("ٱلنَّبِىِّ"), normalizeArabic("النَّبِيِّ"));
assert.deepEqual(arabicSkeleton("ٱلمهجرين"), arabicSkeleton("الْمُهَاجِرِينَ"));
assert.deepEqual(arabicSkeleton("ٱلثلثة"), arabicSkeleton("الثَّلَاثَةِ"));

// ---- every verse in the programme resolves, and every quotation is found -----------------------
const hadithPack = "public/offline-content/v1/hadith";
const hadithCache = new Map<string, Map<string, string>>();
function hadithRows(bookSlug: string): Map<string, string> {
  const cached = hadithCache.get(bookSlug);
  if (cached) return cached;
  const rows = JSON.parse(readFileSync(`${hadithPack}/${bookSlug}.json`, "utf8")) as Array<{ hadith_number: string; text_ar: string }>;
  const byNumber = new Map<string, string>();
  for (const row of rows) byNumber.set(String(row.hadith_number), row.text_ar);
  hadithCache.set(bookSlug, byNumber);
  return byNumber;
}
// The words of a hadith the episode names belong to the hadith, not to a mis-cited verse.
const hadithText = (episode: { references?: ReadonlyArray<{ bookSlug: string; number: number }> }) =>
  (episode.references ?? []).map((reference) => hadithRows(reference.bookSlug).get(String(reference.number)) ?? "").join(" ");

const check = checkVerseQuotations(LAYL_EPISODES, ayahs, { hadithText });
for (const note of check.notes) console.log(note);
console.log(`${check.resolved} آية موجودة، ${check.quotations} اقتباس مطابق.`);

assert.ok(check.resolved >= 5, "the programme names verses and the snapshot contains them");
assert.ok(check.quotations >= 4, "every episode that names a verse quotes it");
assert.deepEqual(
  check.failures.map((failure) => failure.note),
  [],
  "no verse reference may name a verse it does not quote, and no quotation may be missing from the verse it names",
);

// ---- the gate catches the class it exists for --------------------------------------------------
// Episode 1 with the verse beside the one it quotes: the right words, the wrong number. Its hadith
// does not contain the verse, so nothing can excuse the mismatch.
const wrong = [{ ...LAYL_EPISODES.find((episode) => episode.number === 1)!, referenceUrl: "https://quran.com/39/54" }];
const caught = checkVerseQuotations(wrong, ayahs, { hadithText });
assert.equal(caught.failures.length, 1, "one wrong verse is one finding");
assert.equal(caught.failures[0].status, "found-elsewhere");
assert.deepEqual(caught.failures[0].foundAt, { surah: 39, ayah: 53 }, "and the finding says where the words actually are");
assert.match(caught.failures[0].note, /39:53/, "the message names the verse, not just the mismatch");

// The real one, exactly as it happened: episode 3 labelled آل عمران ١٣٥–١٣٦ and quoted at-Tawbah 117.
// Read against the Quran alone - which is what a person did this morning - the gate names 9:117.
const ep3 = LAYL_EPISODES.find((episode) => episode.number === 3)!;
const asShipped = checkVerseQuotations([{ ...ep3, referenceUrl: "https://quran.com/3/135-136" }], ayahs);
assert.ok(
  asShipped.failures.some((failure) => failure.status === "found-elsewhere" && failure.foundAt?.surah === 9),
  "the wrong label on episode 3 is caught, and the finding points at at-Tawbah",
);

// A verse that does not exist is named as missing, not passed.
const ghost = [{ ...LAYL_EPISODES.find((episode) => episode.number === 1)!, referenceUrl: "https://quran.com/39/99" }];
const missing = checkVerseQuotations(ghost, ayahs, { hadithText });
assert.ok(missing.failures.some((failure) => failure.status === "missing-ayah"), "a number that names nothing fails loudly");

console.log("quran-reference: ok");
