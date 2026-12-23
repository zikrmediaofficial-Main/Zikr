import "server-only";
import { recordHadithReadAttempt, recordHadithSnapshotFallback } from "./hadith-fallback-health";

import { cache } from "react";
import { hadithRowCollectionName, hadithRowCollectionSlug } from "@/features/search/services/hadith-result-link";

import { hadithNumberSegment } from "@/lib/hadith-number";
import { readPublicJson, readPublicText } from "@/lib/server/public-asset";
import { normalizeArabicSearchText } from "@/lib/search/arabic-normalization";

import { supabaseServerContentRequest } from "@/lib/supabase/server";
import { ServiceError } from "@/lib/types/common";
import { cleanHadithGrade, degreeBadge, resolveHadithBookName, type Hadith, type HadithBook, type HadithResponse } from "@/features/hadith/types/hadith";
import {
  createOfflineHadithSnapshotLoader,
  getOfflineHadithRowsForBook,
  normalizeOfflineHadithSnapshot,
  type OfflineHadithBookRecord,
} from "@/features/hadith/services/offline-hadith-loader";
import { readMirrorHadith, readMirrorHadithBooks, readMirrorHadithPage, type MirrorHadithRow } from "@/lib/hadith-mirror-d1";
import { planHadithHydration } from "@/lib/offline-hadith-plan";
import type { Locale } from "@/lib/i18n";
import type { PaginationMeta } from "@/lib/types/common";

type PackManifestDataset = { path: string; count: number };

/**
 * The pack's own manifest decides which hadith files exist.
 *
 * This used to read `hadith.json` by name. The corpus split into one file per book, so that name
 * stopped existing and this loader asked for a file the pack does not carry - the export was
 * right and the reader was wrong, which is the failure a pack test cannot see. Asking the
 * manifest means the next book is read without this file changing, and a pack that carries the
 * corpus twice is refused by planHadithHydration rather than silently double-counted.
 */
function offlineHadithDatasetPaths(manifest: unknown): string[] {
  const datasets = (manifest as { datasets?: Record<string, PackManifestDataset | undefined> } | null)?.datasets;
  if (!datasets || typeof datasets !== "object") {
    throw new Error("The offline pack manifest carries no datasets; refusing to serve an empty hadith snapshot.");
  }
  const plan = planHadithHydration({ datasets });
  const paths = plan.legacy ? [plan.legacy.path] : plan.books.map(([, definition]) => definition.path);
  if (!paths.length) {
    throw new Error("The offline pack manifest declares no hadith dataset; refusing to serve an empty hadith snapshot.");
  }
  return paths;
}

