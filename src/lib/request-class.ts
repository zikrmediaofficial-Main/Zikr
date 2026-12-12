/**
 * What kind of request this is, for the cost ledger.
 *
 * Worker invocations are billed per request, and a page view is not one request: Next sends an
 * RSC prefetch for every link the reader's viewport brings near, and each of those is an
 * invocation that the reader never sees. Cloudflare's free-plan analytics cannot separate them
 * because it does not expose the query string, so the split has to be made where the request is
 * seen, in the middleware, and reported by whoever counts.
 */
export type RequestClass = "page" | "rsc-prefetch" | "api" | "asset";

const ASSET_PREFIXES = ["/_next/", "/icons/", "/icon/", "/images/", "/fonts/"];
const ASSET_EXTENSIONS = /\.(js|mjs|css|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf|mp3|mp4|webm|txt|xml|json|webmanifest)$/i;

export function classifyRequest(input: {
  pathname: string;
  search?: string;
  headers: { get(name: string): string | null };
}): RequestClass {
  const pathname = input.pathname || "/";
  const search = input.search ?? "";

  if (pathname.startsWith("/api/")) return "api";
  if (ASSET_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return "asset";
  if (ASSET_EXTENSIONS.test(pathname)) return "asset";

  // Next marks a prefetch distinctly from a client-side navigation: both carry rsc=1, only the
  // prefetch carries next-router-prefetch. The purpose header is the older spelling of the same.
  const isRsc = input.headers.get("rsc") === "1";
  const isPrefetch =
    input.headers.get("next-router-prefetch") === "1" ||
    input.headers.get("purpose") === "prefetch" ||
    search.includes("_rsc=");
  if (isRsc && isPrefetch) return "rsc-prefetch";

  return "page";
}
