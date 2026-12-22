import "server-only";

import { cache } from "react";

import { isSupabaseConfigured, supabaseServerAdminRequest, supabaseServerAnonRequest } from "@/lib/supabase/server";
import { requireSupabaseRows } from "@/lib/supabase/array-response";
import {
  kidsContent,
  normalizeKidsContentRow,
  type KidsItem,
} from "@/features/kids/data/content";
import type { Locale } from "@/lib/i18n";
import { getRequestLocale } from "@/lib/i18n/server";
import {
  KidsContentUnavailableError,
  isKidsContentUnavailableError,
  getFallbackKidsContentBySlug,
  hasKidsEnglishContent,
  isKidsContentPubliclyVisible,
  mergeKidsContentWithFallback,
  normalizeKidsContentSlug,
  prepareKidsFallbackContent,
  shouldTreatKidsContentLookupAsUnavailable,
} from "@/features/kids/services/kids-content-visibility";

type KidsDbRow = Record<string, unknown>;

function dedupeBySlug(items: KidsItem[]): KidsItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const slug = item.slug.trim().toLowerCase();
    if (!slug || seen.has(slug)) return false;
    seen.add(slug);
    return true;
  });
}

const FALLBACK_KIDS_CONTENT = prepareKidsFallbackContent(dedupeBySlug(kidsContent));

type KidsVisibilityDbRow = { slug?: unknown };

type KidsDatabaseState = {
  configured: boolean;
  items: KidsItem[];
  knownSlugs: Set<string> | null;
};

const FALLBACK_SLUG_FILTER = `slug=in.(${FALLBACK_KIDS_CONTENT.map((item) => item.slug).join(",")})`;

async function getDatabaseKidsContent(): Promise<KidsDatabaseState> {
  if (!isSupabaseConfigured()) return { configured: false, items: [], knownSlugs: null };

  const [publicResult, visibilityResult] = await Promise.allSettled([
    Promise.resolve().then(async () => requireSupabaseRows<KidsDbRow>(
      await supabaseServerAnonRequest<unknown>(
        `/rest/v1/kids_content?select=*&published=eq.true&is_active=eq.true&order=created_at.desc&limit=1000`,
        { timeoutMs: 3500, retries: 0 },
      ),
      "Kids public content query",
    )),
    // Defer the service-role call so missing Preview credentials are captured
    // as a rejected result instead of throwing before Promise.allSettled.
    Promise.resolve().then(async () => requireSupabaseRows<KidsVisibilityDbRow>(
      await supabaseServerAdminRequest<unknown>(
        `/rest/v1/kids_content?select=slug&${FALLBACK_SLUG_FILTER}`,
        { timeoutMs: 3500, retries: 0 },
      ),
      "Kids fallback visibility query",
    )),
  ]);

  if (publicResult.status === "rejected") {
    console.error("[kids] Failed to load published content:", publicResult.reason);
  }
  if (shouldTreatKidsContentLookupAsUnavailable(publicResult.status, visibilityResult.status)) {
    throw new KidsContentUnavailableError();
  }
  if (visibilityResult.status === "rejected") {
    console.error("[kids] Failed to verify fallback content visibility:", visibilityResult.reason);
  }

  const items = publicResult.status === "fulfilled"
    ? dedupeBySlug(
        publicResult.value
          .map((row) => normalizeKidsContentRow(row))
          .filter((item): item is KidsItem => item !== null && isKidsContentPubliclyVisible(item)),
      )
    : [];
  const knownSlugs = visibilityResult.status === "fulfilled"
    ? new Set(
        visibilityResult.value
          .map((row) => normalizeKidsContentSlug(row.slug))
          .filter(Boolean),
      )
    : null;

  return { configured: true, items, knownSlugs };
}

type KidsReadCache = { cacheable?: boolean };

/**
 * A route with generateStaticParams renders inside a static context, and a no-store read
 * there is a bailout error rather than a read - that is what turned every Arabic kids
 * content slug into a 500 from 2026-12-15 23:00Z. The 404 guard in the layout still needs
 * the row, so the layout asks for a cacheable read. It carries no time-based revalidate:
 * on this deployment that would make the route ISR and put every view on a Worker
 * invocation, so the deploy and the cache tags carry the change instead.
 */
