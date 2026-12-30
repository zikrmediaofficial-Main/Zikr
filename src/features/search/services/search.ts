import "server-only";

import { getArticles, getBundledLongformArticles } from "@/features/articles/services/articles";
import { searchHadith } from "@/features/hadith/services/hadith";
import { getDuas } from "@/features/dua/services/dua";
import { getProphets } from "@/features/prophets/services/prophets";
import { getPublishedCompanions } from "@/features/companions/services/companions";
import { getStories } from "@/features/stories/services/stories";
import { hadithResultHref } from "@/features/search/services/hadith-result-link";
import { hadithSearchTitle } from "@/features/search/public-search-results";
import { searchLocalQuran, searchLocalQuranOutcome } from "@/features/quran/services/quran-server";
import { setResponseSource } from "@/lib/response-source";
import { surahs as fallbackSurahs } from "@/features/quran/data/fallback";
import { searchScholars } from "@/features/scholars/services/scholars";
import { isSupabaseConfigured, supabaseServerContentRequest } from "@/lib/supabase/server";
import {
  databaseReadsDisabled,
  markDatabaseUnavailable,
  resetDatabaseAvailability,
} from "@/lib/supabase/read-availability";
import { normalizeArabicSearchText } from "@/lib/search/arabic-normalization";
import {
  articleSearchHaystack,
  articleSearchSubtitle,
  getArticleSearchIndex,
  matchArticleSearchIndex,
} from "@/features/search/services/article-search-index";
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
    const match = result.href ? /^\/quran\/(\d{1,3})/.exec(result.href) : null;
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
      title: ayah.text.replace(/^\uFEFF/, "").slice(0, 90),
      // The verse itself is Arabic in both languages: it is the material. What follows the
      // reader is the frame around it, which is ours to translate.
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
      // The title is the collection and the number; the text moves to the snippet, which is where a
      // reader looks for text. It used to be the first 90 characters of the row, which for most of
      // the corpus is the chain of narrators: «حَدَّثَنَا سُلَيْمَانُ بْنُ حَرْبٍ، حَدَّثَنَا حَمَّادٌ...»
      // shown where a heading belongs. hadithSearchTitle still trims the chain where the boundary
      // is visible, and where it is not the snippet shows the text as it is rather than guessing.
      title: item.bookNameAr ? `${item.bookNameAr} — حديث ${item.number}` : `حديث ${item.number}`,
      subtitle: hadithSearchTitle(item.arab ?? "") || (item.bookSlug ? `حديث رقم ${item.number} — ${item.bookSlug}` : `حديث رقم ${item.number}`),
      // Our own copy, at its own address. A result that cannot name its collection gets no link at
      // all rather than one to "/hadith": a wrong destination that looks right is worse than an
      // honest gap the reader can see.
      href: hadithResultHref(item),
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
        href: `/library/${item.slug}`,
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


/**
 * `null` means there is no index to ask - a build with no database configuration, which answers
 * from the repository instead. `failed` means there IS an index and it did not answer: a timeout,
 * a 5xx, a payload we cannot read. The two are not the same and must not share a branch, because
 * the answer to a failure is not the repository-wide search below.
 */
type IndexedOutcome = { results: PublicSearchResult[]; capped: boolean; failed?: boolean };

/**
 * The index read, and the condition that says it cannot succeed.
 *
 * The condition itself lives in `@/lib/supabase/read-availability`, because the Quran's verse search
 * reads the same database and pays the same failure. Two flags, or a flag and a breaker that do not
 * know about each other, is how a cold query ends up skipping one read and paying for the other -
 * which is exactly what happened while this was local to search.
 */

/** Exported for the test that proves a remembered failure skips the read. */
export function resetIndexBreaker(): void {
  resetDatabaseAvailability();
}

