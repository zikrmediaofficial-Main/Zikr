import "server-only";

import { readPublicJson, readPublicText } from "@/lib/server/public-asset";
import { supabaseServerAnonRequest, supabaseServerContentRequest } from "@/lib/supabase/server";
import { getDatabasePublicationState, getDatabasePublicationStates } from "@/lib/data/publication-visibility";
import { shouldSuppressOfflineFallback } from "@/lib/data/publication-visibility-contract";
import { getPublicEnv } from "@/lib/env";
import { hasRealEditorialBody, isPublishableEditorialBody, normalizedText } from "@/lib/content-quality";
import type { ArticleCategory, Article } from "@/features/articles/types/articles";
import type { StaticArticle } from "@/features/articles/data/articles";
import { readArticleFiles, findArticleFileBySlug } from "@/lib/content/articles-files";
import { adsenseEditorialArticles } from "@/features/articles/data/adsense-editorial";
import { resolveCanonicalPublished } from "@/lib/data/content-merge";
import { articleAuthorFor } from "@/features/articles/services/article-byline";
import { applyCatalogue, applyCatalogueToArticle } from "@/features/articles/services/article-catalogue-data";
import type { Locale } from "@/lib/i18n";
import { getRequestLocale } from "@/lib/i18n/server";
import { normalizeArabicSearchText } from "@/lib/search/arabic-normalization";



/**
 * The three editorial content modules are large literal arrays. Importing them at module scope
 * builds every one of those arrays on the Worker's first request, whether or not the request
 * touches an article. They are loaded here instead, once, on the first call that actually needs
 * them, and the promise is cached so concurrent callers share one load.
 */
type EditorialContent = {
  base: StaticArticle[];
  extended: StaticArticle[];
  longform: StaticArticle[];
};

let editorialContentPromise: Promise<EditorialContent> | null = null;

function loadEditorialContent(): Promise<EditorialContent> {
  if (!editorialContentPromise) {
    editorialContentPromise = Promise.all([
      import("@/features/articles/data/articles"),
      import("@/features/articles/data/extended-editorial"),
      import("@/features/articles/data/longform-editorial"),
    ]).then(([base, extended, longform]) => ({
      base: base.staticArticles,
      extended: extended.extendedEditorialArticles,
      longform: longform.longformEditorialArticles,
    }));
    editorialContentPromise.catch(() => {
      editorialContentPromise = null;
    });
  }
  return editorialContentPromise;
}


const FALLBACK_CATEGORIES: ArticleCategory[] = [
  { id: "aqeedah", nameAr: "العقيدة", nameEn: "Aqeedah", slug: "aqeedah", icon: undefined },
  { id: "fiqh", nameAr: "الفقه", nameEn: "Fiqh", slug: "fiqh", icon: undefined },
  { id: "tazkiyah", nameAr: "التزكية", nameEn: "Tazkiyah", slug: "tazkiyah", icon: undefined },
  { id: "history", nameAr: "التاريخ والسيرة", nameEn: "History & Seerah", slug: "history", icon: undefined },
];

