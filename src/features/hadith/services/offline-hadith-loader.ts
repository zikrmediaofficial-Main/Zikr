export type OfflineHadithBookRecord = {
  id: string;
  slug: string;
  name_ar: string;
  name_en: string | null;
  hadith_count: number | null;
};

export type OfflineHadithRecord = {
  book_id: string;
  hadith_number: string;
  text_ar: string;
  text_en: string | null;
  ref: string | null;
  published: true;
};

export type OfflineHadithSnapshot = {
  books: OfflineHadithBookRecord[];
  hadiths: OfflineHadithRecord[];
  /**
   * Rows grouped by book id and sorted once at load time.
   *
   * Optional so hand-built snapshots in tests keep the two-field shape. When
   * normalizeOfflineHadithSnapshot builds the snapshot it always fills this
   * index, so a fallback read never re-filters and re-sorts the whole corpus
   * (tens of thousands of rows) on every request.
   */
  rowsByBookId?: ReadonlyMap<string, OfflineHadithRecord[]>;
};

type RawRecord = Record<string, unknown>;

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function compareHadithNumbers(a: OfflineHadithRecord, b: OfflineHadithRecord): number {
  const left = Number(a.hadith_number);
  const right = Number(b.hadith_number);
  if (Number.isFinite(left) && Number.isFinite(right) && left !== right) {
    return left - right;
  }
  return a.hadith_number.localeCompare(b.hadith_number, "en", { numeric: true });
}

/**
 * Validate and intersect the committed offline book catalogue with the
 * published-only hadith snapshot. Hidden/unpublished rows are never restored.
 */
export function normalizeOfflineHadithSnapshot(
  booksPayload: unknown,
  hadithPayload: unknown,
): OfflineHadithSnapshot {
  if (!Array.isArray(booksPayload) || !Array.isArray(hadithPayload)) {
    throw new Error("Offline hadith snapshot must contain book and hadith arrays.");
  }

  const books = booksPayload
    .filter((value): value is RawRecord => Boolean(value) && typeof value === "object" && !Array.isArray(value))
    .map((row) => ({
      id: asString(row.id),
      slug: asString(row.slug),
      name_ar: asString(row.name_ar),
      name_en: asString(row.name_en) || null,
      hadith_count: Number.isFinite(Number(row.hadith_count)) ? Number(row.hadith_count) : null,
    }))
    .filter((book) => book.id && book.slug && book.name_ar);

  const bookIds = new Set(books.map((book) => book.id));
  const seen = new Set<string>();
  const hadiths = hadithPayload
    .filter((value): value is RawRecord => Boolean(value) && typeof value === "object" && !Array.isArray(value))
    .filter((row) => row.published === true)
    .map((row) => ({
      book_id: asString(row.book_id),
      hadith_number: asString(row.hadith_number),
      text_ar: asString(row.text_ar),
      text_en: asString(row.text_en) || null,
      ref: asString(row.ref) || null,
      published: true as const,
    }))
    .filter((row) => {
      if (!bookIds.has(row.book_id) || !row.hadith_number || !row.text_ar) return false;
      const key = row.book_id + ":" + row.hadith_number;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  if (!books.length || !hadiths.length) {
    throw new Error("Offline hadith snapshot is incomplete; refusing to publish an empty fallback.");
  }

  // Group and sort once, here, while the corpus is being validated anyway.
  // getOfflineHadithRowsForBook used to filter every row and re-sort the book
  // on each fallback read; under load that per-request scan is what pushed
  // hadith pages over the Worker CPU budget (Cloudflare 1102) whenever the
  // database read failed and the snapshot had to answer.
  const rowsByBookId = new Map<string, OfflineHadithRecord[]>();
  for (const row of hadiths) {
    const bucket = rowsByBookId.get(row.book_id);
    if (bucket) {
      bucket.push(row);
    } else {
      rowsByBookId.set(row.book_id, [row]);
    }
  }
  for (const bucket of rowsByBookId.values()) {
    bucket.sort(compareHadithNumbers);
  }

  return { books, hadiths, rowsByBookId };
}

export function createOfflineHadithSnapshotLoader(
  loadSnapshot: () => Promise<OfflineHadithSnapshot>,
) {
  // The snapshot is cached, never the promise that produced it: a promise that
  // outlives its request is awaited by the next one on a reused Worker isolate
  // and throws. Concurrent callers still share one read through `pending`,
  // which is cleared the moment it settles.
  let snapshot: OfflineHadithSnapshot | null = null;
  let pending: Promise<OfflineHadithSnapshot> | null = null;

  return async (): Promise<OfflineHadithSnapshot> => {
    if (snapshot) return snapshot;
    if (!pending) {
      pending = loadSnapshot()
        .then((value) => {
          snapshot = value;
          return value;
        })
        .finally(() => {
          pending = null;
        });
    }
    return pending;
  };
}

export function getOfflineHadithRowsForBook(
  snapshot: OfflineHadithSnapshot,
  slug: string,
): { book: OfflineHadithBookRecord; rows: OfflineHadithRecord[] } | null {
  const book = snapshot.books.find((item) => item.slug === slug);
  if (!book) return null;

  // Indexed path: rows were grouped and sorted at load time. Return a copy of
  // the bucket so a caller sorting or mutating its result cannot corrupt the
  // shared snapshot index for the next request on this isolate.
  const indexed = snapshot.rowsByBookId?.get(book.id);
  if (indexed) {
    return indexed.length ? { book, rows: [...indexed] } : null;
  }

  const rows = snapshot.hadiths
    .filter((row) => row.book_id === book.id && row.published === true)
    .sort(compareHadithNumbers);

  return rows.length ? { book, rows } : null;
}
