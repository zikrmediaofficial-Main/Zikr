import "server-only";
import { recordHadithReadAttempt, recordHadithSnapshotFallback } from "./hadith-fallback-health";

import { cache } from "react";
import { hadithRowCollectionName, hadithRowCollectionSlug } from "@/features/search/services/hadith-result-link";

import { hadithNumberSegment } from "@/lib/hadith-number";
import { readPublicJson, readPublicText } from "@/lib/server/public-asset";
import { normalizeArabicSearchText } from "@/lib/search/arabic-normalization";

import { getServerEnv } from "@/lib/env";
import { safeApiFetch } from "@/lib/services/http";
import { supabaseServerContentRequest } from "@/lib/supabase/server";
import { ServiceError } from "@/lib/types/common";
import { cleanHadithGrade, degreeBadge, resolveHadithBookName, type Hadith, type HadithBook, type HadithResponse } from "@/features/hadith/types/hadith";
import {
  createOfflineHadithSnapshotLoader,
  getOfflineHadithRowsForBook,
  normalizeOfflineHadithSnapshot,
  type OfflineHadithBookRecord,
} from "@/features/hadith/services/offline-hadith-loader";
import { shouldFallbackToExternalHadith } from "@/features/hadith/services/database-fallback-policy";
import { planHadithHydration } from "@/lib/offline-hadith-plan";
import type { Locale } from "@/lib/i18n";
import type { PaginationMeta } from "@/lib/types/common";

const HADITH_API_BASE =
  getServerEnv().HADITH_API_BASE_URL || "https://ummahapi.com/api/hadith";

/**
 * The external hadith API is a fallback, never the source of truth, so it gets one bounded
 * attempt. safeApiFetch defaults to a 10s timeout with two retries - up to 30 seconds on a
 * request path - and this is the only branch on the hadith routes that can run that long.
 * On 15 Dec the family produced 53 edge 504s and 31 client-closed 499s in the 09:00-10:00Z
 * hour while every cached page answered in single-digit milliseconds, and the ladder is the
 * explanation that fits: the database read fails under pressure, and the fallback then waits
 * on a second network hop that nobody bounded.
 */
const EXTERNAL_FALLBACK_BUDGET = { timeout: 5000, retries: 0 } as const;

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


type UmmahCollection = {
  key?: string;
  name?: string;
  arabic_name?: string;
  total_hadiths?: number;
};

type UmmahHadith = {
  id?: string;
  hadithnumber?: number | string;
  arabic?: string;
  text_ar?: string;
  hadith_english?: string;
  english?: string;
  text_en?: string;
};

type UmmahBooksResponse = {
  success?: boolean;
  data?: { collections?: UmmahCollection[] };
};

type UmmahCollectionResponse = {
  success?: boolean;
  data?: {
    collection?: string;
    collection_name?: string;
    page?: number;
    limit?: number;
    total?: number;
    hadiths?: UmmahHadith[];
  };
};

type UmmahSingleResponse = {
  success?: boolean;
  data?: UmmahHadith;
};

