/**
 * Splitting the hadith corpus by book, and why it is a memory decision rather than a size one.
 *
 * The complete corpus is 36,296 rows and about 96 MiB of JSON. On V8 it parses into roughly 126 MiB
 * of JS heap before a reader screen has drawn anything (measured 2026-12-19: read 641 ms, parse
 * 288 ms, heap +125.7 MiB, RSS 333 MiB), and a mid-range Android WebView budget sits at 128-256
 * MiB. The same measurement on one book - bukhari, 7,539 rows - is 22 ms and +11.7 MiB.
 *
 * So the transport shape is one file per book, and the client contract that goes with it is one
 * book in memory at a time. Nine files held at once would be the complete pack again with extra
 * steps, which is why this returns books and not a directory to download.
 *
 * Size is the second reason and the smaller one: 19.95 MiB for bukhari against a 20 MiB per-file
 * guard is 0.05 MiB of margin, and margin that thin fails on a Monday.
 */

/** A book slug has to be safe in a URL path and a file name; anything else is refused loudly. */
const SAFE_SLUG = /^[a-z0-9][a-z0-9-]*$/;

export function splitHadithByBook(rows, books) {
  if (!Array.isArray(rows)) throw new Error("splitHadithByBook needs the exported hadith rows");
  if (!Array.isArray(books) || books.length === 0) {
    throw new Error("splitHadithByBook needs the hadith_books rows to name the files; a split without them would write files no client can ask for");
  }

  const byId = new Map(books.map((book) => [book.id, book]));
  const groups = new Map();

  for (const row of rows) {
    const book = byId.get(row?.book_id);
    const slug = book?.slug;
    if (typeof slug !== "string" || !SAFE_SLUG.test(slug)) {
      throw new Error(`splitHadithByBook found a hadith whose book has no usable slug (book_id ${JSON.stringify(row?.book_id)}, slug ${JSON.stringify(slug)})`);
    }
    if (!groups.has(slug)) groups.set(slug, []);
    groups.get(slug).push(row);
  }

  // Sorted by slug so the manifest is stable between runs: a diff that reorders nine entries every
  // refresh is a diff nobody reads.
  return [...groups.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([slug, bookRows]) => ({
      slug,
      dataset: `hadith_${slug}`,
      path: `/offline-content/v1/hadith/${slug}.json`,
      rows: bookRows,
    }));
}
