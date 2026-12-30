/**
 * Edge cache contract for the public search API.
 *
 * The route returns the same public corpus for signed-in and signed-out readers. Its own
 * in-isolate Map only survives while that Worker isolate is warm, so identical searches
 * landing in another isolate still repeat the database/index work. This key lets the
 * Worker's Cache API reuse the already-public response within a colo for one minute.
 *
 * Keep this deliberately narrow: one GET endpoint, one normalized query and locale,
 * anonymous requests only, and successful JSON responses that carry the scope mark below.
 */
export const PUBLIC_SEARCH_CACHE_TTL_SECONDS = 60;
const PUBLIC_SEARCH_PATH = "/api/search";

/**
 * The header a route uses to say "this response may be stored at the edge".
 *
 * It exists because the route's own Cache-Control does not survive the framework. Next
 * rewrites a dynamic route's Cache-Control to `no-cache, no-store, must-revalidate` on the
 * way out, and the Worker reads the response after that rewrite, so a storability test that
 * read Cache-Control could never pass. Measured on production on 2026-12-30: three
 * identical /api/search requests in one colo, two seconds apart, all answered
 * `x-zikr-api-cache: miss` with `cache-control: no-cache, no-store, must-revalidate` on the
 * wire while the route itself sets `public`. The cache was reviewed as working and had
 * never stored an entry.
 *
 * A custom header is not rewritten: the same route sets `x-zikr-search-source` and it
 * reaches the client intact. So the mark carries the intent, and the Worker strips it
 * before the response leaves, because how a deployment stored a body is not something a
 * reader needs to learn from a header.
 */
export const PUBLIC_API_CACHE_SCOPE_HEADER = "x-zikr-api-cache-scope";

/** The only value that permits storage. Anything else - including a wrong or missing value - refuses. */
export const PUBLIC_API_CACHE_SCOPE_PUBLIC = "public";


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

/**
 * Whether this response may be stored.
 *
 * The scope mark, not Cache-Control: see PUBLIC_API_CACHE_SCOPE_HEADER for the measurement
 * that forced it. The other conditions are unchanged - a successful response, JSON, no
 * cookie, and nothing that varies by reader - so a route that starts sending a Set-Cookie
 * or a reader-dependent Vary still falls out of the cache without anyone editing this file.
 */
export function canStorePublicApiResponse(response: Response): boolean {
  if (response.status !== 200 || response.headers.has("set-cookie")) return false;
  if (response.headers.get(PUBLIC_API_CACHE_SCOPE_HEADER) !== PUBLIC_API_CACHE_SCOPE_PUBLIC) {
    return false;
  }

  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("application/json")) return false;

  const vary = (response.headers.get("vary") ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase());
  if (vary.includes("*") || vary.includes("cookie") || vary.includes("authorization")) {
    return false;
  }

  return true;
}

/** The name this test had when it read Cache-Control; kept so an import that lags still compiles. */
export const canStorePublicSearchResponse = canStorePublicApiResponse;

/**
 * Remove the scope mark from a response on its way to a reader.
 *
 * Applied to every response this path returns - stored, passed through, or refused - so the
 * mark never becomes part of the public contract of the endpoint.
 */
export function stripPublicApiCacheScope(response: Response): Response {
  if (!response.headers.has(PUBLIC_API_CACHE_SCOPE_HEADER)) return response;
  const headers = new Headers(response.headers);
  headers.delete(PUBLIC_API_CACHE_SCOPE_HEADER);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function preparePublicSearchCacheResponse(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.delete("age");
  headers.delete(PUBLIC_API_CACHE_SCOPE_HEADER);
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
