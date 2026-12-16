import { NextRequest, NextResponse } from "next/server";
import {
  globalSearch,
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
  { expiresAt: number; results: Awaited<ReturnType<typeof globalSearch>> }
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
    const results = await globalSearch(query, locale);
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
    return NextResponse.json(
      { error: "Failed to search" },
      { status: 500 },
    );
  }
}
