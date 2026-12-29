// The Worker's cache allowlist and its reader-identity test, as plain functions.
//
// They live here rather than in worker.ts because worker.ts imports the built OpenNext
// worker, so a test cannot load it. The rule that decides what may be cached is the part
// worth exercising directly: an allowlist that quietly widens is a page served to the
// wrong reader, and no amount of reading the source proves which paths it admits.

import { KIDS_PUBLIC_SLUGS } from "./kids-public-slugs";

/**
 * The kids tree is an allowlist of public slugs, and it lives in its own file.
 *
 * /kids/<slug> is one wildcard route whose siblings include parent-dashboard, progress and
 * achievements, which render a child's own state. The two mistakes are not comparable: refusing a
 * public slug costs one uncached page, admitting a private one puts a child's page in a shared
 * cache and serves it to a stranger. So an unrecognised kids slug is never cached, and a new public
 * item earns an entry in KIDS_PUBLIC_SLUGS before it earns a cache - enforced by
 * scripts/tests/kids-public-slugs-match-content.test.ts, which fails in both directions.
 *
 * The list this replaced was six slug prefixes (story-, game-, quiz-, activity-, zikr-kids-,
 * memorize-), which failed the other way: /kids/wudu-steps is a bundled item served to readers and
 * started with none of the six, so it paid a Worker invocation for every visitor.
 */

/**
 * Prefix roots whose sub-paths are public, reader-independent pages. `maxDepth` is how many
 * path segments may follow the root: /videos/<slug> is one, /hadith/<book>/<number> is two.
 * Anything deeper is not a route this app serves and has no business in a cache.
 *
 * `allowedSlugs` narrows a root to an explicit list of first segments. It exists for the kids
 * tree, where the content pages and the per-child pages are siblings and only one of those
 * directions is safe to get wrong.
 */