const loadOfflineHadithSnapshot = createOfflineHadithSnapshotLoader(async () => {
  const [books, manifest] = await Promise.all([
    readPublicJson<unknown>("offline-content/v1/hadith_books.json"),
    readPublicJson<unknown>("offline-content/v1/manifest.json"),
  ]);
  const pages = await Promise.all(
    offlineHadithDatasetPaths(manifest).map((path) => readPublicJson<unknown>(path.replace(/^\//, ""))),
  );
  const hadiths = pages.flatMap((page) => (Array.isArray(page) ? page : []));
  return normalizeOfflineHadithSnapshot(books, hadiths);
});

type DbHadithBook = {
  id: string;
  slug: string;
  name_ar: string;
  name_en: string;
  hadith_count: number | null;
  coverage_note?: string | null;
  source?: string | null;
};

type DbHadith = {
  hadith_number: string;
  text_ar: string;
  text_en: string | null;
  ref: string | null;
  grade_ar?: string | null;
  grade_en?: string | null;
  /** Present when the query asked for it; a search result needs it to build its own link and title. */
  hadith_books?: { slug: string; name_ar?: string | null } | null;
};


async function readSupabase<T>(path: string): Promise<T | null> {
  try {
    return await supabaseServerContentRequest<T>(path);
  } catch (error) {
    // The message names the path in the order it is taken, because it is what a person greps for
    // when a page is slow: Supabase read failed, the caller tries the D1 mirror next, then the
    // bundled snapshot, and only then throws. It used to say "falling back to external API", which
    // stopped being true when #1840 took the network out of this path - and a log that names a
    // mechanism the code no longer has is worse than no log, because it reads as evidence.
    console.error(
      "[hadith-service] Supabase content read failed; trying the D1 mirror, then the bundled snapshot, then throwing:",
      error,
    );
    return null;
  }
}

function mapDbHadithBook(book: DbHadithBook, locale: Locale = "ar"): HadithBook {
  return {
    id: book.slug,
    slug: book.slug,
    name: locale === "en" && book.name_en ? book.name_en : book.name_ar,
    nameAr: book.name_ar,
    nameEn: book.name_en,
    available: book.hadith_count ?? 0,
    coverageNote: book.coverage_note?.trim() || undefined,
  };
}

// The second parameter is `string | number` on purpose. Callers that have the collection slug pass
// it; callers that hand this straight to Array.map pass nothing, and map hands the index in as the
// second argument. A signature of `string` alone makes `rows.map(mapDbHadith)` a type error, and
// silently taking that index as a slug would put `/hadith/0/12` in a search result. Only a
// non-empty string is a slug here; anything else means "this row did not come with its book".
export function mapDbHadith(hadith: DbHadith, bookSlug?: string | number): Hadith {
  const english = hadith.text_en?.trim() || undefined;
  // The collection arrives two ways and only one of them used to be read. The query selects
  // `hadith_books(slug)`, so PostgREST hands it back nested on the row - and every call site
  // passes nothing for the second argument, which means the nested slug was the only copy we
  // ever had and nothing looked at it. A search result therefore carried no collection, and
  // hadithResultHref sent every result to "/hadith", the index: the fix in #646 was correct and
  // inert, and its test passed because it tested the helper rather than a row.
  const slug = hadithRowCollectionSlug(hadith, bookSlug);
  // The collection's own name, so a search result can be titled «صحيح البخاري — حديث ٧٣٢٤» instead
  // of showing the chain of narrators as if it were a heading.
  const bookNameAr = hadithRowCollectionName(hadith);
  return {
    number: Number.parseInt(hadith.hadith_number, 10),
    ...(slug ? { bookSlug: slug } : {}),
    ...(bookNameAr ? { bookNameAr } : {}),
    arab: hadith.text_ar,
    english,
    contentLocale: english ? "en" : "ar",
    id: hadith.ref ?? hadith.hadith_number,
    gradeAr: cleanHadithGrade(hadith.grade_ar),
    gradeEn: cleanHadithGrade(hadith.grade_en),
    degreeBadge: degreeBadge(cleanHadithGrade(hadith.grade_ar)),
  };
}

async function getOfflineHadithBooks(locale: Locale): Promise<HadithBook[]> {
  const snapshot = await loadOfflineHadithSnapshot();
  return snapshot.books
    .map((book: OfflineHadithBookRecord) => {
      const available = snapshot.hadiths.filter(row => row.book_id === book.id).length;
      return {
        id: book.slug,
        slug: book.slug,
        name: resolveHadithBookName(book.name_ar, book.name_en, locale),
        nameAr: book.name_ar,
        nameEn: book.name_en ?? undefined,
        available,
      };
    })
    .filter(book => book.available > 0);
}

function makePagination(page: number, limit: number, total: number): PaginationMeta {
  return {
    currentPage: page,
    pageSize: limit,
    totalItems: total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

/** Read the last published, repository-backed snapshot only after a DB transport failure. */
async function getOfflineHadithBookPage(
  slug: string,
  page: number,
  limit: number,
  locale: Locale,
): Promise<HadithResponse<Hadith[]> | null> {
  try {
    const safePage = Math.max(1, Math.trunc(page) || 1);
    const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit) || 20));
    const snapshot = await loadOfflineHadithSnapshot();
    const result = getOfflineHadithRowsForBook(snapshot, slug);
    if (!result) return null;
    const from = (safePage - 1) * safeLimit;
    const data = result.rows.slice(from, from + safeLimit).map(row => mapDbHadith(row));
    if (!data.length) return null;
    // Counted where it happens: a fallback that fires silently will fire forever.
    recordHadithSnapshotFallback(slug, "database read failed; served the bundled snapshot");
    return {
      name: resolveHadithBookName(result.book.name_ar, result.book.name_en, locale),
      slug,
      total: result.rows.length,
      pagination: makePagination(safePage, safeLimit, result.rows.length),
      // The bundled snapshot holds a fraction of each book (180 of Abu Dawud's 5,272), so its
      // row count is a property of the copy, not of the book. Marked so the header does not
      // print it as the total.
      fromSnapshot: true,
      data,
    };
  } catch (error) {
    console.error("[hadith-service] Offline hadith page unavailable:", error);
    return null;
  }
}

/**
 * The bundled snapshot holds a fraction of each book, so a page past its end has nothing to
 * serve from it. Reaching the external API for that page is what put a 30-second ladder on the
 * request path, so a book the snapshot knows about never goes out to the network: the last page
 * the copy holds is served instead, and the response is already flagged `fromSnapshot` so the
 * header states the copy rather than the book's total.
 *
 * Returns null only when the snapshot has never heard of the book, which is the one case where
 * the external API is the only remaining source.
 */
async function getOfflineHadithBookPageForFallback(
  slug: string,
  page: number,
  limit: number,
  locale: Locale,
): Promise<HadithResponse<Hadith[]> | null> {
  const exact = await getOfflineHadithBookPage(slug, page, limit, locale);
  if (exact) return exact;

  const snapshot = await loadOfflineHadithSnapshot().catch(() => null);
  if (!snapshot) return null;
  const result = getOfflineHadithRowsForBook(snapshot, slug);
  if (!result) return null;

  const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit) || 20));
  const safePage = Math.max(1, Math.trunc(page) || 1);
  const lastPage = Math.max(1, Math.ceil(result.rows.length / safeLimit));
  if (lastPage === safePage) return null;

  return getOfflineHadithBookPage(slug, lastPage, limit, locale);
}

