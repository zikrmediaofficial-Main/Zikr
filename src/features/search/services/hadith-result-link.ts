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

/**
 * The collection a hadith row belongs to, from whichever place carries it.
 *
 * A row from PostgREST carries it nested (`hadith_books(slug)`) because that is what the query
 * selects; a row from a book listing carries it on the row as `bookSlug`; a caller that already
 * knows it passes it in. All three arrive here, and only a non-empty string counts - an index
 * from Array.prototype.map is a number, and a number is never a slug.
 */
export function hadithRowCollectionSlug(
  row: { hadith_books?: { slug?: string | null } | null; bookSlug?: string | null },
  explicit?: string | number,
): string | undefined {
  const candidates = [explicit, row.hadith_books?.slug, row.bookSlug];
  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}
