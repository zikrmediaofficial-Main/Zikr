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
