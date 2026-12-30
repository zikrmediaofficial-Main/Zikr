import { NextRequest, NextResponse } from "next/server";
import {
  PUBLIC_API_CACHE_SCOPE_HEADER,
  PUBLIC_API_CACHE_SCOPE_PUBLIC,
} from "@/lib/worker-api-cache";
import {
  searchCacheKey,
  searchPage,
  type SearchLocale,
} from "@/features/search/services/search";

const SEARCH_CACHE_TTL_MS = 60_000;
const SEARCH_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
  // The framework rewrites the Cache-Control above to `no-cache, no-store` before the Worker
  // reads the response, so the Worker cannot use it to decide what may be stored - it never
  // did, and this endpoint's edge cache answered `miss` on every request because of it. This
  // header carries the same intent in a form the framework leaves alone; the Worker strips it
  // before the response leaves, so it is not part of what a reader receives.
  [PUBLIC_API_CACHE_SCOPE_HEADER]: PUBLIC_API_CACHE_SCOPE_PUBLIC,
};
const SEARCH_CACHE_MAX_ENTRIES = 100;
// A search that could not run is not cached anywhere and does not look like an answer: 503, no-store,
// and its own source value. The Worker's API cache refuses a non-200 and a no-store response by
// itself, so the distinction survives to the edge without the route teaching it anything.
const SEARCH_UNAVAILABLE_HEADERS = {
  "Cache-Control": "no-store",
  "x-zikr-search-source": "unavailable",
};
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
    if (outcome.unavailable === true) {
      // The corpus could not be loaded, so this is not an answer and must not become one: no entry
      // in this isolate's Map, no 200, and a status the edge cache refuses on its own. Nothing is
      // remembered, so the next request retries the corpus instead of replaying this one for a
      // minute - which is what turned one failed load on 16b2945e into three empty answers five
      // seconds apart. A query that genuinely matched nothing is not this state: it is a 200 with
      // an empty array, and it is cached below like any other answer.
      return NextResponse.json(
        { error: "Search is temporarily unavailable." },
        { status: 503, headers: SEARCH_UNAVAILABLE_HEADERS },
      );
    }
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
      // A thrown failure is the same class as an unreadable corpus: nothing was answered, so
      // nothing may be held.
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