async function getOfflineHadithByNumber(
  slug: string,
  number: number,
): Promise<Hadith | null> {
  try {
    const snapshot = await loadOfflineHadithSnapshot();
    const result = getOfflineHadithRowsForBook(snapshot, slug);
    const row = result?.rows.find(item => Number(item.hadith_number) === number);
    return row ? mapDbHadith(row) : null;
  } catch (error) {
    console.error("[hadith-service] Offline single hadith unavailable:", error);
    return null;
  }
}

async function searchOfflineHadith(query: string): Promise<Hadith[]> {
  try {
    const normalizedQuery = normalizeArabicSearchText(query);
    if (!normalizedQuery) return [];
    const snapshot = await loadOfflineHadithSnapshot();
    return snapshot.hadiths
      .filter(row =>
        normalizeArabicSearchText(row.text_ar).includes(normalizedQuery) ||
        Boolean(row.text_en && normalizeArabicSearchText(row.text_en).includes(normalizedQuery)),
      )
      .slice(0, 50)
      .map(row => mapDbHadith(row));
  } catch (error) {
    console.error("[hadith-service] Offline hadith search unavailable:", error);
    return [];
  }
}

export async function getHadithBooks(locale: Locale = "ar"): Promise<HadithBook[]> {
  const dbBooks = await readSupabase<DbHadithBook[]>(
    "/rest/v1/hadith_books?select=id,slug,name_ar,name_en,hadith_count,coverage_note&order=slug.asc",
  );
  if (dbBooks?.length) return dbBooks.map((book) => mapDbHadithBook(book, locale));

  // THE ORDER, and why it is this order.
  //
  // The database first, then the D1 mirror, then the bundled snapshot - and never the network. On
  // 22 December /hadith/abudawud/3 answered a visitor with 1102 because a 402 from the gateway was
  // treated as a reason to call an external hadith API from inside the request, and because the
  // snapshot it might have used instead is 38.5 MB of JSON whose parse alone measured 527 ms of CPU
  // (see src/lib/hadith-mirror-d1.ts). The mirror is the cheap half of that: two indexed reads.
  const mirrored = await readMirrorHadithBooks();
  if (mirrored?.length) {
    return mirrored.map((book) => ({
      id: book.slug,
      slug: book.slug,
      name: resolveHadithBookName(book.name_ar, book.name_en ?? undefined, locale),
      nameAr: book.name_ar,
      nameEn: book.name_en ?? undefined,
      available: book.hadith_count ?? 0,
      coverageNote: book.coverage_note?.trim() || undefined,
    }));
  }

  // A null result is a transport/configuration failure, unlike a successful empty array. In the
  // failure case, prefer the last published local snapshot. This is the remaining place the
  // snapshot is parsed on a request path; it leaves once the mirror has been warmed.
  if (dbBooks === null) {
    try {
      const local = await getOfflineHadithBooks(locale);
      if (local.length > 0) return local;
    } catch (error) {
      console.error("[hadith-service] Offline book catalogue unavailable:", error);
    }
  }

  // Nothing answered. The first version of this returned an empty array, and that is the worst of
  // the possible answers - it renders as a library with no books, logs no failure, and tells a
  // reader the books are gone rather than that we could not reach them. The page's error boundary
  // is the honest surface: "something went wrong" says come back, an empty shelf does not.
  console.error(
    "[hadith-service] no book catalogue from any source: database read failed, the D1 mirror was empty, and the offline snapshot was unreadable",
  );
  throw new ServiceError(
    "The hadith library could not be loaded from any source. Please try again shortly.",
    "HADITH_BOOKS_UNAVAILABLE",
    503,
  );
}

