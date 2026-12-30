import "server-only";

import { readPublicJson, readPublicText } from "@/lib/server/public-asset";
import {
  supabaseServerAdminRequest,
  supabaseServerAnonRequest,
  supabaseServerContentRequest,
} from "@/lib/supabase/server";
import { databaseReadsDisabled } from "@/lib/supabase/read-availability";
import type { Surah, Ayah, Reciter, QuranTafsirSource } from "@/features/quran/types/quran";
import { normalizeArabicSearchText } from "@/lib/search/arabic-normalization";
import { getServerEnv } from "@/lib/env";
import {
  reciters as fallbackReciters,
  surahs as fallbackSurahs,
} from "@/features/quran/data/fallback";
import {
  mapDbSurah,
  mapDbAyah,
  mapDbReciter,
  type DbSurah,
  type DbAyah,
  type DbReciter,
  type DbTafsir,
  type Locale,
} from "./quran";
import { isAllowedQuranAudioUrl, isValidQuranAudioDownloadRequest } from "./audio-download-policy";

/**
 * How long a stored reciter list stays fresh.
 *
 * An hour rather than a day, and the reason is the one thing that can go wrong here: the cache
 * stores whatever the read returned, so an empty list read while the table was briefly empty would
 * be served for as long as the entry lives. An hour bounds that mistake to an hour, and the list
 * changes when the catalogue changes, which is not an hourly event. The cache rewrites a key at
 * most once an hour anyway (its refresh floor), so this TTL and that floor agree.
 */
const RECITER_LIST_TTL_SECONDS = 3_600;

/** Prefer server-only reads in Production; Preview/Development intentionally use the public read path. */
const quranDbRequest = async <T>(
  path: string,
  publicFallbackPath: string = path,
  revalidateSeconds: number = 86400,
): Promise<T> => {
  const options = {
    retries: 1,
    cache: "force-cache" as const,
    next: { revalidate: revalidateSeconds },
  };
  // The wait follows the role, and it is written at the call so it is read next to the role it
  // belongs to: the service-role read runs with a 120s statement_timeout and can afford 15s,
  // while the public fallback runs as `anon` with 3s. Waiting 15s on that path can only end in a
  // client timeout that hides the error the database actually raised.
  const SERVICE_TIMEOUT_MS = 15_000;
  const PUBLIC_TIMEOUT_MS = 2_500;

  if (!getServerEnv().SUPABASE_SERVICE_ROLE_KEY) {
    return supabaseServerAnonRequest<T>(publicFallbackPath, { ...options, timeoutMs: PUBLIC_TIMEOUT_MS });
  }

  try {
    return await supabaseServerAdminRequest<T>(path, { ...options, timeoutMs: SERVICE_TIMEOUT_MS });
  } catch (adminError) {
    console.warn(
      "[quran-server] admin read unavailable; trying public read:",
      adminError instanceof Error ? adminError.message : "unknown error",
    );
    return supabaseServerAnonRequest<T>(publicFallbackPath, { ...options, timeoutMs: PUBLIC_TIMEOUT_MS });
  }
};

type LocalQuranRow = {
  id: string;
  surah_id: number;
  ayah_number: number;
  text_ar: string;
  text_en: string | null;
  text_en_edition?: string | null;
  text_uthmani: string | null;
  text_simple: string | null;
  page: number | null;
  juz: number | null;
  hizb: number | null;
  rub: number | null;
  sajda: boolean | null;
};

// Resolved rows only: a cached promise does not survive a reused isolate.
let localCorpus: LocalQuranRow[] | null = null;

async function loadLocalQuranCorpus(): Promise<LocalQuranRow[]> {
  if (localCorpus) return localCorpus;
  const raw = await readPublicText("quran/mushaf-hafs.json");
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.length !== 6236) {
    throw new Error(
      `Local Quran corpus is invalid: expected 6236 ayahs, received ${Array.isArray(parsed) ? parsed.length : 0}`,
    );
  }
  localCorpus = parsed as LocalQuranRow[];
  return localCorpus;
}

const BASMALA_PREFIXES = [
  "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ",
  "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ",
];

