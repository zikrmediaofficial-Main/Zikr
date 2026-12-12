import "server-only";

import { getArticles, getBundledLongformArticles } from "@/features/articles/services/articles";
import { searchHadith } from "@/features/hadith/services/hadith";
import { getDuas } from "@/features/dua/services/dua";
import { getProphets } from "@/features/prophets/services/prophets";
import { getPublishedCompanions } from "@/features/companions/services/companions";
import { getStories } from "@/features/stories/services/stories";
import { searchLocalQuran } from "@/features/quran/services/quran-server";
import { surahs as fallbackSurahs } from "@/features/quran/data/fallback";
import { searchScholars } from "@/features/scholars/services/scholars";
import { isSupabaseConfigured, supabaseServerAnonRequest } from "@/lib/supabase/server";
import { normalizeArabicSearchText } from "@/lib/search/arabic-normalization";
import { getPublicContentLibrary } from "@/features/content-library/services/content-library";
import { mapPublicSearchRows, type PublicSearchResult } from "@/features/search/public-search-results";

export type { PublicSearchResult } from "@/features/search/public-search-results";

const MAX_RESULTS_PER_TYPE = 6;

/**
 * How much of the result budget the Qur'an may take in each language.
 *
 * The verses are prepended and were given the whole budget, so an English query came back
 * as a screen of Arabic verses with the rest of the index pushed out. Arabic readers get
 * the same behaviour as before; English readers get a share, because an English reader is
 * usually not looking for a verse and, when they are, the translation is one click away.
 */
const MAX_VERSE_RESULTS: Record<SearchLocale, number> = { ar: 40, en: 8 };

export type SearchLocale = "ar" | "en";

/**
 * The cache key. Search results differ by language, so a key built from the query alone
 * serves an English reader the Arabic result set (and the reverse) for a minute after
 * either one searches. The locale is part of the key for that reason.
 */
export function searchCacheKey(query: string, locale: SearchLocale): string {
  return locale + ":" + query;
}

type LocalQuranMatch = Awaited<ReturnType<typeof searchLocalQuran>>[number];

/**
 * The Quran text lives in the repo, not in the search index, so its matches are
 * mapped here and merged into both search paths. Without this the indexed path
 * returned nothing for a verse and the mushaf's search entry led to a dead end.
 */
const surahNameEn = (surahNumber: number): string => {
  const surah = fallbackSurahs.find((row) => row.id === surahNumber);
  return surah?.nameEn ?? `#${surahNumber}`;
};

const surahNameAr = (surahNumber: number): string =>
  fallbackSurahs.find((row) => row.id === surahNumber)?.nameAr ?? "";

/**
 * The indexed RPC returns a surah row whose title is the surah's opening verse
 * text (basmala included) and whose badge says «آية». Read as a result it looks
 * like a duplicate verse with the wrong text, so it is rendered as what it is:
 * a link into the surah, named, with its ayah count.
 */
function normalizeSurahRows(results: PublicSearchResult[]): PublicSearchResult[] {
  return results.map((result) => {
    if (result.type !== "surah") return result;
    const match = /^\/quran\/(\d{1,3})/.exec(result.href);
    const surah = match ? fallbackSurahs.find((row) => row.id === Number(match[1])) : undefined;
    if (!surah) return result;
    return {
      ...result,
      labelAr: "سورة",
      title: `سورة ${surah.nameAr}`,
      subtitle: `${surah.ayahCount} آية — ${surah.revelationPlace === "medinan" ? "مدنية" : "مكية"}`,
    };
  });
}

function ayahResults(matches: LocalQuranMatch[], locale: SearchLocale = "ar"): PublicSearchResult[] {
  return matches
    .filter((ayah): ayah is LocalQuranMatch & { surahNumber: number } => Boolean(ayah.surahNumber))
    .slice(0, MAX_RESULTS_PER_TYPE)
    .map((ayah) => ({
      id: `quran-${ayah.surahNumber}-${ayah.numberInSurah}`,
      type: "ayah",
      labelAr: "آية",
      // The verse itself is Arabic in both languages: it is the material. What follows the
      // reader is the frame around it, which is ours to translate.
      title: ayah.text.replace(/^\uFEFF/, "").slice(0, 90),
      subtitle:
        locale === "en"
          ? `Qur'an · Surah ${surahNameEn(ayah.surahNumber)} · verse ${ayah.numberInSurah}`
          : `القرآن الكريم — سورة ${surahNameAr(ayah.surahNumber)} — آية ${ayah.numberInSurah}`,
      href: `/quran/${ayah.surahNumber}/${ayah.numberInSurah}`,
    }));
}