export const CACHEABLE_DETAIL_ROOTS: ReadonlyArray<{ root: string; maxDepth: number; allowedSlugs?: readonly string[] }> = [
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
  // One segment only: /mushaf/2 is a surah and is served; /mushaf/2/255 is not a route this app
  // answers (measured: 404), so nothing deeper is admitted.
  { root: "/mushaf/", maxDepth: 1 },
  { root: "/en/mushaf/", maxDepth: 1 },
  // The kids content pages. Every one of them rendered on the Worker for each visit, at
  // 10.4 to 28.0 ms of CPU against a 10 ms allowance, which is what served readers a
  // Cloudflare 1102 page instead of a story. They are identical for every reader and change
  // only when the content publishes, so they are exactly what this cache is for.
  // Every one of them is named in KIDS_PUBLIC_SLUGS; a slug that is not named there is not cached.
  { root: "/kids/", maxDepth: 1, allowedSlugs: KIDS_PUBLIC_SLUGS },
  { root: "/en/kids/", maxDepth: 1, allowedSlugs: KIDS_PUBLIC_SLUGS },
  // The verse page. /quran was cached as a hub and /quran/<surah>/<ayah> was in no list at all, so
  // every verse page was a Worker render on every visit: measured 2026-12-22, it answered 200 at
  // 18:15 and 503 at 18:28 while its own index kept serving from the asset layer. Two segments is
  // the depth of the route and of nothing else - /quran/<surah> alone is answered by
  // public/_redirects at the asset layer before the Worker runs, and a third segment is not a route
  // this app serves.
  { root: "/quran/", maxDepth: 2 },
  { root: "/en/quran/", maxDepth: 2 },
  // Stories: the story page. The hub is in CACHEABLE_HUBS and this is its detail; neither was in
  // any list, so /stories was a Worker render for every visitor with nothing stored behind it.
  { root: "/stories/", maxDepth: 1 },
  { root: "/en/stories/", maxDepth: 1 },
  // The reciter page. The hub is in CACHEABLE_HUBS and this is its detail; without it every reciter
  // page rendered on the Worker for each visitor, the same gap /stories had on 2026-12-22.
  { root: "/reciters/", maxDepth: 1 },
  { root: "/en/reciters/", maxDepth: 1 },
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
  "/library", "/en/library",
  // The Qur'an is the heaviest public family on the site and was the one content tree left out of
  // this cache: /mushaf/<surah> renders the surah, its tafsir and its reader state for every
  // visitor, and /quran is its index. Neither carries a reader's own data - the reader's position
  // is a cookie, and a request carrying one is refused before this list is consulted.
  "/quran", "/en/quran",
  // The stories tree. Its hub was in no list at all on 2026-12-22, so it was the one content hub
  // that reached the Worker on every visit and stored nothing; its neighbours were cached and kept
  // serving through the same outage. Identical for every reader: the story rows are published
  // content and the category counts come from the same list.
  "/stories", "/en/stories",
  // The three hubs that render on the Worker for every visit: measured 2026-12-20 at 99 ms
  // (/search), 523 ms (/occasions) and 99 ms (/competitions) of wall time and 90 to 156 KB of
  // HTML, against /qibla at 75 ms, which is cached. They carry nothing that ties them to one
  // reader: two fetches of each signed out came back byte-identical, and a request carrying a
  // reader cookie is refused before this list is consulted.
  "/search", "/en/search",
  "/competitions", "/en/competitions",
  // /occasions counts down to each date ("In 3 days") at render time and /search answers from
  // the index, so both are stored for minutes rather than the day the rest of the cache uses.
  // See cacheTtlSeconds.
  "/occasions", "/en/occasions",
  // The section directory. It is a hub like the ones above and it was the one left out: it reads
  // searchParams, the request locale and the chrome settings row on every visit, so every reader
  // paid a Worker render and a settings read for a page that is the same for all of them.
  //
  // Measured 2026-12-26 against the build serving f797f6c, from the served headers and not from
  // this file: /sections and /en/sections carried no cf-cache-status at all and answered 190/133/176
  // and 156/140/149 ms to first byte, while the cached /stories and /hadith answered 90/91/89 and
  // 92/92/90 ms with cf-cache-status: HIT on the second request.
  //
  // The group landings under it (/sections/<group>) stay out on purpose. They declare force-static
  // with revalidate=false and are prerendered at build time, so the Worker never renders them and
  // this cache would have nothing to store; what a section save changes is the directory's own
  // navigation, and that is retired through the version token instead
  // (src/app/api/admin/sections/route.ts calls the bump).
  "/sections", "/en/sections",
  // The pages still rendering on the Worker for every visitor on 2026-12-29, measured from the
  // served headers rather than from this file: each answered "cache-control: private, no-cache,
  // no-store" with no cf-cache-status, at 300 to 500 ms alone and about 1400 ms under a 16-way
  // burst, against 76 ms for a hit on /hadith/<book>. In the same burst 13 to 38 percent of them
  // died as error 1102 - the Free plan's 10 ms CPU ceiling killing the render, not a quota.
  //
  // Seven of them are the English mirror of an Arabic page the asset layer already serves to every
  // reader from the same prerendered file (/en/qibla, /en/prayer-times, /en/tasbeeh, /en/reciters,
  // /en/tawasheeh, /en/faq, /en/contact). That is the safety argument, and it is the whole of it:
  // the Arabic twin is already shared with strangers, so the English one cannot be holding
  // anything a reader would mind sharing.
  "/qibla", "/en/qibla",
  "/prayer-times", "/en/prayer-times",
  "/tasbeeh", "/en/tasbeeh",
  "/reciters", "/en/reciters",
  "/tawasheeh", "/en/tawasheeh",
  "/tawasheeh/poetry", "/en/tawasheeh/poetry",
  "/faq", "/en/faq",
  "/contact", "/en/contact",
  // The kids hub in English and the kids video hub in both. /kids/videos is a catalogue of
  // published videos: it reads no cookie, no header and no per-child row, and getRequestLocale is
  // locale-stable by design, so one stored copy is right for every reader. The screens that do
  // render a child's own state - /kids/progress, /kids/achievements, the parent dashboard - stay
  // refused by the contract test, and no deeper /kids/videos/<slug> route is admitted here.
  "/en/kids",
  "/kids/videos", "/en/kids/videos",
  // The page a restricted database sends a reader to. A constant notice, and it was being rendered
  // per request and killed under load - the worst moment for it to be missing.
  "/access-unavailable", "/en/access-unavailable",
  // The AI page in both languages. The Arabic one already answers s-maxage=31536000, which is the
  // app saying the page is shareable, while the English one answers "private, no-store" and renders
  // for every visitor: the same mirror mismatch as the seven above.
  "/spiritual-ai", "/en/spiritual-ai",
  // The month page counts down at render time exactly like /occasions, so it gets the same minutes
  // (see cacheTtlSeconds). It was force-dynamic and answered every visitor with a fresh render.
  "/ramadan", "/en/ramadan",
];

/**
 * How long one path may be stored.
 *
 * The default is the Worker's day, which is right for content that only changes when something
 * publishes: a publish bumps the version token and retires every entry anyway, so the TTL is the
 * backstop and not the mechanism. It is wrong for a page whose render is a function of state that
 * moves without a publish.
 *
 * Two cases, both measured on 2026-12-20. /occasions counts down to each date at render time, so a
 * day-old copy says "In 3 days" on the day it is 2. /search answers from the index, and when the
 * index cannot be read it renders its "unavailable" state with a 200 - storing that for a day
 * would turn one transient failure into a day of degraded search in that colo. Minutes bound both.
 * /competitions keeps the day: it renders fixed dates and currently the bundled list.
 */
