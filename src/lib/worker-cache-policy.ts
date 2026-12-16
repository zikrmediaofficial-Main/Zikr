// The Worker's cache allowlist and its reader-identity test, as plain functions.
//
// They live here rather than in worker.ts because worker.ts imports the built OpenNext
// worker, so a test cannot load it. The rule that decides what may be cached is the part
// worth exercising directly: an allowlist that quietly widens is a page served to the
// wrong reader, and no amount of reading the source proves which paths it admits.

/**
 * Prefix roots whose sub-paths are public, reader-independent pages. `maxDepth` is how many
 * path segments may follow the root: /videos/<slug> is one, /hadith/<book>/<number> is two.
 * Anything deeper is not a route this app serves and has no business in a cache.
 */
export const CACHEABLE_DETAIL_ROOTS: ReadonlyArray<{ root: string; maxDepth: number }> = [
  { root: "/hadith/", maxDepth: 2 },
  { root: "/en/hadith/", maxDepth: 2 },
  { root: "/dua/", maxDepth: 1 },
  { root: "/en/dua/", maxDepth: 1 },
  { root: "/videos/", maxDepth: 1 },
  { root: "/en/videos/", maxDepth: 1 },
  { root: "/companions/", maxDepth: 1 },
  { root: "/en/companions/", maxDepth: 1 },
  { root: "/prophets/", maxDepth: 1 },
  { root: "/en/prophets/", maxDepth: 1 },
  { root: "/library/", maxDepth: 2 },
  { root: "/en/library/", maxDepth: 2 },
  { root: "/duas/", maxDepth: 1 },
  { root: "/en/duas/", maxDepth: 1 },
];

/**
 * Hub pages that are identical for every reader and change only when content publishes.
 * They were the other half of the measured cost: /videos renders a list query that pulls
 * 94 rows and 344 KB of JSON on every request.
 */
export const CACHEABLE_HUBS: readonly string[] = [
  "/hadith", "/en/hadith",
  "/dua", "/en/dua",
  "/videos", "/en/videos",
  "/companions", "/en/companions",
  "/prophets", "/en/prophets",
  "/duas", "/en/duas",
  "/library", "/en/library",
];

export function normalisePath(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

/**
 * The route allowlist. A path is cached only when it is one of the public hubs or sits
 * under one of the detail roots at an allowed depth. Everything else — /admin, /api, /auth,
 * /profile, /wishlist, any server action, any POST — is never considered.
 */
export function cacheablePublicPath(pathname: string): boolean {
  const path = normalisePath(pathname);
  if (CACHEABLE_HUBS.includes(path)) return true;
  for (const { root, maxDepth } of CACHEABLE_DETAIL_ROOTS) {
    if (!pathname.startsWith(root)) continue;
    const rest = pathname.slice(root.length).split("/").filter(Boolean);
    if (rest.length >= 1 && rest.length <= maxDepth) return true;
  }
  return false;
}

/**
 * Cookies and headers that mean "this request may render for a signed-in reader".
 *
 * The first version of this cache relied only on the response (no set-cookie, no Vary:
 * Cookie). That is not enough for the routes added here: the layout reads the session
 * cookie to render the account state in the header, so the same URL can produce two
 * different documents for two different readers while setting no cookie and varying on
 * nothing. A request that carries an identity is therefore never served from cache and
 * never stored.
 */
export const READER_COOKIE_PREFIXES = ["sb-", "__session", "__host-sb-"];

export function carriesReaderIdentity(request: Request): boolean {
  if (request.headers.has("authorization")) return true;
  const cookie = request.headers.get("cookie");
  if (!cookie) return false;
  return cookie.split(";").some((part) => {
    const name = (part.split("=")[0] ?? "").trim().toLowerCase();
    if (!name) return false;
    return READER_COOKIE_PREFIXES.some((prefix) => name.startsWith(prefix));
  });
}

