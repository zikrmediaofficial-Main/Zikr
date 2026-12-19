import { NextRequest, NextResponse } from "next/server";
import {
  searchCacheKey,
  searchPage,
  type SearchLocale,
} from "@/features/search/services/search";

const SEARCH_CACHE_TTL_MS = 60_000;
const SEARCH_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
};
const SEARCH_CACHE_MAX_ENTRIES = 100;
const searchCache = new Map<
  string,
  { expiresAt: number; results: Awaited<ReturnType<typeof searchPage>>["results"]; local: boolean }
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
    return NextResponse.json(cached.results, {
      // The body stays an array so nothing that already reads it breaks; the source is a header.
      headers: cached.local ? { ...SEARCH_CACHE_HEADERS, "x-zikr-search-source": "local" } : SEARCH_CACHE_HEADERS,
    });
  }
  if (cached) searchCache.delete(cacheKey);

  try {
    // searchPage rather than globalSearch: the caller needs to know whether the answer came from
    // the local copy, and globalSearch throws that away.
    const outcome = await searchPage(query, locale);
    const results = outcome.results;
    const local = outcome.local === true;
    searchCache.set(cacheKey, {
      expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
      results,
      local,
    });

    if (searchCache.size > SEARCH_CACHE_MAX_ENTRIES) {
      const oldestKey = searchCache.keys().next().value;
      if (oldestKey) searchCache.delete(oldestKey);
    }

    return NextResponse.json(results, {
      headers: local ? { ...SEARCH_CACHE_HEADERS, "x-zikr-search-source": "local" } : SEARCH_CACHE_HEADERS,
    });
  } catch (error) {
    console.error("[api/search] GET error:", error);
    return NextResponse.json(
      { error: "Failed to search" },
      { status: 500 },
    );
  }
}
