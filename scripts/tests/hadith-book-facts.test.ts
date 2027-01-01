/**
 * The header must not state a total it cannot know.
 *
 * On 2026-12-14 /hadith/abudawud?page=1 said «١٨٠ حديث» and «صفحة 1 من 9», and the next page
 * said «صفحة 2 من 264». The database holds 5,272 published hadith for Abu Dawud, so 264 pages
 * was the truth: the first render had fallen back to the bundled snapshot, which holds 180 rows
 * for that book, and the header printed the copy's row count as the collection's total.
 *
 * These assertions are the rule, not the numbers: a snapshot render says it is a snapshot and
 * states no count and no page count, because both describe the copy. A database render states
 * both. The numbers in the fixtures are the real ones measured today so the shape is obvious.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hadithBookFacts } from "../../src/features/hadith/services/hadith-book-facts";

const note = "Saved copy: may not include every hadith in this book";

// 1. The database render states the collection's total and where the reader is in it.
assert.deepEqual(
  hadithBookFacts({ total: 5272, totalPages: 264, page: 2, isEnglish: true, fromSnapshot: false, snapshotNote: note, hadithLabel: "hadith" }),
  ["5,272 hadith", "Page 2 of 264"],
  "a database render states the total and the page",
);
assert.deepEqual(
  hadithBookFacts({ total: 5272, totalPages: 264, page: 2, isEnglish: false, fromSnapshot: false, snapshotNote: note, hadithLabel: "حديث" }),
  ["٥٬٢٧٢ حديث", "صفحة 2 من 264"],
  "the Arabic render uses Arabic-Indic digits for the count and the same page wording the page used before",
);

// 2. A single page needs no page count.
assert.deepEqual(
  hadithBookFacts({ total: 40, totalPages: 1, page: 1, isEnglish: true, fromSnapshot: false, snapshotNote: note, hadithLabel: "hadith" }),
  ["40 hadith"],
  "one page is not a page count",
);

// 3. The snapshot render states nothing numeric. This is the defect: 180 was printed as the
//    book's total, and 180 is what the copy holds, not what the book holds.
const snapshotFacts = hadithBookFacts({
  total: 180,
  totalPages: 9,
  page: 1,
  isEnglish: false,
  fromSnapshot: true,
  snapshotNote: "نسخة محفوظة: قد لا تعرض كل أحاديث الكتاب",
  hadithLabel: "حديث",
});
assert.deepEqual(snapshotFacts, ["نسخة محفوظة: قد لا تعرض كل أحاديث الكتاب"], "a snapshot render says only that it is one");
assert.equal(
  snapshotFacts.join(" ").match(/[0-9٠-٩]/),
  null,
  "a snapshot render must contain no number at all: a total it cannot know is not printed",
);

// 4. The wiring: the service marks the snapshot, and both locales render through the one
//    builder. The English route re-exports the Arabic page, so this is one place, not two.
const service = readFileSync("src/features/hadith/services/hadith.ts", "utf8");
assert.match(service, /fromSnapshot: true/, "the bundled snapshot path must mark its response");
// The builder moved from the route into the listing both routes render, so the assertion follows
// it: the rule is that the header states its facts through the one builder, not that the builder is
// called from a particular file. Asserting the file name pinned a spelling and failed on a change
// that kept the rule (gate on 966993cf, 361 of 1056 scripts/tests passed before it).
const listing = readFileSync("src/features/hadith/components/hadith-book-listing.tsx", "utf8");
assert.match(listing, /hadithBookFacts\(/, "the header must build its facts through the shared builder");
assert.doesNotMatch(
  listing,
  /result\.total\.toLocaleString/,
  "and must not format the raw total itself, which is how the snapshot's count became the book's",
);
const arPage = readFileSync("src/app/(ar)/hadith/[book]/page.tsx", "utf8");
assert.match(arPage, /HadithBookListing/, "the book page renders the shared listing, so one fix covers both routes");
const enPage = readFileSync("src/app/en/hadith/[book]/page.tsx", "utf8");
assert.match(enPage, /withEnglishLocale\(ArabicPage\)/, "the English route must render the same page, so one fix covers both");

console.log("Hadith book facts checks passed: a snapshot render states no total, a database render states the real one, and both locales share the builder.");