async function legacyGlobalSearch(
  query: string,
  locale: SearchLocale = "ar",
): Promise<PublicSearchResult[]> {
  const q = normalizeArabicSearchText(query);
  if (q.length < 2) return [];

  const [quran, hadith, duas, prophets, companions, stories, articles, scholars, contentLibrary] =
    await Promise.all([
      searchLocalQuran(query, "ar"),
      searchHadith(query),
      getDuas(undefined, 100),
      getProphets(),
      getPublishedCompanions(),
      getStories(),
      getArticles(undefined, 100),
      searchScholars(query),
      getPublicContentLibrary(1000, "ar"),
    ]);

  const results: PublicSearchResult[] = [
    ...ayahResults(quran, locale).slice(0, MAX_VERSE_RESULTS[locale]),
  ];


  for (const item of hadith.slice(0, MAX_RESULTS_PER_TYPE)) {
    results.push({
      id: `hadith-${item.id ?? item.number}`,
      type: "hadith",
      labelAr: "حديث",
      title: item.arab?.slice(0, 90) || `حديث ${item.number}`,
      subtitle: `حديث رقم ${item.number}`,
      href: "/hadith",
    });
  }

  const contains = (value: string | undefined) =>
    Boolean(value && normalizeArabicSearchText(value).includes(q));

  for (const item of duas) {
    if (
      contains(item.titleAr) ||
      contains(item.textAr) ||
      contains(item.occasionAr) ||
      contains(item.sourceAr) ||
      contains(item.benefitsAr)
    ) {
      results.push({
        id: item.id,
        type: "dua",
        labelAr: "دعاء",
        title: item.titleAr,
        subtitle: item.occasionAr || item.sourceAr || "دعاء مأثور من مكتبة ذِكر",
        href: `/dua/${item.slug}`,
      });
      if (results.filter((r) => r.type === "dua").length >= MAX_RESULTS_PER_TYPE) break;
    }
  }

  for (const item of prophets) {
    if (contains(item.nameAr) || contains(item.nameEn) || contains(item.bioAr) || contains(item.birthPlaceAr) || contains(item.deathPlaceAr)) {
      results.push({
        id: item.id,
        type: "prophet",
        labelAr: "نبي",
        title: item.nameAr,
        subtitle: item.nameEn || "قصة نبي",
        href: `/prophets/${item.slug}`,
      });
      if (results.filter((r) => r.type === "prophet").length >= MAX_RESULTS_PER_TYPE) break;
    }
  }

  for (const item of companions) {
    if (contains(item.name_ar) || contains(item.name_en ?? undefined) || contains(item.bio_ar ?? undefined) || contains(item.birth_place_ar ?? undefined) || contains(item.death_place_ar ?? undefined) || contains(item.death_year ?? undefined)) {
      results.push({
        id: item.id,
        type: "companion",
        labelAr: "صحابي",
        title: item.name_ar,
        subtitle: item.title_ar || "من أعلام الصحابة",
        href: `/companions/${item.slug}`,
      });
      if (results.filter((r) => r.type === "companion").length >= MAX_RESULTS_PER_TYPE) break;
    }
  }

  for (const item of stories) {
    if (contains(item.title) || contains(item.summary ?? undefined) || contains(item.content ?? undefined) || contains(item.slug) || contains(item.category)) {
      results.push({
        id: item.id,
        type: "story",
        labelAr: "قصة",
        title: item.title,
        subtitle: item.summary || item.category || "قصة من مكتبة ذِكر",
        href: `/stories/${item.slug}`,
      });
      if (results.filter((r) => r.type === "story").length >= MAX_RESULTS_PER_TYPE) break;
    }
  }

  for (const item of articles) {
    if (contains(item.title) || contains(item.summary ?? undefined) || contains(item.content ?? undefined) || (item.tags ?? []).some(contains)) {
      results.push({
        id: item.id,
        type: "article",
        labelAr: "مقال",
        title: item.title,
        subtitle: item.summary || item.author || "مقال تعليمي من مكتبة ذِكر",
        href: `/articles/${item.slug}`,
      });
      if (results.filter((r) => r.type === "article").length >= MAX_RESULTS_PER_TYPE) break;
    }
  }

  for (const item of contentLibrary) {
    if (
      contains(item.title_ar) ||
      contains(item.summary_ar ?? undefined) ||
      contains(item.body_ar ?? undefined) ||
      contains(item.category) ||
      contains(item.content_type) ||
      (item.tags ?? []).some(contains)
    ) {
      results.push({
        id: `content-${item.id}`,
        type: "content",
        labelAr: "مادة",
        title: item.title_ar,
        subtitle: item.summary_ar || item.category || item.content_type || "مادة منشورة من مكتبة ذِكر",
        href: "/content/" + item.slug,
      });
      if (results.filter((result) => result.type === "content").length >= MAX_RESULTS_PER_TYPE) break;
    }
  }

  for (const item of scholars.slice(0, MAX_RESULTS_PER_TYPE)) {
    results.push({
      id: item.id,
      type: "scholar",
      labelAr: "عالم",
      title: item.nameAr,
      subtitle: item.nameEn,
      href: `/scholars/${item.slug}`,
    });
  }

  return results.slice(0, 40);
}


