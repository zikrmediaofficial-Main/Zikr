import type { MetadataRoute } from "next";
import { getAllScholars } from "@/features/scholars/services/scholars";
import { getHadithBooks } from "@/features/hadith/services/hadith";
import { getStories } from "@/features/stories/services/stories";
import { getArticles } from "@/features/articles/services/articles";
import { DUA_CANONICAL_SLUG } from "@/features/dua/data/dua-guides";
import { getDuas } from "@/features/dua/services/dua";
import { getProphets } from "@/features/prophets/services/prophets";
import { getPublicContentLibrary } from "@/features/content-library/services/content-library";
import { getKidsContent } from "@/features/kids/services/kids-content";
import { surahs as fallbackSurahs } from "@/features/quran/data/fallback";
import { supabaseServerContentRequest } from "@/lib/supabase/server";
import { localizePath } from "@/lib/i18n/paths";
import { appRoutes, isNoindexPath, siteConfig } from "@/lib/site";
import { chooseSitemapSource } from "./sitemap-floor";
import { filterIndexableSitemapRoutes, getSitemapShard, getSitemapShardCountForEntryCount } from "@/lib/seo/sitemap-shards";
import { hasRealEditorialBody, PUBLIC_CONTENT_THRESHOLDS } from "@/lib/content-quality";
import type { Surah } from "@/features/quran/types/quran";
import type { Scholar } from "@/features/scholars/types/scholars";
import type { HadithBook } from "@/features/hadith/types/hadith";
import type { Story } from "@/features/stories/types/stories";
import type { Prophet } from "@/features/prophets/types/prophets";
import type { Article } from "@/features/articles/types/articles";
import type { Dua } from "@/features/dua/types/dua";
import { surahHref } from "@/lib/content/surah-pages";

type SitemapEntry = MetadataRoute.Sitemap[number];
type SlugRow = { slug: string };


const MIN_INDEXABLE_STORY_CHARS = PUBLIC_CONTENT_THRESHOLDS.story;

async function getPublishedSlugs(table: "prophets" | "battles" | "companions" | "conquests") {
  return supabaseServerContentRequest<SlugRow[]>(`/rest/v1/${table}?select=slug&published=eq.true&order=slug.asc`).catch((error): SlugRow[] => {
    console.error(`[sitemap] ${table} fetch failed:`, error);
    return [];
  });
}

function siteConfigRoutes() {
  return appRoutes.filter(r => !isNoindexPath(r.path));
}

function route(path = "", options: Omit<SitemapEntry, "url">): SitemapEntry {
  const baseUrl = siteConfig.url.replace(/\/$/, "");
  return { url: `${baseUrl}${path}`, ...options };
}

function uniqueRoutes(routes: MetadataRoute.Sitemap): MetadataRoute.Sitemap {
  return Array.from(new Map(routes.map(entry => [entry.url, entry])).values());
}

/**
 * Publish both locales and declare the hreflang pair on each entry.
 *
 * English lives on real /en paths, so every Arabic entry gets an English twin and
 * both carry ar/en/x-default alternates. Arabic URLs are unchanged.
 */
/**
 * Routes with no English page.
 *
 * The /en URL for these redirects to the Arabic page, so the sitemap lists the Arabic URL
 * only and does not advertise an English alternate that leads somewhere else.
 */
const ARABIC_ONLY_PREFIXES = ["/stories", "/lessons"];

