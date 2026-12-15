/**
 * Where a hadith search result should point.
 *
 * It used to point at "/hadith", the index, so a reader who found a hadith by searching could
 * not reach the hadith itself and our own copy could not be cited. A result that names a hadith
 * has to link to that hadith.
 *
 * The collection slug is only known when the query asked for it or the row came from a
 * collection we are already reading; when it is missing the result keeps the index link rather
 * than inventing a book, because a wrong link is worse than a general one.
 */
export function hadithResultHref(hadith: { number: number; bookSlug?: string | null }): string {
  const slug = hadith.bookSlug?.trim();
  if (!slug || !Number.isInteger(hadith.number) || hadith.number < 1) return "/hadith";
  return `/hadith/${slug}/${hadith.number}`;
}