async function searchIndexedContent(query: string): Promise<PublicSearchResult[] | null> {
  if (!isSupabaseConfigured()) return null;

  try {
    const rows = await supabaseServerAnonRequest<unknown[]>(
      "/rest/v1/rpc/search_public_content",
      {
        method: "POST",
        body: JSON.stringify({ p_query: query, p_limit: 40 }),
        timeoutMs: 12_000,
        retries: 0,
        cache: "no-store",
      },
    );

    if (!Array.isArray(rows)) throw new Error("Search RPC returned an unexpected payload.");

    return mapPublicSearchRows(rows);
  } catch (error) {
    console.error("[search] Indexed Supabase search failed; using bounded fallback:", error);
    return null;
  }
}

export async function globalSearch(
  query: string,
  locale: SearchLocale = "ar",
): Promise<PublicSearchResult[]> {
  const cleanQuery = query.trim();
  if (cleanQuery.length < 2 || cleanQuery.length > 100) return [];

  const [indexedResults, quran] = await Promise.all([
    searchIndexedContent(cleanQuery),
    searchLocalQuran(cleanQuery, "ar").catch(() => [] as LocalQuranMatch[]),
  ]);
  if (indexedResults !== null) {
    const verses = ayahResults(quran, locale).slice(0, MAX_VERSE_RESULTS[locale]);
    const knownHrefs = new Set(indexedResults.map((item) => item.href));
    const bundledArticles = getBundledLongformArticles("ar")
      .filter((article) => {
        const matches = [
          article.title,
          article.summary ?? "",
          article.content ?? "",
          ...(article.tags ?? []),
        ].some((value) => normalizeArabicSearchText(value).includes(normalizeArabicSearchText(cleanQuery)));
        return matches && !knownHrefs.has(`/articles/${article.slug}`);
      })
      .slice(0, MAX_RESULTS_PER_TYPE)
      .map((article): PublicSearchResult => ({
        id: article.id,
        type: "article",
        labelAr: "مقال",
        title: article.title,
        subtitle: article.summary || article.author || "مقال تعليمي من مكتبة ذِكر",
        href: `/articles/${article.slug}`,
      }));
    const room = Math.max(0, 40 - verses.length - bundledArticles.length);
    return normalizeSurahRows([...verses, ...indexedResults.slice(0, room), ...bundledArticles]).slice(0, 40);
  }

  return normalizeSurahRows(await legacyGlobalSearch(cleanQuery, locale));
}
