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

type IndexOutcome =
  | { state: "ok"; results: PublicSearchResult[] }
  | { state: "unconfigured" }
  | { state: "failed" };

async function searchIndexedContent(query: string): Promise<IndexOutcome> {
  if (!isSupabaseConfigured()) return { state: "unconfigured" };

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

    return { state: "ok", results: mapPublicSearchRows(rows) };
  } catch (error) {
    // A failed index is not an unconfigured index. This used to return the same thing for both,
    // and the caller answered a timeout by loading the bundled corpus: the most expensive path in
    // the Worker, taken because the cheap one was slow. A reader on a slow query then paid the
    // timeout and the cold parse, which is how a slow request becomes a dead one.
    console.error("[search] Indexed search failed; answering empty rather than loading the corpus:", error);
    return { state: "failed" };
  }
}

export type SearchOutcome = { results: PublicSearchResult[]; degraded: boolean };

/**
 * The page uses this so a reader can be told the index is unavailable.
 *
 * An empty array and an unreachable index look identical to a caller that only gets an array, and
 * the empty state then tells a reader the library has nothing for their word when the truth is
 * that we could not ask. `degraded` is what lets the page say the second thing instead.
 */
export async function searchContent(query: string): Promise<SearchOutcome> {
  const cleanQuery = query.trim();
  if (cleanQuery.length < 2 || cleanQuery.length > 100) return { results: [], degraded: false };

  const indexed = await searchIndexedContent(cleanQuery);
  if (indexed.state === "ok") {
    return { results: normalizeSurahRows(indexed.results).slice(0, MAX_RESULTS), degraded: false };
  }
  if (indexed.state === "failed") return { results: [], degraded: true };

  const { legacyGlobalSearch } = await import("./legacy-search");
  return { results: await legacyGlobalSearch(cleanQuery), degraded: false };
}

export async function globalSearch(query: string): Promise<PublicSearchResult[]> {
  const cleanQuery = query.trim();
  if (cleanQuery.length < 2 || cleanQuery.length > 100) return [];

  const indexed = await searchIndexedContent(cleanQuery);
  if (indexed.state === "ok") return normalizeSurahRows(indexed.results).slice(0, MAX_RESULTS);

  // A failed index answers empty. Loading the corpus here would make the slow path pay for the
  // fast path's failure, on the query that was already the expensive one.
  if (indexed.state === "failed") return [];

  // Only a deployment with no index configured gets here, and only then does the
  // bundled corpus get loaded, on demand, so the indexed path never pays for it.
  const { legacyGlobalSearch } = await import("./legacy-search");
  return legacyGlobalSearch(cleanQuery);
}