async function searchIndexedContent(query: string): Promise<IndexedOutcome | null> {
  if (!isSupabaseConfigured()) return null;
  if (databaseReadsDisabled()) {
    return { results: [], capped: false, failed: true };
  }

  try {
    const rows = await supabaseServerContentRequest<unknown[]>(
      "/rest/v1/rpc/search_public_content",
      {
        method: "POST",
        body: JSON.stringify({ p_query: query, p_limit: 40 }),
        // 6 seconds, because the function carries 5 (20261219100000_search_public_content_dedupes_
        // articles_by_slug.sql). A client that gives up at the instant the database does never reads
        // the 57014: the cancellation arrives with nobody listening, the reader gets a generic
        // timeout instead of the sentence that says what happened, and this branch turns any failure
        // into the bundled snapshot without knowing which failure it was. One round trip above the
        // function's own ceiling is what makes the cancellation readable; six is five plus that.
        //
        // The history, because every number here was once a decision: this was 12 s against a
        // function that carried 20 s, and that 20 s had been raised on 2026-12-16 for a cold
        // execution that took over 8 s. Both were removed when the index behind the query landed on
        // 2026-12-19 and the worst measured run became 1.0 s - 20 s was permission for a slowness
        // that no longer existed. What is left is the function's own 5 s ceiling, set against that
        // measurement, and this guard sitting just above it so the app decides what to do about a
        // slow answer instead of racing a cancellation it never sees.
        timeoutMs: 6_000,
        retries: 0,
        cache: "no-store",
      },
    );

    if (!Array.isArray(rows)) throw new Error("Search RPC returned an unexpected payload.");

    // `capped` says the hadith branch answered from a sample because a book had more matches
    // than the cap allows. It rides on every row, so reading it from the first row that carries it
    // is enough; a mapper that does not know the key drops it, which is why the function could
    // ship before this code did.
    const mapped = mapPublicSearchRows(rows);
    const capped = rows.some(
      (row) => Boolean(row) && typeof row === 'object' && (row as Record<string, unknown>).capped === true,
    );
    return { results: mapped, capped };
  } catch (error) {
    console.error("[search] Indexed Supabase search failed:", error);
    markDatabaseUnavailable();
    return { results: [], capped: false, failed: true };
  }
}

/**
 * The article results for a normalised query.
 *
 * The index first: it is the same text, normalised once at build time, so the request does not
 * import three editorial modules and normalise every body on a cold isolate - the work that put
 * the median invocation over the Free plan's 10 ms ceiling (see the module header).
 *
 * The bundled modules second, when the index cannot be read. That path answers the same query the
 * same way at the old cost, because a missing asset must degrade the price of a search and never
 * its result: on 2026-12-19 one source failing turned into an empty screen that looked like "no
 * results".
 */
async function bundledArticleResults(needle: string, answeredSlugs: Set<string>): Promise<PublicSearchResult[]> {
  const index = await getArticleSearchIndex();
  if (index) return matchArticleSearchIndex(index, needle, answeredSlugs, MAX_RESULTS_PER_TYPE);

  const bundled = await getBundledLongformArticles("ar");
  return bundled
    .filter((article) => articleSearchHaystack(article).includes(needle) && !answeredSlugs.has(article.slug))
    .slice(0, MAX_RESULTS_PER_TYPE)
    .map((article): PublicSearchResult => ({
      id: article.id,
      type: "article",
      labelAr: "مقال",
      title: article.title,
      subtitle: articleSearchSubtitle(article),
      href: `/library/${article.slug}`,
    }));
}

/**
 * Search with no database at all: the Quran text that ships in the repository, and the article
 * index built at build time (scripts/build-article-search-index.ts).
 *
 * Deliberately small. It answers when the index cannot, and it is the only path that keeps
 * working when the database is restricted, so it must not reach for the database on the way.
 */
async function localOnlySearch(
  query: string,
  locale: SearchLocale,
): Promise<{ results: PublicSearchResult[]; unreadable: boolean }> {
  const needle = normalizeArabicSearchText(query);
  const [quran, index] = await Promise.all([
    searchLocalQuranOutcome(query, "ar").catch(() => ({ rows: [] as LocalQuranMatch[], unreadable: true })),
    getArticleSearchIndex().catch(() => null),
  ]);
  const verses = ayahResults(quran.rows, locale).slice(0, MAX_VERSE_RESULTS[locale]);
  const articles = index ? matchArticleSearchIndex(index, needle, new Set(), MAX_RESULTS_PER_TYPE) : [];
  return {
    results: normalizeSurahRows([...verses, ...articles]).slice(0, 40),
    // The Quran corpus is the part of this corpus that can fail to load at all. When it could not be
    // read, the answer is not "the build-time corpus had nothing that matched" - it is "there was no
    // corpus". The articles are a build artifact that ships in the same bundle, so an answer carrying
    // them and no verses is a partial answer wearing the shape of a complete one; it is reported as
    // unreadable too, one level quieter than the empty array was.
    unreadable: quran.unreadable,
  };
}