function getDisplayedLocalArabicText(row: LocalQuranRow): string {
  let text = row.text_uthmani ?? row.text_ar;
  if (row.ayah_number === 1 && row.surah_id !== 1 && row.surah_id !== 9) {
    for (const prefix of BASMALA_PREFIXES) {
      if (text.startsWith(prefix)) {
        text = text.slice(prefix.length).trim();
        break;
      }
    }
  }
  return text;
}

function mapLocalAyah(
  row: LocalQuranRow,
  locale: Locale,
): Ayah {
  const displayArabic = getDisplayedLocalArabicText(row);
  return mapDbAyah(
    {
      id: row.id,
      surah_id: row.surah_id,
      ayah_number: row.ayah_number,
      text_ar: displayArabic,
      text_en: row.text_en,
      text_en_edition: row.text_en_edition ?? null,
      text_uthmani: displayArabic,
      text_simple: row.text_simple,
      page: row.page,
      juz: row.juz,
      hizb: row.hizb,
      rub: row.rub,
      sajda: row.sajda,
    },
    locale,
  );
}

async function getLocalSurahRows(surahId: number): Promise<LocalQuranRow[]> {
  const corpus = await loadLocalQuranCorpus();
  const rows = corpus
    .filter((row) => row.surah_id === surahId)
    .sort((a, b) => a.ayah_number - b.ayah_number);

  if (!rows.length) return [];
  return rows;
}

function getFallbackSurahs(locale: Locale): Surah[] {
  return fallbackSurahs.map((surah) => ({
    number: surah.id,
    name: locale === "en" ? surah.nameEn : surah.nameAr,
    englishName: surah.nameEn,
    englishNameTranslation: surah.nameEn,
    revelationType: surah.revelationPlace === "medinan" ? "Medinan" : "Meccan",
    numberOfAyahs: surah.ayahCount,
  }));
}

/**
 * Local-corpus-first Quran Service (Server-Only)
 * The complete Quran corpus is tracked in Git and deployed with the app.
 * Supabase remains a compatibility fallback for exceptional legacy states.
 */

export async function getAllSurahsFromDb(
  locale: Locale = "ar"
): Promise<Surah[] | null> {
  try {
    const corpus = await loadLocalQuranCorpus();
    const counts = new Map<number, number>();
    for (const row of corpus) {
      counts.set(row.surah_id, (counts.get(row.surah_id) ?? 0) + 1);
    }
    if (counts.size === 114 && corpus.length === 6236) {
      return getFallbackSurahs(locale).map((surah) => ({
        ...surah,
        numberOfAyahs: counts.get(surah.number) ?? surah.numberOfAyahs,
      }));
    }
  } catch (error) {
    console.error("[quran-server] local Quran corpus unavailable; falling back to Supabase:", error);
  }

  try {
    const dbSurahs = await quranDbRequest<DbSurah[]>(
      "/rest/v1/quran_surahs?select=id,name_ar,name_en,name_translation,revelation_place,ayahs_count&order=id.asc"
    );

    if (dbSurahs?.length !== 114) {
      console.error(`[quran-server] Incomplete Quran catalog: ${dbSurahs?.length ?? 0}/114`);
      return getFallbackSurahs(locale);
    }
    return dbSurahs.map(surah => mapDbSurah(surah, locale));
  } catch (error) {
    console.error("[quran-server] canonical Supabase surah catalog unavailable:", error);
    return getFallbackSurahs(locale);
  }
}

export async function getSurahMetaFromDb(
  surahId: number,
  locale: Locale = "ar"
): Promise<Surah | null> {
  try {
    const rows = await getLocalSurahRows(surahId);
    const fallback = getFallbackSurahs(locale).find((surah) => surah.number === surahId) ?? null;
    if (fallback && rows.length) {
      return { ...fallback, numberOfAyahs: rows.length };
    }
  } catch (error) {
    console.error(`[quran-server] local metadata failed for ${surahId}:`, error);
  }

  try {
    const dbSurahs = await quranDbRequest<DbSurah[]>(
      `/rest/v1/quran_surahs?id=eq.${surahId}&select=id,name_ar,name_en,name_translation,revelation_place,ayahs_count&limit=1`
    );
    if (dbSurahs?.[0]) return mapDbSurah(dbSurahs[0], locale);
    return getFallbackSurahs(locale).find((surah) => surah.number === surahId) ?? null;
  } catch (error) {
    console.error(
      `[quran-server] getSurahMetaFromDb failed for ${surahId}:`,
      error
    );
    return getFallbackSurahs(locale).find((surah) => surah.number === surahId) ?? null;
  }
}

