import "server-only";

import { isSupabaseConfigured, supabaseServerAnonRequest } from "@/lib/supabase/server";
import { mapPublicSearchRows, type PublicSearchResult } from "@/features/search/public-search-results";

import { normalizeSurahRows } from "./surah-labels";

export type { PublicSearchResult } from "@/features/search/public-search-results";

const MAX_RESULTS = 40;

/**
 * Search answers from the index, and from nothing else.
 *
 * It used to merge three more sources into every response inside the Worker: a
 * local scan of the Quran text, a filter over every bundled long-form article's
 * full content, and, when the index was unavailable, a fan-out to seven bundled
 * services. On a cold isolate that meant reading and parsing tens of megabytes of
 * JSON before the first result could be returned, which is what put this route
 * against the Worker's resource ceiling: measured on the deployed build,
 * /api/search took 11.0 s and 12.9 s cold against 0.97 s warm, and 4597
 * invocations were terminated for exceeding limits in one UTC day.
 *
 * The local scans were also redundant. The index returns every type the local
 * scan produced: a query for الصبر comes back with article 6, ayah 6, content 6,
 * dua 3, hadith 1, prophet 1, story 1. So the merge was adding rows the index had
 * already matched.
 *
 * The bundled readers are not imported here at all. If one comes back into this
 * file's import graph, scripts/tests/search-route-corpus-free.test.mjs fails.
 */

async function searchIndexedContent(query: string): Promise<PublicSearchResult[] | null> {
  if (!isSupabaseConfigured()) return null;

  try {
    const rows = await supabaseServerAnonRequest<unknown[]>(
      "/rest/v1/rpc/search_public_content",
      {
        method: "POST",
        body: JSON.stringify({ p_query: query, p_limit: MAX_RESULTS }),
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

export async function globalSearch(query: string): Promise<PublicSearchResult[]> {
  const cleanQuery = query.trim();
  if (cleanQuery.length < 2 || cleanQuery.length > 100) return [];

  const indexedResults = await searchIndexedContent(cleanQuery);
  if (indexedResults !== null) return normalizeSurahRows(indexedResults).slice(0, MAX_RESULTS);

  // Only a deployment with no index configured gets here, and only then does the
  // bundled corpus get loaded, on demand, so the indexed path never pays for it.
  const { legacyGlobalSearch } = await import("./legacy-search");
  return legacyGlobalSearch(cleanQuery);
}