export type SearchPageOutcome = {
  results: PublicSearchResult[];
  capped: boolean;
  /**
   * True when the search could not run at all, so the empty result says nothing about the query.
   *
   * The page renders this as "search is not available right now" and the API answers it as a 503
   * that must not be cached. Without it, an unreadable corpus and a query with no matches were the
   * same 200 with the same empty array, and the route stored the first one for a minute with the
   * header a real answer carries - the 16b2945e deploy at 05:37Z, where three attempts five seconds
   * apart all read one isolate's failed corpus load as three empty answers.
   */
  unavailable?: boolean;
  /**
   * True when the answer came from the text that ships with the build rather than from the index.
   *
   * The corpus is narrower - the Quran and the bundled articles, not hadith, duas, prophets or the
   * content library - so the page says so. A search that silently returns less than it should is
   * the same defect as a pack that silently held eight percent of its rows.
   */
  local?: boolean;
};

/**
 * The page needs one thing the API does not: whether the answer came from a sample.
 *
 * `capped` is true when the hadith branch hit its per-book cap, which means the six hadiths shown
 * are the best six of the rows the cap allowed rather than the best six of everything that
 * matched. A page that shows results without saying that tells a reader with a very common word
 * that these are the best matches, and they are not necessarily.
 */
export async function searchPage(
  query: string,
  locale: SearchLocale = "ar",
): Promise<SearchPageOutcome> {
  const cleanQuery = query.trim();
  if (cleanQuery.length < 2 || cleanQuery.length > 100) return { results: [], capped: false };

  const [indexed, quran] = await Promise.all([
    searchIndexedContent(cleanQuery),
    searchLocalQuran(cleanQuery, "ar").catch(() => [] as LocalQuranMatch[]),
  ]);
  if (indexed !== null && indexed.failed) {
    // The index did not answer. The expensive thing to do here is what this function used to do:
    // fan out to hadith, duas, prophets, companions, stories, articles, scholars and the content
    // library IN ONE REQUEST. A request already in trouble then costs several times what a healthy
    // one costs, and the Worker dies of CPU - the 1102 readers were seeing.
    //
    // But returning nothing is not the answer either: with the database restricted, search went
    // dead and told the reader to try again later, while the text that ships with the build was
    // sitting right there. So the failure path answers from the local corpus - the Quran in the
    // repository and the article index built at build time - and says that it did, because that
    // corpus is narrower than the index's.
    console.error("[search] The index did not answer; answering from the local corpus and labelling the result.");
    const local = await localOnlySearch(cleanQuery, locale);
    if (local.unreadable) {
      // Neither the index nor the text that ships with the build could be read. That is not a search
      // that found nothing, and it must not be served or cached as one: it is reported as
      // unavailable so the page says the search did not run and the API answers 503 with no-store.
      // Nothing is remembered, so the next request tries the corpus again.
      console.error("[search] The index did not answer and the local corpus could not be read; reporting the search as unavailable rather than as an empty answer.");
      return { results: [], capped: false, unavailable: true };
    }
    // This is the one place that knows the reader is getting the build-time corpus rather than the
    // index, so it is the one place that can say so on the response.
    setResponseSource("local-index");
    return { results: local.results, capped: false, local: true };
  }

  if (indexed !== null) {
    setResponseSource("database");
    const indexedResults = indexed.results;
    const verses = ayahResults(quran, locale).slice(0, MAX_VERSE_RESULTS[locale]);
    // The slugs the index already answered, read out of every href shape the corpus uses:
    // /content/{slug} and /articles/{slug} from the search RPC, /library/{slug} from this branch.
    // The comparison has to be on the slug. It used to be on the href, and because the RPC never
    // returns /library/... it never matched: production answered «الزكاة» with the same article
    // twice, under /content/ and /library/, four times over (measured 2026-12-19).
    const answeredSlugs = new Set(
      indexedResults.flatMap((item) => {
        const match = item.href ? /^\/(?:content|library|articles)\/([^/?#]+)/.exec(item.href) : null;
        return match ? [match[1]] : [];
      }),
    );
    const needle = normalizeArabicSearchText(cleanQuery);
    const bundledArticles = await bundledArticleResults(needle, answeredSlugs);
    const room = Math.max(0, 40 - verses.length - bundledArticles.length);
    return {
      results: normalizeSurahRows([...verses, ...indexedResults.slice(0, room), ...bundledArticles]).slice(0, 40),
      capped: indexed.capped,
    };
  }

  // No index configured: a build that answers from the repository. The corpus path reads whole
  // files, so nothing there is capped and there is nothing to say.
  return { results: normalizeSurahRows(await legacyGlobalSearch(cleanQuery, locale)), capped: false };
}

export async function globalSearch(
  query: string,
  locale: SearchLocale = "ar",
): Promise<PublicSearchResult[]> {
  return (await searchPage(query, locale)).results;
}