export async function getSurahFromDb(
  surahId: number,
  locale: Locale = "ar"
): Promise<{ surah: Surah; ayahs: Ayah[] } | null> {
  if (locale !== "en") {
    try {
      const rows = await getLocalSurahRows(surahId);
      const fallback = getFallbackSurahs(locale).find((surah) => surah.number === surahId) ?? null;
      if (fallback && rows.length === fallback.numberOfAyahs) {
        return {
          surah: { ...fallback, numberOfAyahs: rows.length },
          ayahs: rows.map((row) => mapLocalAyah(row, locale)),
        };
      }
    } catch (error) {
      console.error(`[quran-server] local Quran surah ${surahId} unavailable:`, error);
    }
  }

  try {
    const dbSurahs = await quranDbRequest<DbSurah[]>(
      `/rest/v1/quran_surahs?id=eq.${surahId}&select=id,name_ar,name_en,name_translation,revelation_place,ayahs_count`
    );
    if (!dbSurahs?.[0]) return null;

    const dbAyahs = await quranDbRequest<DbAyah[]>(
      `/rest/v1/quran_ayahs?surah_id=eq.${surahId}&select=id,surah_id,ayah_number,text_ar,text_en,text_en_edition,text_uthmani,text_simple,page,juz,hizb,rub,sajda&order=ayah_number.asc`
    );

    return {
      surah: mapDbSurah(dbSurahs[0], locale),
      ayahs: (dbAyahs ?? []).map(ayah => mapDbAyah(ayah, locale)),
    };
  } catch (error) {
    console.error(`[quran-server] canonical Supabase surah ${surahId} unavailable:`, error);
    return null;
  }
}

const AYAH_SEARCH_COLUMNS =
  "id,surah_id,ayah_number,text_ar,text_en,text_en_edition,text_uthmani,text_simple,page,juz,hizb,rub,sajda";

/**
 * Builds a Postgres full-text query for the Arabic ayah search.
 *
 * searchable_normalized is a tsvector built from normalize_arabic_search_text,
 * so it already holds the normalized tokens. Two details keep recall usable:
 * each word matches as a prefix, and the Uthmani script drops the long-vowel
 * alif that modern spelling keeps (ٱلصَّٰبِرِينَ tokenizes to الصبرين), so the
 * stripped form is matched as well.
 */
function buildArabicTsQuery(normalized: string): string {
  const words = normalized
    .split(/\s+/)
    .map((word) => word.replace(/[^\p{Script=Arabic}\p{L}\p{N}]/gu, ""))
    .filter(Boolean)
    .slice(0, 8);

  const terms = words.map((word) => {
    const variants = new Set<string>([word]);
    const stripped = word.replace(/(?!^)ا/gu, "");
    if (stripped.length >= 2) variants.add(stripped);
    return `(${[...variants].map((variant) => `${variant}:*`).join(" | ")})`;
  });

  return terms.join(" & ");
}

/**
 * Merge the strip-fold and mapped-fold pages into one list, first occurrence winning.
 *
 * The two columns answer different spellings of the same word, so a row can appear in both and
 * the order within each page is already the canonical surah/ayah order.
 */