async function getHadithBookImpl(
  slug: string,
  page = 1,
  limit = 20,
  locale: Locale = "ar",
): Promise<HadithResponse<Hadith[]> | null> {
  const clean = slug.trim();
  if (!clean) return null;

  recordHadithReadAttempt();
  const dbBooks = await readSupabase<DbHadithBook[]>(
    `/rest/v1/hadith_books?select=id,slug,name_ar,name_en,hadith_count,coverage_note,source&slug=eq.${encodeURIComponent(clean)}&limit=1`,
  );
  if (dbBooks?.[0]) {
    const from = Math.max(0, (page - 1) * limit);
    const dbHadiths = await readSupabase<DbHadith[]>(
      `/rest/v1/hadiths?select=hadith_number,text_ar,text_en,ref,grade_ar,grade_en&book_id=eq.${dbBooks[0].id}&published=eq.true&order=hadith_sort.asc,hadith_number.asc&offset=${from}&limit=${limit}`,
    );
    if (dbHadiths) {
      const total = dbBooks[0].hadith_count ?? dbHadiths.length;
      return {
        name: locale === "en" && dbBooks[0].name_en ? dbBooks[0].name_en : dbBooks[0].name_ar,
        slug: dbBooks[0].slug,
        total,
        pagination: makePagination(page, limit, total),
        coverageNote: dbBooks[0].coverage_note?.trim() || undefined,
        source: dbBooks[0].source?.trim() || undefined,
        data: dbHadiths.map((hadith) => mapDbHadith(hadith, clean)),
      };
    }
    // The book exists and its rows did not arrive: the mirror, then the snapshot, then nothing.
    const mirrored = await mirroredBookPage(clean, page, limit, locale);
    if (mirrored) return mirrored;
    const offline = await getOfflineHadithBookPageForFallback(clean, page, limit, locale);
    if (offline) return offline;
    throw hadithUnavailable(clean);
  }

  if (dbBooks === null) {
    const mirrored = await mirroredBookPage(clean, page, limit, locale);
    if (mirrored) return mirrored;
    const offline = await getOfflineHadithBookPageForFallback(clean, page, limit, locale);
    if (offline) return offline;
    throw hadithUnavailable(clean);
  }

  // The database answered and does not know this book. That is a 404, not an outage.
  return null;
}

async function getHadithByNumberImpl(
  book: string,
  number: string | number,
  // The row carries both languages, and the renderer decides which one a reader sees.
  _locale: Locale = "ar",
): Promise<Hadith | null> {
  // The number is text: 2244 and 969b are both numbers a reader can be sent. `numeric` is only for
  // the two fallbacks that cannot address a lettered row (the bundled snapshot and the D1 mirror,
  // both keyed by an integer), and when it is null those fallbacks are skipped rather than answered
  // with a neighbour.
  const raw = hadithNumberSegment(String(number));
  if (!book.trim() || raw === null) return null;
  const numeric = /^[0-9]+$/.test(raw) ? Number(raw) : null;

  recordHadithReadAttempt();
  const dbBooks = await readSupabase<Pick<DbHadithBook, "id">[]>(
    `/rest/v1/hadith_books?select=id&slug=eq.${encodeURIComponent(book)}&limit=1`,
  );
  if (dbBooks?.[0]) {
    const dbHadiths = await readSupabase<DbHadith[]>(
      `/rest/v1/hadiths?select=hadith_number,text_ar,text_en,ref,grade_ar,grade_en&book_id=eq.${dbBooks[0].id}&hadith_number=eq.${encodeURIComponent(raw)}&published=eq.true&limit=1`,
    );
    if (dbHadiths) {
      // The database answered: no row at this number is a 404, not an outage.
      return dbHadiths[0] ? mapDbHadith(dbHadiths[0], book) : null;
    }
    const mirrored = numeric === null ? null : await readMirrorHadith(book, numeric);
    if (mirrored) return mapMirrorHadith(mirrored, book);
    const offline = numeric === null ? null : await getOfflineHadithByNumber(book, numeric);
    if (offline) return offline;
    throw hadithUnavailable(book);
  }

  if (dbBooks === null) {
    const mirrored = numeric === null ? null : await readMirrorHadith(book, numeric);
    if (mirrored) return mapMirrorHadith(mirrored, book);
    const offline = numeric === null ? null : await getOfflineHadithByNumber(book, numeric);
    if (offline) return offline;
    throw hadithUnavailable(book);
  }

  // The database answered and does not know this book. That is a 404, not an outage.
  return null;
}

