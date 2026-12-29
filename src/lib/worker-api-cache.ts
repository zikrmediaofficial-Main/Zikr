/**
 * Edge cache contract for the public search API.
 *
 * The route returns the same public corpus for signed-in and signed-out readers. Its own
 * in-isolate Map only survives while that Worker isolate is warm, so identical searches
 * landing in another isolate still repeat the database/index work. This key lets the
 * Worker's Cache API reuse the already-public response within a colo for one minute.
 *
 * Keep this deliberately narrow: one GET endpoint, one normalized query and locale,
 * anonymous requests only, and successful JSON responses that explicitly opt into public
 * caching in the route. Errors and any response that varies by reader are never stored.
 */
export const PUBLIC_SEARCH_CACHE_TTL_SECONDS = 60;
const PUBLIC_SEARCH_PATH = "/api/search";

/**
 * Public JSON endpoints the Worker may store, and how long each one may be reused.
 *
 * Two conditions put a path in this table, and a path that fails either one stays out: the
 * response body is the same for every reader, and the route opts in by sending a public
 * Cache-Control. Reader-dependent routes, rate-limited proxies and every admin surface are
 * deliberately absent, because a stored response is shown to someone who never asked for it.
 */
// A key added to this table is a claim that the response is reader-independent. Nothing in it may
// vary by cookie, header, session or query parameter the route reads. If you cannot say why a
// response is the same for every reader, it does not belong here.
export const PUBLIC_API_CACHE_TTLS: Readonly<Record<string, number>> = Object.freeze({
  [PUBLIC_SEARCH_PATH]: PUBLIC_SEARCH_CACHE_TTL_SECONDS,
  // Published kids stories. The feed is assembled from published rows only and carries no
  // per-reader input; it changes when an admin publishes or unpublishes a story, so the TTL is
  // the staleness a takedown waits for. Five minutes is the bound this file accepts.
  "/api/kids/social-posts": 300,
});

/** The lifetime this path asked for, or null when the path is not in the allowlist. */
export function publicApiCacheTtlSeconds(pathname: string): number | null {
  if (!Object.prototype.hasOwnProperty.call(PUBLIC_API_CACHE_TTLS, pathname)) return null;
  const ttl = PUBLIC_API_CACHE_TTLS[pathname];
  return typeof ttl === "number" ? ttl : null;
}

export function publicSearchCacheKey(
  request: Request,
  carriesReaderIdentity = false,
): Request | null {
  if (request.method !== "GET" || carriesReaderIdentity || request.headers.has("authorization")) {
    return null;
  }

  const source = new URL(request.url);
  if (source.pathname !== PUBLIC_SEARCH_PATH) return null;

  const query = source.searchParams.get("q")?.trim() ?? "";
  if (query.length < 2 || query.length > 100) return null;

  // These are the only two inputs read by the route. Ignored query parameters must not
  // create duplicate cache entries, and every non-English locale resolves to Arabic.
  const locale = source.searchParams.get("locale") === "en" ? "en" : "ar";
  const key = new URL(PUBLIC_SEARCH_PATH, source.origin);
  key.searchParams.set("q", query);
  key.searchParams.set("locale", locale);
  return new Request(key.toString(), { method: "GET" });
}

export function canStorePublicSearchResponse(response: Response): boolean {
  if (response.status !== 200 || response.headers.has("set-cookie")) return false;

  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("application/json")) return false;

  const cacheControl = response.headers.get("cache-control")?.toLowerCase() ?? "";
  if (!/(?:^|,)\s*public(?:\s*,|$)/.test(cacheControl)) return false;
  if (/(?:^|,)\s*(?:private|no-store)(?:\s*(?:=|,|$))/.test(cacheControl)) return false;

  const vary = (response.headers.get("vary") ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase());
  if (vary.includes("*") || vary.includes("cookie") || vary.includes("authorization")) {
    return false;
  }

  return true;
}

/**
 * The cache key for a public JSON endpoint, or null when this request may not be stored.
 *
 * The key is the path alone. Neither endpoint's body changes with a query parameter the route
 * ignores, so an ignored parameter must not open a second entry for the same bytes; search
 * still normalizes q and locale below, because those two do change its answer. A path that
 * starts reading a new parameter has to extend its key here rather than keep this one.
 */
export function publicApiCacheKey(
  request: Request,
  carriesReaderIdentity = false,
): Request | null {
  if (request.method !== "GET" || carriesReaderIdentity || request.headers.has("authorization")) {
    return null;
  }

  const source = new URL(request.url);
  if (publicApiCacheTtlSeconds(source.pathname) === null) return null;
  if (source.pathname === PUBLIC_SEARCH_PATH) {
    return publicSearchCacheKey(request, carriesReaderIdentity);
  }

  return new Request(new URL(source.pathname, source.origin).toString(), { method: "GET" });
}

/** The test the search cache applies, named for every public JSON endpoint: 200, JSON, public. */
export const canStorePublicApiResponse = canStorePublicSearchResponse;

/**
 * Rewrite a response into one the Worker may store, for the lifetime its path asked for.
 *
 * The stored copy drops `age` and carries the TTL rather than the route's own header, so a
 * cache hit reports the same freshness a fresh response would have claimed.
 */
export function preparePublicApiCacheResponse(response: Response, ttlSeconds: number): Response {
  const headers = new Headers(response.headers);
  headers.delete("age");
  headers.set(
    "cache-control",
    `public, max-age=${ttlSeconds}, s-maxage=${ttlSeconds}, stale-while-revalidate=${Math.max(ttlSeconds * 2, 300)}`,
  );
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function preparePublicSearchCacheResponse(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.delete("age");
  headers.set(
    "cache-control",
    `public, max-age=${PUBLIC_SEARCH_CACHE_TTL_SECONDS}, s-maxage=${PUBLIC_SEARCH_CACHE_TTL_SECONDS}, stale-while-revalidate=300`,
  );
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