function cacheInit(cache?: KidsReadCache) {
  return cache?.cacheable ? { cache: "force-cache" as const } : {};
}

async function getDatabaseKidsContentBySlug(slug: string, cache?: KidsReadCache): Promise<{
  configured: boolean;
  item: KidsItem | null;
  knownSlugs: Set<string> | null;
}> {
  if (!isSupabaseConfigured()) return { configured: false, item: null, knownSlugs: null };
  const encodedSlug = encodeURIComponent(slug);

  const [publicResult, visibilityResult] = await Promise.allSettled([
    Promise.resolve().then(async () => requireSupabaseRows<KidsDbRow>(
      await supabaseServerAnonRequest<unknown>(
        `/rest/v1/kids_content?select=*&slug=eq.${encodedSlug}&published=eq.true&is_active=eq.true&limit=1`,
        // A request that can hold a Worker for ten seconds and then retry is a
        // request that can kill it: Cloudflare answers 1102 when the invocation
        // runs out of budget, and the page behind it never renders. Three seconds
        // with no retry is enough for a healthy database and short enough that a
        // sick one cannot take the Worker with it. The client falls back to the
        // bundled content at four seconds.
        { timeoutMs: 3_000, retries: 0, ...cacheInit(cache) },
      ),
      "Kids public content detail query",
    )),
    Promise.resolve().then(async () => requireSupabaseRows<KidsVisibilityDbRow>(
      await supabaseServerAdminRequest<unknown>(
        `/rest/v1/kids_content?select=slug&slug=eq.${encodedSlug}&limit=1`,
        { timeoutMs: 3_000, retries: 0, ...cacheInit(cache) },
      ),
      "Kids detail visibility query",
    )),
  ]);

  if (publicResult.status === "rejected") {
    console.error("[kids] Failed to load content by slug:", publicResult.reason);
  }
  if (visibilityResult.status === "rejected") {
    console.error("[kids] Failed to verify fallback slug visibility:", visibilityResult.reason);
  }
  if (shouldTreatKidsContentLookupAsUnavailable(publicResult.status, visibilityResult.status)) {
    throw new KidsContentUnavailableError();
  }

  const normalizedItem = publicResult.status === "fulfilled" && publicResult.value[0]
    ? normalizeKidsContentRow(publicResult.value[0])
    : null;
  const databaseItem = normalizedItem && isKidsContentPubliclyVisible(normalizedItem)
    ? normalizedItem
    : null;
  const knownSlugs = visibilityResult.status === "fulfilled"
    ? new Set(
        visibilityResult.value
          .map((row) => normalizeKidsContentSlug(row.slug))
          .filter(Boolean),
      )
    : null;

  return { configured: true, item: databaseItem, knownSlugs };
}

export async function getKidsContent(locale?: Locale): Promise<KidsItem[]> {
  const activeLocale = locale ?? await getRequestLocale();
  const database = await getDatabaseKidsContent();
  if (!database.configured) {
    const fallback = FALLBACK_KIDS_CONTENT.filter(isKidsContentPubliclyVisible);
    return activeLocale === "en"
      ? fallback.filter(hasKidsEnglishContent)
      : fallback;
  }

  // If the visibility lookup fails, return only database-approved rows. Never
  // guess that a missing public row is safe to restore from static fallback.
  const merged = database.knownSlugs
    ? mergeKidsContentWithFallback(database.items, FALLBACK_KIDS_CONTENT, database.knownSlugs)
    : database.items;
  return activeLocale === "en"
    ? merged.filter(hasKidsEnglishContent)
    : merged;
}