/** The one honest failure when every source is closed. A 503, not a 404 and not a guess. */
function hadithUnavailable(book: string): ServiceError {
  console.error(
    `[hadith-service] no source answered for ${book}: database read failed, the D1 mirror was empty, and the offline snapshot was unreadable`,
  );
  return new ServiceError(
    "This hadith could not be loaded right now. Please try again shortly.",
    "HADITH_UNAVAILABLE",
    503,
  );
}

/** One page of one book from the D1 mirror, shaped like the database's own answer. */
async function mirroredBookPage(
  slug: string,
  page: number,
  limit: number,
  _locale: Locale,
): Promise<HadithResponse<Hadith[]> | null> {
  const safePage = Math.max(1, Math.trunc(page) || 1);
  const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit) || 20));
  const mirrored = await readMirrorHadithPage(slug, (safePage - 1) * safeLimit, safeLimit);
  if (!mirrored) return null;
  return {
    name: slug,
    slug,
    total: mirrored.total,
    pagination: makePagination(safePage, safeLimit, mirrored.total),
    // The mirror holds the snapshot's copy of each book, not the book: the header says so and
    // drops the totals that belong to the book rather than to the copy (see hadith-book-facts).
    fromSnapshot: true,
    data: mirrored.rows.map((row) => mapMirrorHadith(row, slug)),
  };
}

/** A mirror row as the rest of the app knows a hadith. */
export function mapMirrorHadith(row: MirrorHadithRow, bookSlug?: string): Hadith {
  const english = row.text_en?.trim() || undefined;
  return {
    number: row.hadith_number,
    arab: row.text_ar,
    english,
    contentLocale: english ? "en" : "ar",
    id: String(row.hadith_number),
    ...(bookSlug ? { bookSlug } : {}),
    gradeAr: cleanHadithGrade(row.grade_ar),
    gradeEn: cleanHadithGrade(row.grade_en),
    degreeBadge: degreeBadge(cleanHadithGrade(row.grade_ar)),
  };
}

/**
 * Which corpus answered a hadith search.
 *
 * `snapshot` means the live table did not answer and the bundled offline snapshot did. The
 * reader has to be told: the snapshot holds a fraction of the published rows, so an answer
 * from it is partial, and a partial answer presented as a full one is worse than a busy
 * message. The search surface carries this through to the response and renders it.
 */
export type HadithSearchSource = "database" | "snapshot";