function mergeAyahPages(pages: DbAyah[][]): DbAyah[] {
  const seen = new Set<string>();
  const merged: DbAyah[] = [];
  for (const page of pages) {
    for (const row of page ?? []) {
      const key = `${row.surah_id}:${row.ayah_number}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(row);
    }
  }
  return merged.slice(0, 50);
}

/**
 * The two searchable folds of one local ayah, computed once per row.
 *
 * Uthmani orthography writes the long ā of words like الصلاة and الزكاة with a waw carrying a
 * dagger alef. Deleting the mark - what normalizeArabicSearchText does, and what the database's
 * strip column does - leaves الصلوة and الزكوة, which no reader types. Reading the waw and its
 * dagger as one alef leaves الصلاة and الزكاة, which is what they type. The database keeps both
 * folds in two columns for this reason; the local corpus ships one text, so both are computed here
 * and kept beside the row, because this path runs when something else has already failed and
 * normalising 6,236 ayahs twice per search is not a cost it should pay again.
 */
const localAyahFoldCache = new WeakMap<object, { strip: string; mapped: string }>();

function localAyahFolds(row: LocalQuranRow): { strip: string; mapped: string } {
  const cached = localAyahFoldCache.get(row as object);
  if (cached) return cached;
  const text = [
    getDisplayedLocalArabicText(row),
    row.text_ar ?? "",
    row.text_simple ?? "",
    row.text_uthmani ?? "",
    row.text_en ?? "",
  ].join(" ");
  const folds = {
    strip: normalizeArabicSearchText(text),
    mapped: normalizeArabicSearchText(text.replace(/\u0648\u0670/gu, "ا")),
  };
  localAyahFoldCache.set(row as object, folds);
  return folds;
}

/**
 * Verse matches, and whether the empty ones are empty because nothing matched or because the text
 * could not be read.
 *
 * Those two states used to be the same value. An unreadable corpus and a query with no matches both
 * came back as `[]`, so the caller could not tell them apart, and /api/search cached the first as if
 * it were the second - a 200 with an empty array, a minute of it, served with the same source header
 * a real answer carries. The 16b2945e deploy at 05:37Z is what that looks like: three attempts five
 * seconds apart, one cold isolate, one failed corpus load, three empty answers. A caller cannot
 * refuse to cache a state it cannot see, so the read names it.
 */
export type LocalQuranSearchOutcome = {
  rows: Ayah[];
  /** True when the text could not be read at all, so an empty result says nothing about the query. */
  unreadable: boolean;
};

export async function searchLocalQuranOutcome(
  query: string,
  locale: Locale = "ar",
): Promise<LocalQuranSearchOutcome> {
  const cleanQuery = normalizeArabicSearchText(query);
  if (!cleanQuery) return { rows: [], unreadable: false };

  if (locale === "en") {
    // The same condition the content index checks: while the database is not there this read pays
    // its own failure on top of the index's, which is the cost this function was supposed to avoid.
    //
    // Reported as unreadable rather than as no matches, and that is the difference between the two
    // defects this file was carrying. The English verse text lives only in the database; the local
    // corpus is Arabic, so an English reader whose read is skipped has no second source. Answering
    // `[]` told them the Quran does not contain the word.
    if (databaseReadsDisabled()) return { rows: [], unreadable: true };
    try {
      const encoded = encodeURIComponent(query.trim().replace(/[%_*]/g, " "));
      const rows = await quranDbRequest<DbAyah[]>(
        `/rest/v1/quran_ayahs?and=(text_en.not.is.null,text_en.ilike.*${encoded}*)&limit=50&order=surah_id.asc,ayah_number.asc&select=${AYAH_SEARCH_COLUMNS}`,
      );
      return { rows: (rows ?? []).map((row) => mapDbAyah(row, "en")), unreadable: false };
    } catch (error) {
      console.error("[quran-server] English Quran search unavailable:", error);
      return { rows: [], unreadable: true };
    }
  }

  // The Worker has no filesystem, so the corpus read below throws there and the
  // catch returned an empty list: verse search silently matched nothing in
  // production. Query the canonical table the same way the English branch does,
  // and keep the local corpus as the fallback for runtimes that do have files.
  if (!databaseReadsDisabled()) try {
    const tsQuery = buildArabicTsQuery(cleanQuery);
    if (tsQuery) {
      // The stored vectors come in two folds and a word can live in only one of them.
      // private.normalize_arabic_search_text deletes the dagger alef (U+0670), while
      // quran_ayahs.searchable_normalized_mapped reads it as an alef. On 2026-12-14 «الصلاة»
      // matched 0 rows in searchable_normalized and 55 in the mapped column, so the reader was
      // told the most common devotional word in the Quran was not there - and الكتاب, which
      // carries no dagger, matched in the first column and looked fine. Reading both columns
      // and merging the pages is the fix that needs no rebuild of either vector.
      const pages = await Promise.all(
        ["searchable_normalized", "searchable_normalized_mapped"].map((column) =>
          quranDbRequest<DbAyah[]>(
            `/rest/v1/quran_ayahs?${column}=fts.${encodeURIComponent(tsQuery)}&limit=50&order=surah_id.asc,ayah_number.asc&select=${AYAH_SEARCH_COLUMNS}`,
          ).catch(() => [] as DbAyah[]),
        ),
      );
      const rows = mergeAyahPages(pages);
      if (rows.length > 0) {
        return { rows: rows.map((row) => mapDbAyah(row, "ar")), unreadable: false };
      }

      const plainRows = await quranDbRequest<DbAyah[]>(
        `/rest/v1/quran_ayahs?searchable_normalized=plfts.${encodeURIComponent(cleanQuery)}&limit=50&order=surah_id.asc,ayah_number.asc&select=${AYAH_SEARCH_COLUMNS}`,
      );
      // The database answered. An empty answer is an answer: falling through to the bundled
      // corpus after it made "no results" the most expensive outcome this route can have,
      // which is backwards - a miss is the cheapest thing a search should return. Only a read
      // that threw (the catch above) or one that came back null reaches the corpus below.
      if (Array.isArray(plainRows)) {
        // The database answered. An empty answer here is an answer, and it is marked as one.
        return { rows: plainRows.map((row) => mapDbAyah(row, "ar")), unreadable: false };
      }
    }
  } catch (error) {
    console.error("[quran-server] Arabic Quran search unavailable:", error);
  }

  try {
    const corpus = await loadLocalQuranCorpus();
    // Both folds, for the same reason the database keeps two columns: the stored text carries the
    // dagger alef, and deleting it turns الصلاة into الصلوة, which no reader types. Measured
    // 2026-12-19 against a build with the database unreachable: q=الصلاة returned articles and no
    // verses, because only the strip fold was applied here while the database path reads both.
    // Both folds, for the same reason the database keeps two columns: the stored text carries the
    // dagger alef, and deleting it turns الصلاة into الصلوة, which no reader types. Measured on
    // this corpus on 2026-12-19: the strip fold answers «الصبر» (19 ayahs) and the mapped fold
    // answers «الصلاة» (61) and «الزكاة» (28) where the strip fold answers 0 for both. Neither
    // fold answers alone, which is exactly what the database found on 2026-12-14.
    return {
      rows: corpus
        .filter((row) => {
          const folds = localAyahFolds(row);
          return folds.strip.includes(cleanQuery) || folds.mapped.includes(cleanQuery);
        })
        .slice(0, 50)
        .map((row) => mapLocalAyah(row, locale)),
      unreadable: false,
    };
  } catch (error) {
    // The corpus could not be read: an asset subrequest that failed, a missing binding, or an
    // isolate cut short parsing 6,236 rows. The corpus is memoised only after a successful load,
    // so the next request tries again - which is what makes this recoverable instead of sticky.
    console.error("[quran-server] Local Quran search unavailable:", error);
    return { rows: [], unreadable: true };
  }
}

/** The rows alone, for callers that merge verse matches into a larger answer. */
export async function searchLocalQuran(
  query: string,
  locale: Locale = "ar",
): Promise<Ayah[]> {
  return (await searchLocalQuranOutcome(query, locale)).rows;
}

export async function getAyahFromDb(
  surahId: number,
  ayahNumber: number,
  locale: Locale = "ar"
): Promise<Ayah | null> {
  if (locale !== "en") {
    try {
      const rows = await getLocalSurahRows(surahId);
      const local = rows.find((row) => row.ayah_number === ayahNumber);
      if (local) return mapLocalAyah(local, locale);
    } catch (error) {
      console.error(
        `[quran-server] local Quran ayah ${surahId}:${ayahNumber} unavailable:`,
        error
      );
    }
  }

  try {
    const result = await quranDbRequest<DbAyah[]>(
      `/rest/v1/quran_ayahs?surah_id=eq.${surahId}&ayah_number=eq.${ayahNumber}&limit=1&select=id,surah_id,ayah_number,text_ar,text_en,text_en_edition,text_uthmani,text_simple,page,juz,hizb,rub,sajda`
    );

    if (!result?.[0]) return null;
    return mapDbAyah(result[0], locale);
  } catch (error) {
    console.error(
      `[quran-server] getAyahFromDb failed for ${surahId}:${ayahNumber}:`,
      error
    );
    return null;
  }
}

type LocalTafsirRow = {
  surah_id: number;
  ayah_number: number;
  tafsir_ar: string;
  tafsir_en: string | null;
  tafsir_en_name?: string | null;
  tafsir_en_version?: string | null;
  tafsir_en_source?: string | null;
  tafsir_en_source_url?: string | null;
  tafsir_en_retrieved_at?: string | null;
  author: string | null;
};

let localTafsir: LocalTafsirRow[] | null = null;

async function loadLocalTafsir(): Promise<LocalTafsirRow[]> {
  if (localTafsir) return localTafsir;
  const raw = await readPublicText("offline-content/v1/tafsir.json");
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error("Local tafsir corpus is invalid.");
  }
  localTafsir = parsed as LocalTafsirRow[];
  return localTafsir;
}

export type QuranTafsirRecord = DbTafsir & {
  author: string | null;
  source_url: string | null;
  retrieved_at: string | null;
};

export async function getTafsirRecordFromDb(
  surahId: number,
  ayahNumber: number,
): Promise<QuranTafsirRecord | null> {
  try {
    const local = await loadLocalTafsir();
    const localRecord = local.find(
      (row) =>
        row.surah_id === surahId &&
        row.ayah_number === ayahNumber &&
        Boolean(row.tafsir_ar?.trim()),
    );

    if (localRecord) {
      return {
        tafsir_ar: localRecord.tafsir_ar,
        tafsir_en: localRecord.tafsir_en,
        author: localRecord.author,
        source_url: null,
        retrieved_at: null,
      };
    }
  } catch (error) {
    console.error(
      `[quran-server] Local tafsir unavailable for ${surahId}:${ayahNumber}:`,
      error,
    );
  }

  try {
    const result = await quranDbRequest<QuranTafsirRecord[]>(
      `/rest/v1/quran_tafsir?surah_id=eq.${surahId}&ayah_number=eq.${ayahNumber}&order=author.asc&limit=1&select=tafsir_ar,tafsir_en,author,source_url,retrieved_at`,
    );
    return result?.[0] ?? null;
  } catch (error) {
    console.error(
      `[quran-server] getTafsirRecordFromDb failed for ${surahId}:${ayahNumber}:`,
      error,
    );
    return null;
  }
}

export async function getTafsirFromDb(
  surahId: number,
  ayahNumber: number,
  locale: Locale = "ar",
): Promise<string | null> {
  const record = await getTafsirRecordFromDb(surahId, ayahNumber);
  return locale === "en" ? record?.tafsir_en ?? null : record?.tafsir_ar ?? null;
}


/**
 * The English Al-Mukhtasar passage for one ayah, with the edition it came from.
 *
 * The permission from IslamHouse.com / QuranEnc.com requires the source, the translation
 * name and the version number to appear wherever the text appears, so the version travels
 * with the text out of the database rather than being assumed at the view. The offline
 * corpus is preferred when it already carries the edition (that is the copy shipped inside
 * the app for offline reading); otherwise the live table is read, so a published edition
 * shows up without waiting for a new bundle.
 */
export type EnglishTafsirRecord = {
  text: string | null;
  name: string | null;
  version: string | null;
  source: string | null;
  sourceUrl: string | null;
  retrievedAt: string | null;
};

type DbEnglishTafsirRow = {
  tafsir_en: string | null;
  tafsir_en_name: string | null;
  tafsir_en_version: string | null;
  tafsir_en_source: string | null;
  tafsir_en_source_url: string | null;
  tafsir_en_retrieved_at: string | null;
};

export async function getEnglishTafsirFromDb(
  surahId: number,
  ayahNumber: number,
): Promise<EnglishTafsirRecord | null> {
  try {
    const local = await loadLocalTafsir();
    const localRecord = local.find(
      (row) => row.surah_id === surahId && row.ayah_number === ayahNumber,
    );
    if (localRecord?.tafsir_en?.trim() && localRecord.tafsir_en_version?.trim()) {
      return {
        text: localRecord.tafsir_en,
        name: localRecord.tafsir_en_name ?? null,
        version: localRecord.tafsir_en_version,
        source: localRecord.tafsir_en_source ?? null,
        sourceUrl: localRecord.tafsir_en_source_url ?? null,
        retrievedAt: localRecord.tafsir_en_retrieved_at ?? null,
      };
    }
  } catch (error) {
    console.warn(
      `[quran-server] Local English tafsir unavailable for ${surahId}:${ayahNumber}:`,
      error instanceof Error ? error.message : "unknown error",
    );
  }

  try {
    // The page revalidates hourly, so this read follows the same clock. A published
    // edition, or a corrected version number, is visible within the hour instead of
    // sitting behind the day-long cache the catalogue reads use.
    const result = await quranDbRequest<DbEnglishTafsirRow[]>(
      `/rest/v1/quran_tafsir?surah_id=eq.${surahId}&ayah_number=eq.${ayahNumber}&limit=1&select=tafsir_en,tafsir_en_name,tafsir_en_version,tafsir_en_source,tafsir_en_source_url,tafsir_en_retrieved_at`,
      undefined,
      3600,
    );
    const row = result?.[0];
    if (!row?.tafsir_en) return null;
    return {
      text: row.tafsir_en,
      name: row.tafsir_en_name,
      version: row.tafsir_en_version,
      source: row.tafsir_en_source,
      sourceUrl: row.tafsir_en_source_url,
      retrievedAt: row.tafsir_en_retrieved_at,
    };
  } catch (error) {
    console.error(
      `[quran-server] getEnglishTafsirFromDb failed for ${surahId}:${ayahNumber}:`,
      error,
    );
    return null;
  }
}

export async function getTafsirSourcesFromDb(): Promise<QuranTafsirSource[]> {
  try {
    const local = await loadLocalTafsir();
    const byAuthor = new Map<string, QuranTafsirSource>();

    for (const row of local) {
      const author = row.author?.trim();
      if (!author || byAuthor.has(author)) continue;
      byAuthor.set(author, { author, sourceUrl: null });
    }

    if (byAuthor.size > 0) return [...byAuthor.values()];
  } catch (error) {
    console.error("[quran-server] Local tafsir source catalogue unavailable:", error);
  }

  try {
    const rows = await quranDbRequest<
      Array<{ author: string | null; source_url: string | null }>
    >(
      "/rest/v1/quran_tafsir?select=author,source_url&order=author.asc&limit=200",
    );

    const byAuthor = new Map<string, QuranTafsirSource>();
    for (const row of rows ?? []) {
      const author = row.author?.trim();
      if (!author || byAuthor.has(author)) continue;
      byAuthor.set(author, { author, sourceUrl: row.source_url ?? null });
    }

    return [...byAuthor.values()];
  } catch (error) {
    console.error("[quran-server] getTafsirSourcesFromDb failed:", error);
    return [];
  }
}

/**
 * The reciter list, read through the public-content wrapper so the D1 read cache can hold it.
 *
 * The list is public and session-independent, and three callers read it on a request path:
 * /settings, /profile and /api/quran/reciters. It went through quranDbRequest, which reads with
 * the admin key and then the anon key, and neither of those sets the contentCache marker, so the
 * read cache never saw it: every render issued a 38 KB PostgREST read that the origin took ~300 ms
 * to answer. supabaseServerContentRequest is the wrapper that opts a read in, and
 * /rest/v1/quran_reciters is on the cache's allowlist, so the body is stored once and served from
 * D1 after that. A read the cache cannot answer still falls through to the live read exactly as
 * before (content-read-cache-d1.ts, rule 2), so this cannot take the list away from a page.
 */
export async function getRecitersFromDb(): Promise<Reciter[] | null> {
  try {
    const dbReciters = await supabaseServerContentRequest<DbReciter[]>(
      "/rest/v1/quran_reciters?select=id,code,name_ar,name_en,base_url_template&order=name_en.asc",
      { cache: "force-cache", next: { revalidate: RECITER_LIST_TTL_SECONDS } },
    );

    if (!dbReciters?.length) return null;
    return dbReciters.map(mapDbReciter);
  } catch (error) {
    console.error("[quran-server] getRecitersFromDb failed:", error);
    return null;
  }
}


export type QuranAudioRecord = {
  audio_url: string | null;
  source_url: string | null;
  retrieved_at: string | null;
};

type QuranAudioDbRow = QuranAudioRecord & {
  storage_url?: string | null;
  storage_status?: "pending" | "uploading" | "ready" | "failed" | "external" | null;
  storage_path?: string | null;
};

export async function getQuranAudioFromDb(
  surahId: number,
  reciterCode: string,
): Promise<
  | { audio: QuranAudioRecord; reason?: undefined }
  | { audio: null; reason: string }
> {
  if (!isValidQuranAudioDownloadRequest(surahId, reciterCode)) {
    return { audio: null, reason: "invalid_audio_request" };
  }

  const candidates = [...new Set([
    reciterCode,
    reciterCode.replace(/^ar\./i, ""),
    `ar.${reciterCode.replace(/^ar\./i, "")}`,
  ])];

  try {
    const reciters = await quranDbRequest<Array<{
      id: string;
      code: string | null;
      base_url_template: string | null;
    }>>(
      `/rest/v1/quran_reciters?select=id,code,base_url_template&code=in.(${candidates.map((value) => encodeURIComponent(value)).join(",")})&limit=10`,
    );
    const reciterRow = reciters?.find(
      (row) => typeof row.code === "string" && candidates.includes(row.code),
    );
    const fallbackReciter = fallbackReciters.find((item) => candidates.includes(item.code));
    const resolvedReciter = reciterRow ?? (fallbackReciter
      ? {
          id: fallbackReciter.id,
          code: fallbackReciter.code,
          base_url_template: fallbackReciter.baseUrlTemplate,
        }
      : null);
    if (!resolvedReciter?.id) {
      return { audio: null, reason: "reciter_not_found" };
    }

    if (!reciterRow?.id) {
      if (!fallbackReciter?.baseUrlTemplate) {
        return { audio: null, reason: "reciter_not_found" };
      }
      const fallbackAudioUrl = `${fallbackReciter.baseUrlTemplate.replace(/\/$/, "")}/${String(surahId).padStart(3, "0")}.mp3`;
      if (!isAllowedQuranAudioUrl(fallbackAudioUrl)) return { audio: null, reason: "untrusted_audio_url" };
      return {
        audio: {
          audio_url: fallbackAudioUrl,
          source_url: "https://www.mp3quran.net/",
          retrieved_at: null,
        },
      };
    }

    const audio = await quranDbRequest<QuranAudioDbRow[]>(
      `/rest/v1/quran_audio?surah_id=eq.${surahId}&reciter_id=eq.${encodeURIComponent(resolvedReciter.id)}&select=audio_url,source_url,retrieved_at,storage_url,storage_status,storage_path&limit=1`,
      `/rest/v1/quran_audio?surah_id=eq.${surahId}&reciter_id=eq.${encodeURIComponent(resolvedReciter.id)}&select=audio_url,source_url,retrieved_at&limit=1`,
    );
    const row = audio?.[0] ?? null;

    if (row?.storage_status === "ready" && row.storage_url && isAllowedQuranAudioUrl(row.storage_url)) {
      return {
        audio: {
          audio_url: row.storage_url,
          source_url: row.source_url,
          retrieved_at: row.retrieved_at,
        },
      };
    }

    // Only return a direct external audio URL; Storage is not required.
    const storedUrl = row?.audio_url;
    const fallbackAudioUrl = resolvedReciter.base_url_template
      ? `${resolvedReciter.base_url_template.replace(/\/$/, "")}/${String(surahId).padStart(3, "0")}.mp3`
      : null;
    const externalUrl = isAllowedQuranAudioUrl(storedUrl)
      ? storedUrl
      : isAllowedQuranAudioUrl(fallbackAudioUrl)
        ? fallbackAudioUrl
        : null;
    if (externalUrl) {
      return {
        audio: {
          audio_url: externalUrl,
          source_url: row?.source_url ?? null,
          retrieved_at: row?.retrieved_at ?? null,
        },
      };
    }

    return {
      audio: null,
      reason: storedUrl || row?.storage_url ? "untrusted_audio_url" : "not_imported",
    };
  } catch (error) {
    console.error(
      `[quran-server] getQuranAudioFromDb failed for ${surahId}/${reciterCode}:`,
      error,
    );
    return { audio: null, reason: "storage_unavailable" };
  }
}
