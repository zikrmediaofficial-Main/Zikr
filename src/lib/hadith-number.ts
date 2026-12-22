/**
 * What a hadith number looks like in a URL, and the one place that says so.
 *
 * sunnah's numbering carries a letter for most of Sahih Muslim - 969b, 2243d, 3033b - and 6,108 of
 * the 7,235 numbers the 22 December re-key produces are lettered. The route used to parse the
 * segment as a positive integer, so 84% of the collection had no canonical URL, and an old copied
 * link either 400'd or landed on a different hadith.
 *
 * The number is text, not a number, all the way to the query: `hadith_number` is a text column and
 * compares as one. Four digits at most, one optional lowercase letter. Anything else is not a
 * hadith number, and the route answers not-found rather than guessing at a neighbour.
 *
 * No imports, deliberately: the route imports this rule without dragging the hadith service - and
 * its Supabase client - into the edge bundle for a regex.
 */
export const HADITH_NUMBER_SEGMENT = /^[0-9]{1,4}[a-z]?$/;

/** The number this segment names, normalized, or null when it names nothing we serve. */
export function hadithNumberSegment(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim().toLowerCase();
  return HADITH_NUMBER_SEGMENT.test(raw) ? raw : null;
}