/**
 * The copy that ships in the build, for the case where the read did not answer at all.
 *
 * During an outage a detail page serves the saved copy rather than telling a child the activity
 * does not exist. The boundary is the whole thing, and it is the boundary the classification above
 * draws:
 *
 *   - a read that FAILED (402, a throw, a timeout) falls back to the bundled item;
 *   - a read that SUCCEEDED and returned no row does not - that slug answers 404, exactly as
 *     before, because a withdrawn page must not be resurrected by an outage.
 *
 * The source is `kidsContent` in this feature's data module: hand-committed, shipped in the build,
 * nothing fetched live and nothing read from a cache this code cannot name. The trade that buys,
 * stated here because this is where it will be read: a failed read serves the bundled item, the
 * bundle is hand-committed rather than generated from published rows, so an item withdrawn after
 * the last deploy keeps serving until the next deploy - and that window exists only while reads
 * are failing.
 */
function bundledKidsDetail(slug: string, locale: Locale): KidsItem | null {
  const fallback = FALLBACK_KIDS_CONTENT.find((item) => item.slug.toLowerCase() === slug) ?? null;
  if (!fallback || !isKidsContentPubliclyVisible(fallback)) return null;
  if (locale === "en" && !hasKidsEnglishContent(fallback)) return null;
  return fallback;
}

export async function getKidsContentBySlug(
  slug: string,
  locale?: Locale,
  cache?: KidsReadCache,
): Promise<KidsItem | null> {
  const activeLocale = locale ?? await getRequestLocale();
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug) return null;

  let database: Awaited<ReturnType<typeof getDatabaseKidsContentBySlug>>;
  try {
    database = await getDatabaseKidsContentBySlug(cleanSlug, cache);
  } catch (error) {
    if (!isKidsContentUnavailableError(error)) throw error;
    // The read failed. Serve the copy that shipped in this build, for the slugs that copy holds;
    // anything else stays a failure, so the page answers "unavailable" rather than inventing an
    // item. The log line names the slug so an operator can tell which pages were served from the
    // bundle during the outage.
    const bundled = bundledKidsDetail(cleanSlug, activeLocale);
    if (!bundled) throw error;
    console.warn(`[kids] Read failed; serving the bundled copy of ${cleanSlug} from this build`);
    return bundled;
  }
  if (!database.configured) {
    const fallback = FALLBACK_KIDS_CONTENT.find((item) => item.slug.toLowerCase() === cleanSlug) ?? null;
    if (!fallback || !isKidsContentPubliclyVisible(fallback)) return null;
    if (activeLocale === "en" && !hasKidsEnglishContent(fallback)) return null;
    return fallback;
  }

  if (database.item) {
    if (activeLocale === "en" && !hasKidsEnglishContent(database.item)) return null;
    return database.item;
  }

  if (!database.knownSlugs) return null;
  const fallback = getFallbackKidsContentBySlug(cleanSlug, FALLBACK_KIDS_CONTENT, database.knownSlugs);
  if (activeLocale === "en" && (!fallback || !hasKidsEnglishContent(fallback))) return null;
  return fallback;
}

/**
 * One read per request, shared by the layout body and its metadata.
 *
 * `generateMetadata` and the layout body ask the same question about the same slug, and before
 * this each call issued its own pair of Supabase requests - the published row as anon, and the
 * service-role visibility row - so one view of a kids detail page spent four REST round trips
 * inside the Worker before it rendered anything. On 2026-12-22, with the project answering 402 to
 * every call, that was enough work on the failure path to put the invocation over its CPU limit:
 * /kids/wudu-steps answered 503 "error code: 1102" on one try and a bare 500 on the next, seconds
 * apart, while /kids/zikr-coloring answered 200.
 *
 * cache() scopes the memo to one render, which is exactly the scope the two callers share - the
 * same reason the hadith service memoizes its book and hadith reads. It is keyed on the
 * arguments, so the cacheable flag is a module constant rather than an object literal: two
 * literals with the same contents are two different keys, and the dedupe would quietly not
 * happen.
 */
const DETAIL_READ_CACHE: KidsReadCache = { cacheable: true };

export const getKidsDetailContent = cache(
  (slug: string, locale: Locale = "ar"): Promise<KidsItem | null> =>
    getKidsContentBySlug(slug, locale, DETAIL_READ_CACHE),
);