export function cacheTtlSeconds(pathname: string): number {
  const path = normalisePath(pathname);
  if (path === "/search" || path === "/en/search") return 900;
  if (path === "/sitemap-index.xml" || path === "/manifest.webmanifest") return 900;
  if (path === "/occasions" || path === "/en/occasions") return 900;
  // The month page renders the same countdown from the same rows, so it gets the same minutes.
  if (path === "/ramadan" || path === "/en/ramadan") return 900;
  // The families this cache gained on 2026-12-22, each with its own number rather than the default.
  //
  // A story page keeps the day: its rows change only when something publishes, and a publish
  // retires every entry through the version token, so the TTL is a backstop and not the mechanism.
  if (path.startsWith("/stories/") || path.startsWith("/en/stories/")) return 86_400;
  // A kids content page keeps an hour. The card it renders when its read fails carries
  // data-zikr-unavailable and is stored for a minute of its own (worker-cache-store.ts), so this
  // number is about the page that worked: an hour bounds how stale it can be while costing one
  // render per colo per hour instead of one per visitor.
  if (path.startsWith("/kids/") || path.startsWith("/en/kids/")) return 3_600;
  // A verse page keeps six hours, which is the number the edge already holds a content page for
  // during the Supabase restriction (next.config.ts, s-maxage=21600). The verse text cannot drift,
  // but the tafsir on the same page is edited in the database, and a correction should not sit in
  // the Worker's cache for a day while the edge copy of the same page has already expired.
  if (path.startsWith("/quran/") || path.startsWith("/en/quran/")) return 21_600;
  return 86_400;
}

export function normalisePath(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

/**
 * The route allowlist. A path is cached only when it is one of the public hubs or sits
 * under one of the detail roots at an allowed depth. Everything else — /admin, /api, /auth,
 * /profile, /wishlist, any server action, any POST — is never considered.
 *
 * WHAT STAYS OUT, AND WHY, said once so it does not have to be argued again: /auth/login,
 * /auth/register, /profile, /settings, /wird/plan, /onboarding and every /admin screen render from
 * the reader's own session, and /auth/login also renders the `next` parameter it was handed. Two of
 * them do die as 1102 under load, and the answer is not to cache them - a shared copy of a sign-in
 * page is a page that can send one reader into another reader's account, and a cached admin screen
 * is a screen shown to someone who is not an admin. Their fix is a cheaper render (the login form
 * is a client component and the route only needs searchParams), not an entry in this list.
 */
export function cacheablePublicPath(pathname: string): boolean {
  const path = normalisePath(pathname);
  // The sitemap index is a public XML endpoint, not one of the fixed HTML hub pages.
  if (path === "/sitemap-index.xml" || path === "/manifest.webmanifest") return true;
  if (CACHEABLE_HUBS.includes(path)) return true;
  for (const { root, maxDepth, allowedSlugs } of CACHEABLE_DETAIL_ROOTS) {
    if (!pathname.startsWith(root)) continue;
    const rest = pathname.slice(root.length).split("/").filter(Boolean);
    if (rest.length < 1 || rest.length > maxDepth) continue;
    if (!allowedSlugs) return true;
    // The first segment decides, and only an exact match admits it: a public content slug is
    // cached, and an unrecognised sibling - a private screen today, a new page tomorrow - is not.
    const first = rest[0] ?? "";
    if (allowedSlugs.includes(first)) return true;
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

/**
 * The same rule over a bare Cookie header, for the places that have one rather than a Request.
 *
 * A server component sees the request's cookies, not a Request object, and it needs this answer
 * for the same reason the cache does: a request that carries no reader identity cannot be
 * looking at a signed-in page, so the page does not have to read the account to find out. One
 * rule, two shapes, so the two callers can never drift apart.
 */
export function carriesReaderIdentityCookie(cookieHeader: string | null | undefined): boolean {
  if (!cookieHeader) return false;
  return cookieHeader.split(";").some((part) => {
    const name = (part.split("=")[0] ?? "").trim().toLowerCase();
    if (!name) return false;
    return READER_COOKIE_PREFIXES.some((prefix) => name.startsWith(prefix));
  });
}

export function carriesReaderIdentity(request: Request): boolean {
  if (request.headers.has("authorization")) return true;
  return carriesReaderIdentityCookie(request.headers.get("cookie"));
}

