/**
 * What the hadith book header is allowed to say about how much there is.
 *
 * On 2026-12-14 the reader saw two different totals on the same route, a minute apart:
 * /hadith/abudawud?page=1 said «١٨٠ حديث» and «صفحة 1 من 9», and the page after it said
 * «صفحة 2 من 264». The database holds 5,272 published hadith for Abu Dawud, so 264 pages is
 * the truth and 180 was a lie that looked plausible.
 *
 * It came from the fallback: when the database read fails, the page serves the bundled
 * snapshot, and the snapshot holds 180 rows for that book. The header printed the snapshot's
 * row count as the book's total, so a partial copy introduced itself as the whole collection.
 *
 * A total you cannot know is not printed. When the page is serving the snapshot it says so and
 * drops the count and the page count entirely, because both are properties of the copy, not of
 * the book. The pager still works inside the snapshot; it just does not claim to be the end.
 */
export type HadithBookFactsInput = {
  total: number;
  totalPages: number;
  page: number;
  isEnglish: boolean;
  fromSnapshot: boolean;
  snapshotNote: string;
  /** The word for a hadith in this locale, from the message catalogue. */
  hadithLabel: string;
};

const arabicNumber = (value: number) => value.toLocaleString("ar-EG");

export function hadithBookFacts({
  total,
  totalPages,
  page,
  isEnglish,
  fromSnapshot,
  snapshotNote,
  hadithLabel,
}: HadithBookFactsInput): string[] {
  // The snapshot's row count is not the book's count. Saying nothing is the honest option.
  if (fromSnapshot) return [snapshotNote];
  const facts = [`${isEnglish ? total.toLocaleString("en-US") : arabicNumber(total)} ${hadithLabel}`];
  if (totalPages > 1) {
    facts.push(isEnglish ? `Page ${page} of ${totalPages}` : `صفحة ${page} من ${totalPages}`);
  }
  return facts;
}
