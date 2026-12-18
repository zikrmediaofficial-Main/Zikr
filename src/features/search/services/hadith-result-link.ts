/**
 * Where a hadith search result should point.
 *
 * It used to point at "/hadith", the index, so a reader who found a hadith by searching could
 * not reach the hadith itself and our own copy could not be cited. A result that names a hadith
 * has to link to that hadith.
 *
 * The collection slug is only known when the query asked for it or the row came from a
 * collection we are already reading. When it is missing this returns nothing at all, and the
 * result renders as plain text: a link to "/hadith" is a wrong destination that looks right,
 * which is worse than an honest gap - the reader who clicks it gets the index and no way to tell
 * anything went wrong.
 */
export function hadithResultHref(hadith: { number: number; bookSlug?: string | null }): string | undefined {
  const slug = hadith.bookSlug?.trim();
  if (!slug || !Number.isInteger(hadith.number) || hadith.number < 1) return undefined;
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

/**
 * The collection's Arabic name, for the title of a search result.
 *
 * A hadith result used to be titled with the first characters of its text, which for most of the
 * corpus is the chain of narrators - a heading that reads like the beginning of the body. The
 * title is the collection and the number now («صحيح البخاري — حديث ٧٣٢٤»), and the text belongs in
 * the snippet.
 */
export function hadithRowCollectionName(row: { hadith_books?: { name_ar?: string | null } | null }): string | undefined {
  const name = row.hadith_books?.name_ar;
  return typeof name === "string" && name.trim() ? name.trim() : undefined;
}
