import { NextRequest, NextResponse } from "next/server";
import {
  searchPage,
  searchCacheKey,
  type SearchLocale,
} from "@/features/search/services/search";

const SEARCH_CACHE_TTL_MS = 60_000;
const SEARCH_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
};
const SEARCH_CACHE_MAX_ENTRIES = 100;
const searchCache = new Map<
  string,
  { expiresAt: number; results: Awaited<ReturnType<typeof searchPage>>["results"] }
>();

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  const requested = request.nextUrl.searchParams.get("locale");
  const locale: SearchLocale = requested === "en" ? "en" : "ar";
  // The locale is part of the key: results differ by language, and a key built from the
  // query alone served the Arabic result set to English readers for a minute after the
  // first search either way.
  const cacheKey = searchCacheKey(query, locale);

  if (query.length < 2) return NextResponse.json([]);
  if (query.length > 100) {
    return NextResponse.json(
      { error: "Search query is too long." },
      { status: 400 },
    );
  }

  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.results, { headers: SEARCH_CACHE_HEADERS });
  }
  if (cached) searchCache.delete(cacheKey);

  try {
    // `searchPage`, not `globalSearch`: the latter returns only the results, and a result set is
    // exactly the wrong thing to hand back when there is no result set to hand back. A failed
    // index used to arrive here as an empty array with a 200, which a reader cannot tell from
    // "nothing matched" - the difference between a search that found nothing and a search that
    // never ran is the whole reason this route exists.
    const outcome = await searchPage(query, locale);
    if (outcome.unavailable) {
      // The body keeps its array shape because the shipped Android client parses this endpoint as
      // an array and must not be handed an object it cannot read. The status and the header carry
      // the truth, and nothing is cached, so the next request asks again instead of replaying a
      // failure for a minute.
      console.error("[api/search] the index did not answer; returning 503 rather than an empty result");
      return NextResponse.json([], {
        status: 503,
        headers: { ...SEARCH_CACHE_HEADERS, "Cache-Control": "no-store", "x-zikr-search": "unavailable" },
      });
    }
    const results = outcome.results;
    searchCache.set(cacheKey, {
      expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
      results,
    });

    if (searchCache.size > SEARCH_CACHE_MAX_ENTRIES) {
      const oldestKey = searchCache.keys().next().value;
      if (oldestKey) searchCache.delete(oldestKey);
    }

    return NextResponse.json(results, { headers: SEARCH_CACHE_HEADERS });
  } catch (error) {
    console.error("[api/search] GET error:", error);
    // Same shape as every other answer from this endpoint, for the same reason: the client parses
    // an array. The status says it failed.
    return NextResponse.json([], {
      status: 500,
      headers: { "Cache-Control": "no-store", "x-zikr-search": "failed" },
    });
  }
}