function hasSupabaseConfig(): boolean {
  const env = getPublicEnv();
  return Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

function isUnavailableArticlesTable(error: unknown): boolean {
  return error instanceof Error && error.message.includes("PGRST205") && error.message.includes("public.articles");
}

function mapRow(row: Record<string, unknown>, locale: Locale): Article {
  const titleAr = typeof row.title_ar === "string" ? row.title_ar : typeof row.title === "string" ? row.title : "";
  const titleEn = typeof row.title_en === "string" ? row.title_en : null;
  const summaryAr = typeof row.summary_ar === "string" ? row.summary_ar : typeof row.summary === "string" ? row.summary : null;
  const summaryEn = typeof row.summary_en === "string" ? row.summary_en : null;
  const contentAr = typeof row.content_ar === "string" ? row.content_ar : typeof row.content === "string" ? row.content : null;
  const contentEn = typeof row.content_en === "string" ? row.content_en : null;

  return {
    id: String(row.id),
    title: locale === "en" ? (titleEn ?? "") : titleAr,
    slug: String(row.slug),
    summary: locale === "en" ? summaryEn ?? undefined : summaryAr ?? undefined,
    content: locale === "en" ? contentEn ?? undefined : contentAr ?? undefined,
    author: typeof row.author === "string" ? row.author : undefined,
    featuredImageUrl: typeof row.featured_image_url === "string" ? row.featured_image_url : undefined,
    views: typeof row.views === "number" ? row.views : 0,
    published: row.published === true,
    categoryId: typeof row.category_id === "string" ? row.category_id : undefined,
    tags: Array.isArray(row.tags) ? row.tags.filter((item): item is string => typeof item === "string") : undefined,
    metadata: row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
      ? row.metadata as Record<string, unknown>
      : undefined,
    contentLocale: locale,
    // A database row carries no approval: the floor is what stands in for a reviewer.
    bodyOrigin: "row",
    createdAt: typeof row.created_at === "string" ? row.created_at : new Date(0).toISOString(),
  };
}

function mapStaticArticle(item: StaticArticle, locale: Locale): Article {
  return {
    id: item.id,
    title: locale === "en" ? item.title_en ?? "" : item.title_ar || item.title,
    slug: item.slug,
    summary: locale === "en" ? item.summary_en ?? undefined : item.summary_ar || item.summary,
    content: locale === "en" ? item.content_en ?? undefined : item.content_ar || item.content,
    author: articleAuthorFor(item.author_en ?? item.author, locale),
    featuredImageUrl: item.featured_image_url ?? undefined,
    views: item.views,
    published: true,
    categoryId: item.category_id,
    tags: item.tags,
    metadata: item.metadata as Record<string, unknown> | undefined,
    contentLocale: locale,
    // These bodies are written in src/features/articles/data and merged through review, so they
    // are approved by construction: they publish without the 1,800-character floor that a
    // database row has to clear. Fifteen of them sit between 1,313 and 1,621 characters and were
    // dark on exactly that floor.
    bodyOrigin: "committed",
    // Derived from the body, never read from a stored flag: a declaration that can contradict
    // the field beside it is how five finished articles kept showing "being prepared".
    translationPending: !hasRealEditorialBody(locale === "en" ? item.content_en : item.content_ar || item.content),
    createdAt: item.created_at,
  };
}


/**
 * Phase 1: the published catalogue is served from content/articles/*.json.
 * The database keeps runtime data only (views and counters), which is merged
 * where it is displayed. Set CONTENT_SOURCE=database to fall back to the old
 * database read path.
 */
function fileArticleToArticle(row: Awaited<ReturnType<typeof readArticleFiles>>[number], locale: Locale): Article {
  return {
    id: row.id,
    title: locale === "en" ? row.title_en ?? "" : row.title_ar,
    slug: row.slug,
    summary: locale === "en" ? row.summary_en ?? undefined : row.summary_ar ?? undefined,
    content: locale === "en" ? row.content_en ?? undefined : row.content_ar ?? undefined,
    author: articleAuthorFor(row.author ?? undefined, locale),
    featuredImageUrl: row.featured_image_url ?? undefined,
    views: 0,
    published: row.published === true,
    categoryId: row.category_id ?? undefined,
    tags: row.tags ?? undefined,
    metadata: row.metadata ?? undefined,
    contentLocale: locale,
    // content/articles/*.json is a reviewed file in this repository, not a runtime row, so the
    // same approval applies. No file body is under the floor today, so this changes nothing on
    // its own - it keeps the rule "in the repository means approved" true rather than true by
    // accident of which file a body happens to live in.
    bodyOrigin: "committed",
    translationPending: !hasRealEditorialBody(locale === "en" ? row.content_en : row.content_ar),
    createdAt: row.created_at ?? new Date(0).toISOString(),
  };
}

function usesFileContent(): boolean {
  return process.env.CONTENT_SOURCE !== "database";
}

/** Views stay in the database; the article body does not. */
const viewsCache = new Map<string, number>();

async function loadViews(ids: string[]): Promise<Map<string, number>> {
  if (!hasSupabaseConfig() || ids.length === 0) return viewsCache;
  try {
    const rows = await supabaseServerAnonRequest<Array<{ id: string; views: number | null }>>(
      `/rest/v1/articles?select=id,views&id=in.(${ids.map((id) => `"${id}"`).join(",")})&limit=${ids.length}`,
      // No timer: a fetch-level revalidate sets the route's revalidate, and the
      // homepage renders this list, so the timer alone made "/" a 5-minute ISR page
      // that the Worker answered on every request instead of the asset layer. The
      // tag stays, so a write can still invalidate the counts explicitly.
      { cache: "force-cache", next: { tags: ["public-article-views"] } },
    );
    for (const row of rows) {
      if (typeof row.views === "number") viewsCache.set(row.id, row.views);
    }
  } catch (error) {
    console.error("[articles] View counters unavailable:", error);
  }
  return viewsCache;
}

async function getFileArticles(locale: Locale, categoryId?: string): Promise<Article[]> {
  const rows = await readArticleFiles();
  const articles = rows
    .map((row) => fileArticleToArticle(row, locale))
    // The database's shelf and published state are applied before anything is filtered, so an
    // article the rows publish is listed even when its file says otherwise, and one the rows
    // unpublish is not, and a shelf filter matches the shelf a reader will see.
    .map((article) => applyCatalogueToArticle(article))
    .filter((article) =>
      article.published &&
      isPublishableEditorialBody(article.content, article.bodyOrigin ?? "row") &&
      // An article whose English body does not exist yet is not offered on the English index.
      // Its URL stays live and says so; listing it would show a reader an Arabic body under an
      // English title, or a fragment of one.
      !(locale === "en" && article.translationPending) &&
      (!categoryId || categoryId === "all" || article.categoryId === categoryId),
    );
  const views = await loadViews(articles.map((article) => article.id));
  return articles.map((article) => ({ ...article, views: views.get(article.id) ?? article.views }));
}

/**
 * Long-form editorial articles ship with the application so the public catalogue always contains
 * in-depth, referenced reading even when the database is empty or a content export is outdated.
 * They are listed first and never duplicate a database article with the same slug.
 *
 * THE ONE DOCUMENTED EXCEPTION to "the database is the single source of the catalogue": these live
 * in src/features/articles/data, not in public.articles, so the generated catalogue in
 * content/article-catalogue.json does not cover them and no row can change them. The page is
 * therefore a union of the rows (plus the exported row bundle) and this list until these become
 * rows - a known state, not a defect to rediscover. scripts/bake-article-catalogue.mjs reports any
 * repository FILE in this position under notInDatabase; this list it cannot see, which is why the
 * exception is written down here.
 *
 * THE EXCEPTION IS ENDING. Migration 20261218120000_code_only_articles_into_library inserts all 58
 * code-only articles as content_library rows, so the union below stops being the only way these
 * reach a reader. Until the two other modules - articles.ts and adsense-editorial.ts, 33 articles
 * between them - are deleted, they are still the only copy of that text, and this comment stays
 * true for them alone. Nothing here merges those two: they have a page and no listing, which is the
 * state the migration ends rather than a second mechanism to keep.
 */
async function withLongformArticles(articles: Article[], locale: Locale, categoryId?: string): Promise<Article[]> {
  const { longform } = await loadEditorialContent();
  const known = new Set(articles.map((article) => article.slug));
  const extras = longform
    .map((article) => mapStaticArticle(article, locale))
    .map((article) => applyCatalogueToArticle(article))
    .filter(
      (article) =>
        article.slug &&
        article.title &&
        !known.has(article.slug) &&
        isPublishableEditorialBody(article.content, article.bodyOrigin ?? "row") &&
        (!categoryId || categoryId === "all" || article.categoryId === categoryId),
    );
  return [...extras, ...articles];
}

export async function getBundledLongformArticles(locale: Locale): Promise<Article[]> {
  return withLongformArticles([], locale);
}

// Resolved articles only. A Promise cached at module scope outlives the request
// that created it, and on a Worker (isolate reused across requests) the next
// request awaiting it throws "promise was created by a request that has since
// ended", which reached visitors as a 500 on every page that lists articles.
const offlineArticlesCache = new Map<Locale, Article[]>();

async function loadOfflineArticles(locale: Locale): Promise<Article[]> {
  const cached = offlineArticlesCache.get(locale);
  if (cached) return cached;

  try {
    const raw = await readPublicText("offline-content/v1/articles.json");
    const rows = JSON.parse(raw) as Record<string, unknown>[];
    const articles = rows
      .filter((row) => row.published === true)
      .map((row) => mapRow(row, locale))
      .filter(
        (article) =>
          article.slug &&
          article.title &&
          isPublishableEditorialBody(article.content, article.bodyOrigin ?? "row"),
      );
    offlineArticlesCache.set(locale, articles);
    return articles;
  } catch {
    return [];
  }
}

async function getFallbackArticles(locale: Locale): Promise<Article[]> {
  const { base, extended, longform } = await loadEditorialContent();
  return Array.from(
    new Map(
      [...base, ...adsenseEditorialArticles, ...extended, ...longform]
        .map((article) => mapStaticArticle(article, locale))
        .filter(
          (article) =>
            article.slug &&
            article.title &&
            isPublishableEditorialBody(article.content, article.bodyOrigin ?? "row"),
        )
        .map((article) => [article.slug, article]),
    ).values(),
  );
}

export async function getArticleCategories(): Promise<ArticleCategory[]> {
  if (!hasSupabaseConfig()) return FALLBACK_CATEGORIES;

  try {
    const rows = await supabaseServerContentRequest<Array<Record<string, unknown>>>(
      "/rest/v1/article_categories?select=id,name_ar,name_en,slug,icon,description_ar,description_en&published=eq.true&order=name_ar.asc",
      { cache: "force-cache", next: { revalidate: 1800 } },
    );

    if (rows.length > 0) {
      return rows.map(row => ({
        id: String(row.id),
        nameAr: String(row.name_ar ?? ""),
        nameEn: String(row.name_en ?? ""),
        slug: String(row.slug ?? ""),
        icon: typeof row.icon === "string" ? row.icon : undefined,
        descriptionAr: typeof row.description_ar === "string" ? row.description_ar : undefined,
        descriptionEn: typeof row.description_en === "string" ? row.description_en : undefined,
      }));
    }
  } catch (error) {
    console.error("[articles] Failed to fetch categories:", error);
  }

  return FALLBACK_CATEGORIES;
}

/**
 * The catalogue the app renders, with the database's shelf - and, when the build's catalogue says
 * the database decides, its published state - applied to every article this build knows about.
 * See article-catalogue-data.ts and scripts/bake-article-catalogue.mjs.
 */
export async function getArticles(categoryId?: string, limit = 100, locale?: Locale): Promise<Article[]> {
  return applyCatalogue(await getArticlesFromSource(categoryId, limit, locale));
}

async function getArticlesFromSource(categoryId?: string, limit = 100, locale?: Locale): Promise<Article[]> {
  const safeLimit = Math.max(1, Math.min(1000, Math.trunc(limit)));
  const activeLocale = locale ?? await getRequestLocale();

  if (usesFileContent()) {
    try {
      const fromFiles = await getFileArticles(activeLocale, categoryId);
      if (fromFiles.length > 0) {
        return (await withLongformArticles(fromFiles, activeLocale, categoryId)).slice(0, safeLimit);
      }
    } catch (error) {
      console.error("[articles] File catalogue unavailable:", error);
    }
  }

  if (hasSupabaseConfig()) {
    try {
      let query =
        "/rest/v1/articles?select=id,title,title_ar,title_en,slug,summary,summary_ar,summary_en,content,content_ar,content_en,author,featured_image_url,views,published,category_id,tags,metadata,created_at&published=eq.true&order=created_at.desc";
      if (categoryId && categoryId !== "all") {
        query += `&category_id=eq.${encodeURIComponent(categoryId)}`;
      }
      query += `&limit=${safeLimit}`;

      const rows = await supabaseServerContentRequest<Array<Record<string, unknown>>>(
        query,
        { cache: "force-cache", next: { tags: ["public-articles"] } },
      );

      if (rows.length === 0) {
        // A successful empty published query is authoritative. Do not resurrect
        // stale database snapshots; retain only bundled editorial fallbacks.
        const staticFallback = await withLongformArticles(
          (await getFallbackArticles(activeLocale)).filter(
            article => !categoryId || categoryId === "all" || article.categoryId === categoryId,
          ),
          activeLocale,
          categoryId,
        );
        const publicationStates = await getDatabasePublicationStates(
          "articles",
          staticFallback.map((article) => article.slug),
        );
        return staticFallback
          .filter((article) =>
            !shouldSuppressOfflineFallback(publicationStates.get(article.slug) ?? "unknown"),
          )
          .slice(0, safeLimit);
      }

      let offlineArticles: Article[] = [];
      try {
        offlineArticles = await loadOfflineArticles(activeLocale);
      } catch (error) {
        console.error("[articles] Offline catalogue unavailable:", error);
      }

      const canonicalArticles = resolveCanonicalPublished(
        rows.map((row) => mapRow(row, activeLocale)),
        [...offlineArticles, ...(await getFallbackArticles(activeLocale))],
      ).filter(
        (article) =>
          article.title &&
          isPublishableEditorialBody(article.content, article.bodyOrigin ?? "row") &&
          (!categoryId || categoryId === "all" || article.categoryId === categoryId),
      );

      return (await withLongformArticles(canonicalArticles, activeLocale, categoryId)).slice(0, safeLimit);
    } catch (error) {
      if (!isUnavailableArticlesTable(error)) {
        console.error("[articles] Failed to fetch published articles:", error);
      }
    }
  }

  let offline = await getFallbackArticles(activeLocale);
  try {
    const localArticles = await loadOfflineArticles(activeLocale);
    if (localArticles.length > 0) offline = localArticles;
  } catch (error) {
    console.error("[articles] Offline catalogue unavailable:", error);
  }

  const fallback = categoryId && categoryId !== "all"
    ? offline.filter(article => article.categoryId === categoryId)
    : offline;

  return (await withLongformArticles(fallback, activeLocale, categoryId)).slice(0, safeLimit);
}

export async function searchArticles(query: string, locale: Locale = "ar"): Promise<Article[]> {
  const cleanQuery = query.trim().slice(0, 100);
  const normalizedQuery = normalizeArabicSearchText(cleanQuery);
  if (!normalizedQuery) return [];

  if (hasSupabaseConfig()) {
    try {
      const rows = await supabaseServerAnonRequest<Array<Record<string, unknown>>>(
        `/rest/v1/articles?select=id,title,title_ar,title_en,slug,summary,summary_ar,summary_en,content,content_ar,content_en,author,featured_image_url,views,published,category_id,tags,metadata,created_at&published=is.true&searchable_normalized=plfts(simple).${encodeURIComponent(normalizedQuery)}&order=created_at.desc&limit=6`,
        { timeoutMs: 3_500, retries: 0, cache: "no-store" },
      );
      const matches = rows
        .map((row) => mapRow(row, locale))
        .filter((article) => article.title && isPublishableEditorialBody(article.content, article.bodyOrigin ?? "row"));
      if (matches.length) {
        const matchedSlugs = new Set(matches.map((article) => article.slug));
        const candidates = (await withLongformArticles(matches, locale)).filter((article) =>
          [article.title, article.summary ?? "", article.content ?? "", ...(article.tags ?? [])]
            .some((value) => normalizeArabicSearchText(value).includes(normalizedQuery)),
        );
        const longformFallbacks = candidates.filter((article) => !matchedSlugs.has(article.slug));
        const publicationStates = await getDatabasePublicationStates(
          "articles",
          longformFallbacks.map((article) => article.slug),
        );
        return candidates
          .filter((article) =>
            matchedSlugs.has(article.slug) ||
            !shouldSuppressOfflineFallback(publicationStates.get(article.slug) ?? "unknown"),
          )
          .slice(0, 6);
      }
    } catch (error) {
      console.error("[articles] Indexed search failed; using bounded fallback:", error);
    }
  }

  return (await getArticles(undefined, 100, locale))
    .filter((article) =>
      [article.title, article.summary ?? "", article.content ?? "", ...(article.tags ?? [])]
        .some((value) => normalizeArabicSearchText(value).includes(normalizedQuery)),
    )
    .slice(0, 6);
}

function isSubstantialPublicArticle(article: Article | null): article is Article & { content: string } {
  return Boolean(
    article?.title?.trim() &&
    article.content?.trim() &&
    isPublishableEditorialBody(article.content, article.bodyOrigin ?? "row"),
  );
}

export async function getArticleBySlug(slug: string, locale?: Locale): Promise<Article | null> {
  const activeLocale = locale ?? await getRequestLocale();
  const safeSlug = slug?.trim();
  if (!safeSlug) return null;

  if (usesFileContent()) {
    try {
      const row = await findArticleFileBySlug(safeSlug);
      if (row) {
        const article = fileArticleToArticle(row, activeLocale);
        if (isSubstantialPublicArticle(article)) {
          const views = await loadViews([article.id]);
          return { ...article, views: views.get(article.id) ?? article.views };
        }
      }
    } catch (error) {
      console.error("[articles] File lookup unavailable:", error);
    }
  }

  if (hasSupabaseConfig()) {
    let databaseLookupFailed = false;
    let rows: Array<Record<string, unknown>> = [];
    try {
      rows = await supabaseServerContentRequest<Array<Record<string, unknown>>>(
        `/rest/v1/articles?select=id,title,title_ar,title_en,slug,summary,summary_ar,summary_en,content,content_ar,content_en,author,featured_image_url,views,published,category_id,tags,metadata,created_at&slug=eq.${encodeURIComponent(safeSlug)}&published=eq.true&limit=1`,
        { timeoutMs: 3_500, retries: 0, cache: "force-cache", next: { tags: ["public-articles"] } },
      );
    } catch (error) {
      databaseLookupFailed = true;
      if (!isUnavailableArticlesTable(error)) {
        console.error("[articles] Failed to fetch article:", error);
      }
    }

    const row = rows[0];
    if (row) {
      const localized = mapRow(row, activeLocale);
      if (isSubstantialPublicArticle(localized)) return localized;

      // English translations are incomplete for part of the published catalogue.
      // Keep the canonical Arabic article accessible instead of turning it into a 404.
      if (activeLocale === "en") {
        const arabicSource = mapRow(row, "ar");
        if (isSubstantialPublicArticle(arabicSource)) return arabicSource;
      }
    } else if (!databaseLookupFailed) {
      const fallbackLocales = activeLocale === "en" ? ["en", "ar"] as const : ["ar"] as const;
      let hasOfflineFallback = false;
      for (const contentLocale of fallbackLocales) {
        try {
          const offlineArticles = await loadOfflineArticles(contentLocale);
          hasOfflineFallback = offlineArticles.some(article => article.slug === safeSlug && isSubstantialPublicArticle(article));
        } catch (error) {
          console.error("[articles] Offline article catalogue unavailable:", error);
        }
        if (!hasOfflineFallback) {
          hasOfflineFallback = (await getFallbackArticles(contentLocale)).some(article => article.slug === safeSlug && isSubstantialPublicArticle(article));
        }
        if (hasOfflineFallback) break;
      }
      if (hasOfflineFallback) {
        const publicationState = await getDatabasePublicationState("articles", safeSlug);
        if (shouldSuppressOfflineFallback(publicationState)) return null;
      }
    }
  }

  for (const contentLocale of activeLocale === "en" ? ["en", "ar"] as const : ["ar"] as const) {
    try {
      const offlineArticles = await loadOfflineArticles(contentLocale);
      const offlineMatch = offlineArticles.find(article => article.slug === safeSlug);
      if (offlineMatch && isSubstantialPublicArticle(offlineMatch)) return offlineMatch;
    } catch (error) {
      console.error("[articles] Offline article catalogue unavailable:", error);
    }
  }

  for (const contentLocale of activeLocale === "en" ? ["en", "ar"] as const : ["ar"] as const) {
    const fallbackMatch = (await getFallbackArticles(contentLocale)).find(article => article.slug === safeSlug);
    if (fallbackMatch && isSubstantialPublicArticle(fallbackMatch)) return fallbackMatch;
  }

  return null;
}