function isArabicOnlyPath(path: string): boolean {
  return ARABIC_ONLY_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

function withEnglishAlternates(routes: MetadataRoute.Sitemap): MetadataRoute.Sitemap {
  const baseUrl = siteConfig.url.replace(/\/$/, "");
  const entries: MetadataRoute.Sitemap = [];

  for (const entry of routes) {
    const path = entry.url.startsWith(baseUrl) ? entry.url.slice(baseUrl.length) || "/" : null;
    if (path === null) {
      entries.push(entry);
      continue;
    }
    const arabicUrl = `${baseUrl}${path === "/" ? "" : path}`;
    if (isArabicOnlyPath(path.replace(/\/$/, "") || "/")) {
      entries.push({
        ...entry,
        url: arabicUrl,
        alternates: { ...entry.alternates, languages: { ar: arabicUrl, "x-default": arabicUrl } },
      });
      continue;
    }
    const englishPath = localizePath(path, "en");
    const englishUrl = `${baseUrl}${englishPath}`;
    const languages = { ar: arabicUrl, en: englishUrl, "x-default": arabicUrl };
    entries.push({ ...entry, url: arabicUrl, alternates: { ...entry.alternates, languages } });
    entries.push({ ...entry, url: englishUrl, alternates: { ...entry.alternates, languages } });
  }

  return uniqueRoutes(entries);
}

/**
 * The entries, built once and cached, because building them is what a crawler was paying for.
 *
 * Measured on the served build 2026-12-16: /sitemap.xml took 4.01 s of wall time for 1.46 MB and the
 * content shard 1.72 s for 483 KB, on a route that rebuilt 3,020 entries with about thirteen database
 * reads on every request - and three concurrent requests were enough to take it to a Cloudflare 1102,
 * Worker CPU exceeded. A crawler asks in parallel by nature.
 *
 * No time-based revalidate, for the reason written down in site-content.ts: a fetch-level revalidate
 * turns the route into ISR, which is generated on demand rather than prerendered. These entries change
 * when content is published, and the publish paths already revalidate the sitemap paths; the tag below
 * is what makes the cache follow them.
 */
export async function buildSitemapEntries(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = siteConfigRoutes().map(appRoute => route(appRoute.path === "/" ? "" : appRoute.path, {
    changeFrequency: appRoute.sitemap.changeFrequency,
    priority: appRoute.sitemap.priority,
  }));

  try {
    const [surahs, scholars, hadithBooks, stories, articles, prophets, battles, duas, companions, conquests, competitions, publicContent, kidsContentItems] = await Promise.all([
      Promise.resolve(fallbackSurahs.map(surah => ({ number: surah.id, name: surah.nameAr, englishName: surah.nameEn, englishNameTranslation: "", numberOfAyahs: surah.ayahCount, revelationType: surah.revelationPlace === "meccan" ? "Meccan" : "Medinan" }) satisfies Surah)),
      getAllScholars().catch((error): Scholar[] => { console.error("[sitemap] Scholars fetch failed:", error); return []; }),
      getHadithBooks("ar").catch((error): HadithBook[] => { console.error("[sitemap] Hadith fetch failed:", error); return []; }),
      getStories(1000).catch((error): Story[] => { console.error("[sitemap] Stories fetch failed:", error); return []; }),
      getArticles(undefined, 1000, "ar").catch((): Article[] => []),
      getProphets().catch((): Prophet[] => []),
      getPublishedSlugs("battles"),
      getDuas(undefined, 1000, "ar").catch((): Dua[] => []),
      getPublishedSlugs("companions"),
      getPublishedSlugs("conquests"),
      supabaseServerContentRequest<{ id: string }[]>("/rest/v1/competitions?select=id&published=eq.true&limit=1").catch(() => []),
      getPublicContentLibrary(1000).catch(() => []),
      getKidsContent("ar").catch(() => []),
    ]);

    // One URL per hadith: 2,964 pages that until now had no URL a crawler could
    // discover. Verse pages are indexable too, but the 6,236 of them are deliberately
    // left out of the sitemap for now so a first crawl does not read the site as a mass
    // of near-duplicate detail URLs; they stay reachable from the surah pages and their
    // own canonical metadata.
    // The REST layer caps every response at 1,000 rows, so this window is 1,000
    // regardless of the number asked for; the constant records what actually
    // arrives. Ordering by id is what makes the window stable: it is the primary
    // key, so the same thousand rows come back on every fetch and the query stays
    // on the index. Ordering by hadith_number instead is both slow (a sort over
    // 36,370 published rows) and unstable, because that number repeats across
    // books and the ties break differently on each request.
    type HadithSitemapRow = { hadith_number: string; updated_at: string | null; hadith_books: { slug: string } | null };

    const HADITH_DETAIL_LIMIT = 1000;
    const hadithDetailRows = await supabaseServerContentRequest<HadithSitemapRow[]>(
      `/rest/v1/hadiths?select=hadith_number,updated_at,hadith_books(slug)&published=eq.true&order=id.asc&limit=${HADITH_DETAIL_LIMIT}`,
    ).catch((): HadithSitemapRow[] => []);

    const dynamicRoutes: MetadataRoute.Sitemap = [
      ...surahs.map((surah: Surah) => route(surahHref(surah.number), { changeFrequency: "monthly", priority: 0.8 })),
      ...scholars.map((scholar: Scholar) => route(`/scholars/${scholar.slug}`, { changeFrequency: "monthly", priority: 0.7 })),
      ...hadithBooks.map((book: HadithBook) => route(`/hadith/${book.slug ?? book.id}`, { changeFrequency: "monthly", priority: 0.7 })),
      ...hadithDetailRows
        .filter((row) => row.hadith_books?.slug && row.hadith_number)
        .map((row) =>
          route(`/hadith/${row.hadith_books!.slug}/${row.hadith_number}`, {
            // The row's own updated_at, not a build time: it tells a crawler which of the thousand
            // hadith URLs in this window actually changed. Absent only when the row has no value,
            // and a lastmod is then omitted rather than invented.
            ...(row.updated_at ? { lastModified: new Date(row.updated_at) } : {}),
            changeFrequency: "yearly",
            priority: 0.6,
          }),
        ),
      ...stories.filter((story: Story) => (story.content?.trim().length ?? 0) >= MIN_INDEXABLE_STORY_CHARS).map((story: Story) => route(`/stories/${story.slug}`, { changeFrequency: "weekly", priority: 0.7 })),
      ...articles
        .filter(article => hasRealEditorialBody(article.content))
        .map(article => route(`/library/${article.slug}`, { changeFrequency: "weekly", priority: 0.7 })),
      ...prophets.map((prophet: Prophet) => route(`/prophets/${prophet.slug}`, { changeFrequency: "monthly", priority: 0.7 })),
      ...duas.filter((dua: Dua) => (dua.textAr?.trim().length ?? 0) >= 80 && !DUA_CANONICAL_SLUG[dua.slug]).map((dua: Dua) => route(`/dua/${dua.slug}`, { changeFrequency: "monthly", priority: 0.7 })),
      ...battles.map((battle: SlugRow) => route(`/battles/${battle.slug}`, { changeFrequency: "monthly", priority: 0.7 })),
      ...companions.map((companion: SlugRow) => route(`/companions/${companion.slug}`, { changeFrequency: "monthly", priority: 0.7 })),
      ...conquests.map((conquest: SlugRow) => route(`/battles/${conquest.slug}`, { changeFrequency: "monthly", priority: 0.7 })),
      ...(competitions.length > 0 ? [route("/competitions", { changeFrequency: "weekly", priority: 0.6 })] : []),
      ...publicContent
        // Scheduled content is not published yet, and a lastmod in the future is
        // invalid: a crawler that sees one discards lastmod for the whole document.
        .filter((item) => (item.body_ar?.trim().length ?? 0) >= 600 && (!item.published_at || new Date(item.published_at) <= new Date()))
        .map((item) => route(`/library/knowledge/${item.slug}`, {
          ...(item.published_at ? { lastModified: new Date(item.published_at) } : {}),
          changeFrequency: "monthly",
          priority: 0.6,
        })),
      ...kidsContentItems
        .filter((item) => item.type === "story" && item.metadata?.age_appropriate === true &&
          (item.content_ar?.trim().length ?? 0) >= MIN_INDEXABLE_STORY_CHARS)
        .map((item) => route(`/kids/${item.slug}`, { changeFrequency: "weekly", priority: 0.65 })),
    ];

    const safeEntries = filterIndexableSitemapRoutes(
      uniqueRoutes([...staticRoutes, ...dynamicRoutes]),
      siteConfig.url,
      isNoindexPath,
    );
    return withEnglishAlternates(safeEntries);
  } catch (error) {
    console.error("[sitemap] Error generating dynamic routes:", error);
    const fallbackEntries = uniqueRoutes(staticRoutes);
    return fallbackEntries;
  }
}

/**
 * The baked entries, and the floor they set.
 *
 * `scripts/bake-sitemap-entries.ts` writes the same entries this builder produces to
 * public/offline-content/v1/sitemap-entries.json at prebuild, and the route serves that artefact when
 * the live build throws or comes back materially short. The reason is the Supabase window from 21
 * December to 6 January: this route is force-dynamic with a six-hour cache, so every expiry inside the
 * window rebuilds against a restricted database, and the sitemap is what Google reads.
 *
 * It is a FLOOR, not a replacement. While the database is healthy the live build wins, so a page that
 * was unpublished disappears from the sitemap on the next revalidate as it should. The trade this makes,
 * written down so the next reader does not find it as a bug: a page unpublished during a restricted
 * window stays in the sitemap until the window ends, because the artefact cannot know it is gone. That
 * is deliberate - a stale URL costs a crawler one 404, a missing one costs the page.
 *
 * The artefact is a static asset in public/, not a module import, because the public handler's budget is
 * 34 MB and startup-lab fails a pull request on 250 KB of handler growth (scripts/resource-budget.json).
 * About 450 KB of entries would spend both. Static assets do not ride in handler.mjs.
 */
export const BAKED_SITEMAP_PATH = "offline-content/v1/sitemap-entries.json";

/**
 * How much shorter a live build may be than the artefact before the artefact is served instead.
 *
 * Not an equality test, because the two are taken at different times: a handful of pages published
 * after the last bake is normal and must not flip the route onto the artefact. A collapse - an empty
 * read, a restricted database answering with rows it is allowed to show - is what this catches.
 */


export type BakedSitemap = { generatedAt: string; count: number; entries: MetadataRoute.Sitemap };

export async function readBakedSitemap(): Promise<BakedSitemap | null> {
  try {
    const { readPublicJson } = await import("@/lib/server/public-asset");
    const baked = await readPublicJson<BakedSitemap>(BAKED_SITEMAP_PATH);
    if (!baked || !Array.isArray(baked.entries) || baked.entries.length === 0) return null;
    // lastModified is a string in JSON and a Date in the route's type. A crawler that receives an
    // invalid lastmod discards it for the whole document, so the conversion is explicit rather than
    // left to whatever the serializer does with a string.
    return {
      ...baked,
      entries: baked.entries.map((entry) => ({
        ...entry,
        ...(entry.lastModified ? { lastModified: new Date(entry.lastModified as unknown as string) } : {}),
      })),
    };
  } catch (error) {
    console.error("[sitemap] baked artefact unreadable:", error);
    return null;
  }
}

/**
 * The entries the route should serve: the live build when it is healthy, the artefact when it is not.
 * The decision itself lives in ./sitemap-floor, which is pure and asserted by a test.
 */
export async function resolveSitemapEntries(): Promise<MetadataRoute.Sitemap> {
  const baked = await readBakedSitemap();
  let live: MetadataRoute.Sitemap | null = null;
  try {
    live = await buildSitemapEntries();
  } catch (error) {
    console.error("[sitemap] live build threw; serving the baked artefact:", error);
  }
  const choice = chooseSitemapSource({ liveCount: live?.length ?? null, bakedCount: baked?.entries.length ?? null });
  if (choice.source !== "live") console.error(`[sitemap] ${choice.reason}`);
  if (choice.source === "baked") return baked!.entries;
  if (choice.source === "none") return [];
  return live!;
}

/**
 * When the sitemap last changed, taken from the content rather than from the clock.
 *
 * The index used to stamp `<lastmod>` with `new Date()` on every request, so it moved every five
 * seconds and carried no `cf-cache-status` at all: the Worker regenerated it per request. Google reads
 * lastmod as "when this content last changed", so a value that moves on every fetch either gets ignored
 * or makes it recrawl 3,136 URLs on a schedule that means nothing. On a site whose problem is that
 * Google does not fetch, "everything changed five seconds ago" is worse than silence.
 *
 * So: the newest lastModified among the entries, because that is when the content last changed; the
 * artefact's own build time when no entry carries a date; and nothing at all when neither exists - an
 * omitted lastmod is honest, an invented one is not.
 */
export function newestLastModified(entries: ReadonlyArray<{ lastModified?: unknown }>): string | null {
  let newest = 0;
  for (const entry of entries) {
    const value = entry.lastModified ? new Date(entry.lastModified as string | number | Date).getTime() : NaN;
    if (Number.isFinite(value) && value > newest) newest = value;
  }
  return newest > 0 ? new Date(newest).toISOString() : null;
}

export async function getSitemapLastModified(
  cachedEntries?: MetadataRoute.Sitemap,
): Promise<string | null> {
  try {
    // The index route passes the entries it already read from unstable_cache. Without them,
    // this helper resolves the entire sitemap independently and doubles all content reads.
    const entries = cachedEntries ?? await getSitemapEntriesForLastModified();
    const fromEntries = newestLastModified(entries);
    if (fromEntries) return fromEntries;
    const baked = await readBakedSitemap();
    return baked?.generatedAt ?? null;
  } catch {
    return null;
  }
}

/** The entries the lastmod is derived from: the live build when it is healthy, the artefact otherwise. */
async function getSitemapEntriesForLastModified(): Promise<MetadataRoute.Sitemap> {
  return resolveSitemapEntries();
}
