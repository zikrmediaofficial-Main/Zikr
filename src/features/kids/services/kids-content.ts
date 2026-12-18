import "server-only";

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
        { timeoutMs: 5000, retries: 0 },
      ),
      "Kids public content query",
    )),
    // Defer the service-role call so missing Preview credentials are captured
    // as a rejected result instead of throwing before Promise.allSettled.
    Promise.resolve().then(async () => requireSupabaseRows<KidsVisibilityDbRow>(
      await supabaseServerAdminRequest<unknown>(
        `/rest/v1/kids_content?select=slug&${FALLBACK_SLUG_FILTER}`,
        { timeoutMs: 5000, retries: 0 },
      ),
      "Kids fallback visibility query",
    )),
  ]);

  if (publicResult.status === "rejected") {
    console.error("[kids] Failed to load published content:", publicResult.reason);
  }
  if (shouldTreatKidsContentLookupAsUnavailable(publicResult.status, visibilityResult.status)) {
    throw new Error("Kids content lookup is temporarily unavailable.");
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
    throw new Error("Kids content lookup is temporarily unavailable.");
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

export async function getKidsContentBySlug(
  slug: string,
  locale?: Locale,
  cache?: KidsReadCache,
): Promise<KidsItem | null> {
  const activeLocale = locale ?? await getRequestLocale();
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug) return null;

  const database = await getDatabaseKidsContentBySlug(cleanSlug, cache);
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