export async function searchHadithWithSource(
  query: string,
  // Unused since the provider ladder went: a search answer is rows from the database or the
  // snapshot, and both carry both languages. Kept in the signature so every caller is unchanged.
  _locale: Locale = "ar",
): Promise<{ rows: Hadith[]; source: HadithSearchSource }> {
  const q = query.trim();
  // An empty query never reaches a source, so there is no fallback to report.
  if (!q) return { rows: [], source: "database" };

  const safeQuery = normalizeArabicSearchText(q).slice(0, 100);
  if (!safeQuery) return { rows: [], source: "database" };
  recordHadithReadAttempt();
  const dbHadiths = await readSupabase<DbHadith[]>(
    `/rest/v1/hadiths?select=hadith_number,text_ar,text_en,ref,grade_ar,grade_en,hadith_books(slug,name_ar)&published=is.true&searchable_normalized=plfts(simple).${encodeURIComponent(safeQuery)}&order=hadith_number.asc&limit=50`,
  );
  if (dbHadiths) {
    // A successful empty DB result is authoritative: do not query a stale copy, which could
    // re-expose hidden content.
    return { rows: dbHadiths.map(mapDbHadith), source: "database" };
  }

  const offlineMatches = await searchOfflineHadith(q);
  if (offlineMatches.length > 0) {
    recordHadithSnapshotFallback("search", "database read failed; answered from the bundled snapshot");
    return { rows: offlineMatches, source: "snapshot" };
  }

  // Search degrades to "no results" rather than an error page: the books page is where the honest
  // failure belongs, and a search box that returns nothing is a better answer than a page that
  // breaks. Nothing here reaches the network any more - the provider ladder that used to fill this
  // gap was up to four external calls in one request (see the comment this replaces in #1838's
  // sibling change), which is the whole CPU budget spent on the case where it is worst.
  console.error("[hadith-service] search could not read the database or the snapshot; answering with no results");
  return { rows: [], source: "snapshot" };

}

/** How many hadiths the bundled snapshot actually holds, for telling a reader how partial an answer is. */
export async function offlineHadithSnapshotRowCount(): Promise<number | null> {
  try {
    const snapshot = await loadOfflineHadithSnapshot();
    return snapshot.hadiths.length;
  } catch {
    return null;
  }
}

export async function searchHadith(query: string, locale: Locale = "ar"): Promise<Hadith[]> {
  return (await searchHadithWithSource(query, locale)).rows;
}

// generateMetadata and the page body ask for the same book and hadith, so without
// per-request memoization one hadith view makes four Supabase round trips where two
// will do. cache() scopes the memoization to a single request and never across them.
export const getHadithBook = cache(getHadithBookImpl);
export const getHadithByNumber = cache(getHadithByNumberImpl);

/**
 * The hadith pages a build will prerender, in the same window the sitemap covers.
 *
 * One thousand, not the 36,370 published rows: the REST layer caps a response at 1,000 anyway, and
 * the point of the first step is to move pages that already have a sitemap URL off the Worker rather
 * than to add URLs. Widening is a separate decision that needs the build cost and the crawl numbers.
 */
export const HADITH_PRERENDER_LIMIT = 1000;

/**
 * Whether this build bakes the thousand hadith detail pages.
 *
 * Deploy-only, and the flag is read here rather than in the page so a build that does not set it
 * never issues the query at all. Measured on 2026-12-18: the project logs showed 748,703 reads of
 * `hadiths` in 24 hours, one per prerendered page per build, because 568 Quality Gate and 555 CI
 * Mirror runs each built the corpus - roughly a thousand rows per pull request, for content that
 * changes rarely. The deploy build still sets this and still bakes the pages; a gate build now
 * renders them on demand instead, and the route has no `dynamicParams = false`, so nothing 404s.
 */
// The segment rule lives in @/lib/hadith-number: it is a regex the route needs and the service must
// not disagree with, and importing this file for it would drag the Supabase client into the edge
// bundle for eight characters of pattern.
export { HADITH_NUMBER_SEGMENT, hadithNumberSegment } from "@/lib/hadith-number";

export const HADITH_PRERENDER_ENABLED = process.env.HADITH_PRERENDER === "1";

export type HadithPrerenderTarget = { book: string; id: string };

export async function getHadithPrerenderTargets(
  limit: number = HADITH_PRERENDER_LIMIT,
): Promise<HadithPrerenderTarget[]> {
  if (!HADITH_PRERENDER_ENABLED) return [];
  // Ordered by id, the primary key: the same thousand rows come back on every fetch, so a build's
  // prerender set is stable and the query stays on the index.
  const rows = await supabaseServerContentRequest<{ hadith_number: string; hadith_books: { slug: string } | null }[]>(
    `/rest/v1/hadiths?select=hadith_number,hadith_books(slug)&published=eq.true&order=id.asc&limit=${limit}`,
  ).catch((): { hadith_number: string; hadith_books: { slug: string } | null }[] => []);
  return rows
    .filter((row) => row.hadith_books?.slug && row.hadith_number)
    .map((row) => ({ book: row.hadith_books!.slug, id: String(row.hadith_number) }));
}

