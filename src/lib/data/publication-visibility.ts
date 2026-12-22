import "server-only";

import { supabaseServerAdminRequest } from "@/lib/supabase/server";
import type { DatabasePublicationState, PublicContentTable } from "./publication-visibility-contract";

const CACHE_TTL_MS = 30_000;
const UNKNOWN_CACHE_TTL_MS = 5_000;
const BATCH_LOOKUP_SIZE = 40;
type CacheEntry = { state: DatabasePublicationState; expiresAt: number };
const publicationStateCache = new Map<string, CacheEntry>();

/**
 * Resolve an authoritative publication state for a known offline/static slug.
 * Callers must first confirm that a fallback record exists; the bounded value
 * cache prevents repeated public misses from amplifying service-role reads.
 * Values only: a promise cached at module scope outlives the request that
 * created it, and a Worker isolate that is reused across requests throws
 * "promise was created by a request that has since ended" when a later request
 * awaits it.
 */
export async function getDatabasePublicationState(
  table: PublicContentTable,
  slug: string,
): Promise<DatabasePublicationState> {
  const cleanSlug = slug.trim();
  if (!cleanSlug) return "missing";

  const cacheKey = table + ":" + cleanSlug;
  const cached = publicationStateCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.state;
  const lookup = (async (): Promise<DatabasePublicationState> => {
    try {
      const rows = await supabaseServerAdminRequest<Array<{ published: boolean | null }>>(
        `/rest/v1/${table}?select=published&slug=eq.${encodeURIComponent(cleanSlug)}&limit=1`,
        { cache: "no-store", timeoutMs: 5000, retries: 0 },
      );
      if (!rows.length) return "missing";
      return rows[0].published === true ? "published" : "unpublished";
    } catch (error) {
      console.error(`[publication-visibility] Failed to verify ${table} slug:`, error);
      return "unreachable";
    }
  })();

  try {
    const state = await lookup;
    const ttl = state === "unknown" || state === "unreachable" ? UNKNOWN_CACHE_TTL_MS : CACHE_TTL_MS;
    publicationStateCache.set(cacheKey, { state, expiresAt: Date.now() + ttl });
    return state;
  } catch {
    return "unreachable";
  }
}

/**
 * Resolve a bounded set of known fallback slugs with one service-role query per
 * batch. This keeps list/search fallbacks consistent with detail-route
 * publication checks without issuing one request per item.
 */
export async function getDatabasePublicationStates(
  table: PublicContentTable,
  slugs: string[],
): Promise<Map<string, DatabasePublicationState>> {
  const cleanSlugs = [...new Set(slugs.map((slug) => slug.trim()).filter(Boolean))];
  const states = new Map<string, DatabasePublicationState>();
  const unresolved: string[] = [];

  for (const slug of cleanSlugs) {
    const cacheKey = table + ":" + slug;
    const cached = publicationStateCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      states.set(slug, cached.state);
      continue;
    }

    unresolved.push(slug);
  }

  for (let offset = 0; offset < unresolved.length; offset += BATCH_LOOKUP_SIZE) {
    const batch = unresolved.slice(offset, offset + BATCH_LOOKUP_SIZE);
    const values = batch
      .map((slug) => `"${slug.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`)
      .join(",");
    const filter = `in.(${values})`;
    const lookup = (async () => {
      try {
        const rows = await supabaseServerAdminRequest<
          Array<{ slug: string; published: boolean | null }>
        >(
          `/rest/v1/${table}?select=slug,published&slug=${encodeURIComponent(filter)}`,
          { cache: "no-store", timeoutMs: 5000, retries: 0 },
        );
        const bySlug = new Map<string, DatabasePublicationState>();
        for (const row of rows) {
          if (typeof row.slug !== "string") continue;
          bySlug.set(row.slug, row.published === true ? "published" : "unpublished");
        }
        return new Map(
          batch.map((slug) => [slug, bySlug.get(slug) ?? "missing"] as const),
        );
      } catch (error) {
        console.error(
          `[publication-visibility] Failed to verify ${table} fallback slugs:`,
          error,
        );
        return new Map(
          batch.map((slug) => [slug, "unreachable"] as const),
        );
      }
    })();

    const batchStates = await lookup;
    for (const slug of batch) {
      const state = batchStates.get(slug) ?? "unknown";
      const ttl = state === "unknown" || state === "unreachable" ? UNKNOWN_CACHE_TTL_MS : CACHE_TTL_MS;
      const cacheKey = table + ":" + slug;
      publicationStateCache.set(cacheKey, { state, expiresAt: Date.now() + ttl });
      states.set(slug, state);
    }
  }

  return states;
}