async function readSupabase<T>(path: string): Promise<T | null> {
  try {
    return await supabaseServerContentRequest<T>(path);
  } catch (error) {
    console.error(
      "[hadith-service] Supabase content read failed; falling back to external API:",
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

function mapUmmahBook(book: UmmahCollection, locale: Locale = "ar"): HadithBook | null {
  const slug = book.key?.trim();
  if (!slug) return null;

  return {
    id: slug,
    slug,
    name: locale === "en" ? (book.name || book.arabic_name || slug) : (book.arabic_name || book.name || slug),
    available: Number(book.total_hadiths) || 0,
  };
}

function mapUmmahHadith(hadith: UmmahHadith): Hadith | null {
  const rawNumber = Number(hadith.hadithnumber);
  const arab = hadith.arabic || hadith.text_ar;
  const english = hadith.hadith_english || hadith.english || hadith.text_en;
  if (!Number.isFinite(rawNumber) || !arab) return null;

  const translated = english?.trim() || undefined;
  return {
    number: rawNumber,
    arab,
    english: translated,
    contentLocale: translated ? "en" : "ar",
    id: hadith.id || String(rawNumber),
  };
}

async function getUmmahBooks(locale: Locale = "ar"): Promise<HadithBook[]> {
  const { data, error } = await safeApiFetch<UmmahBooksResponse>(
    `${HADITH_API_BASE.replace(/\/$/, "")}/collections`,
    EXTERNAL_FALLBACK_BUDGET,
  );
  if (error || !data?.success) return [];

  return (data.data?.collections ?? [])
    .map((book) => mapUmmahBook(book, locale))
    .filter((book): book is HadithBook => Boolean(book));
}

async function getUmmahBook(
  slug: string,
  page: number,
  limit: number,
  _locale: Locale = "ar",
): Promise<HadithResponse<Hadith[]> | null> {
  const params = new URLSearchParams({
    limit: String(limit),
    page: String(page),
  });
  const { data, error } = await safeApiFetch<UmmahCollectionResponse>(
    `${HADITH_API_BASE.replace(/\/$/, "")}/${encodeURIComponent(slug)}?${params.toString()}`,
    EXTERNAL_FALLBACK_BUDGET,
  );
  const collection = data?.data;
  if (error || !data?.success || !collection) return null;

  const mapped = (collection.hadiths ?? [])
    .map(mapUmmahHadith)
    .filter((hadith): hadith is Hadith => Boolean(hadith));
  const total = Number(collection.total) || mapped.length;
  const pagination: PaginationMeta = {
    currentPage: Number(collection.page) || page,
    pageSize: Number(collection.limit) || limit,
    totalItems: total,
    totalPages: Math.max(
      1,
      Math.ceil(total / (Number(collection.limit) || limit)),
    ),
  };

  return {
    name: collection.collection_name || slug,
    slug: collection.collection || slug,
    total,
    pagination,
    data: mapped,
  };
}

async function getUmmahHadithByNumber(
  book: string,
  number: number,
  _locale: Locale = "ar",
): Promise<Hadith | null> {
  const { data, error } = await safeApiFetch<UmmahSingleResponse>(
    `${HADITH_API_BASE.replace(/\/$/, "")}/${encodeURIComponent(book)}/${number}`,
    EXTERNAL_FALLBACK_BUDGET,
  );
  if (error || !data?.success) return null;
  return data.data ? mapUmmahHadith(data.data) : null;
}

export async function getHadithBooks(locale: Locale = "ar"): Promise<HadithBook[]> {
  const dbBooks = await readSupabase<DbHadithBook[]>(
    "/rest/v1/hadith_books?select=id,slug,name_ar,name_en,hadith_count,coverage_note&order=slug.asc",
  );
  if (dbBooks?.length) return dbBooks.map((book) => mapDbHadithBook(book, locale));

  // A null result is a transport/configuration failure, unlike a successful
  // empty array. In the failure case, prefer the last published local snapshot.
  if (dbBooks === null) {
    try {
      const local = await getOfflineHadithBooks(locale);
      if (local.length > 0) return local;
    } catch (error) {
      console.error("[hadith-service] Offline book catalogue unavailable:", error);
    }
  }

  const remote = await getUmmahBooks(locale);
  if (remote.length > 0) return remote;

  // Nothing answered: the database read failed, the local snapshot was unreadable, and the
  // external API returned no books. The first version of this returned an empty array, and that
  // is the worst of the three possible answers - it renders as a library with no books, logs no
  // failure, and tells a reader the books are gone rather than that we could not reach them.
  //
  // So it fails loudly instead. The page's error boundary is the honest surface: a reader who sees
  // "something went wrong" knows to come back, and a reader who sees an empty shelf does not.
  // Measured 2026-12-20: this path is reachable with no database at all (the Supabase restriction
  // from 21 December answers 402 to every read), so it is not a theoretical branch.
  console.error(
    "[hadith-service] no book catalogue from any source: database read failed, the offline snapshot was unreadable, and the external API returned nothing",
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
  if (dbBooks === null) {
    const offline = await getOfflineHadithBookPageForFallback(clean, page, limit, locale);
    if (offline) return offline;
  }
  if (dbBooks?.[0]) {
    const from = Math.max(0, (page - 1) * limit);
    const dbHadiths = await readSupabase<DbHadith[]>(
      `/rest/v1/hadiths?select=hadith_number,text_ar,text_en,ref,grade_ar,grade_en&book_id=eq.${dbBooks[0].id}&published=eq.true&order=hadith_sort.asc,hadith_number.asc&offset=${from}&limit=${limit}`,
    );
    const total = dbBooks[0].hadith_count ?? dbHadiths?.length ?? 0;
    const pagination: PaginationMeta = {
      currentPage: page,
      pageSize: limit,
      totalItems: total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };

    if (!shouldFallbackToExternalHadith(dbHadiths)) {
      const mappedData = dbHadiths.map((hadith) => mapDbHadith(hadith, clean));
      let remoteByNumber = new Map<number, Hadith>();
      if (locale === "en" && mappedData.some((hadith) => !hadith.english?.trim())) {
        const remoteLocalized = await getUmmahBook(clean, page, limit, "en");
        remoteByNumber = new Map((remoteLocalized?.data ?? []).map((hadith) => [hadith.number, hadith]));
      }
      const localizedData = mappedData.map((hadith) => {
        const remote = remoteByNumber.get(hadith.number);
        if (locale === "en" && !hadith.english?.trim() && remote?.english?.trim()) {
          return { ...hadith, english: remote.english, contentLocale: "en" as const };
        }
        return hadith;
      });
      return {
        name: locale === "en" && dbBooks[0].name_en ? dbBooks[0].name_en : dbBooks[0].name_ar,
        slug: dbBooks[0].slug,
        total,
        pagination,
        coverageNote: dbBooks[0].coverage_note?.trim() || undefined,
        source: dbBooks[0].source?.trim() || undefined,
        data: localizedData,
      };
    }

    const offline = await getOfflineHadithBookPageForFallback(clean, page, limit, locale);
    if (offline) return offline;

    // No snapshot for this book at all: the external API is the only source left, and it gets
    // one bounded attempt rather than a ladder.
    const remoteLocalized = await getUmmahBook(clean, page, limit, locale);
    if (remoteLocalized) return remoteLocalized;
  }

  return getUmmahBook(clean, page, limit, locale);
}

async function getHadithByNumberImpl(
  book: string,
  number: string | number,
  locale: Locale = "ar",
): Promise<Hadith | null> {
  // The number is text: 2244 and 969b are both numbers a reader can be sent. `numeric` is only for
  // the two fallbacks that cannot address a lettered row (the bundled snapshot and the external
  // API), and when it is null those fallbacks are skipped rather than answered with a neighbour.
  const raw = hadithNumberSegment(String(number));
  if (!book.trim() || raw === null) return null;
  const numeric = /^[0-9]+$/.test(raw) ? Number(raw) : null;

  const dbBooks = await readSupabase<Pick<DbHadithBook, "id">[]>(
    `/rest/v1/hadith_books?select=id&slug=eq.${encodeURIComponent(book)}&limit=1`,
  );
  if (dbBooks === null && numeric !== null) {
    const offline = await getOfflineHadithByNumber(book, numeric);
    if (offline) return offline;
  }
  if (dbBooks?.[0]) {
    const dbHadiths = await readSupabase<DbHadith[]>(
      `/rest/v1/hadiths?select=hadith_number,text_ar,text_en,ref,grade_ar,grade_en&book_id=eq.${dbBooks[0].id}&hadith_number=eq.${encodeURIComponent(raw)}&published=eq.true&limit=1`,
    );
    if (!shouldFallbackToExternalHadith(dbHadiths)) {
      if (!dbHadiths[0]) return null;
      const mapped = mapDbHadith(dbHadiths[0], book);
      if (locale === "en" && !mapped.english?.trim()) {
        const remote = numeric === null ? null : await getUmmahHadithByNumber(book, numeric, "en");
        if (remote?.english?.trim()) {
          return { ...mapped, english: remote.english, contentLocale: "en" };
        }
      }
      return mapped;
    }
    if (numeric !== null) {
      const offline = await getOfflineHadithByNumber(book, numeric);
      if (offline) return offline;
    }
  }

  return numeric === null ? null : getUmmahHadithByNumber(book, numeric, locale);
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
  locale: Locale = "ar",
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
  if (!shouldFallbackToExternalHadith(dbHadiths)) {
    // A successful empty DB result is authoritative: do not query the external
    // catalogue or stale offline snapshot, which could re-expose hidden content.
    return { rows: dbHadiths.map(mapDbHadith), source: "database" };
  }

  const offlineMatches = await searchOfflineHadith(q);
  if (offlineMatches.length > 0) {
    recordHadithSnapshotFallback("search", "database read failed; answered from the bundled snapshot");
    return { rows: offlineMatches, source: "snapshot" };
  }

  // Search degrades to "no results" rather than an error page: getHadithBooks now throws when no
  // source answers, and a search box that returns nothing is a better answer than a page that
  // breaks. The books page itself is where the honest failure belongs.
  const books = await getHadithBooks(locale).catch((error): HadithBook[] => {
    console.error("[hadith-service] search could not read the book catalogue:", error);
    return [];
  });
  const seedBooks = books.slice(0, 3);
  const normalizedQuery = normalizeArabicSearchText(q);
  const collections = await Promise.all(
    seedBooks.map(book => getHadithBook(book.id, 1, 50, locale)),
  );
  return {
    rows: collections
      .flatMap((collection, index) =>
        (collection?.data ?? []).map((item) => ({ ...item, bookSlug: seedBooks[index]?.slug ?? seedBooks[index]?.id })),
      )
      .filter((item) => {
        const haystack = locale === "en" ? item.english : item.arab;
        return Boolean(
          haystack && normalizeArabicSearchText(haystack).includes(normalizedQuery),
        ) || item.id?.toLowerCase().includes(q.toLowerCase());
      }),
    source: "snapshot",
  };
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

