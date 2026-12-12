/**
 * Route -> content mapping for the first-party analytics layer.
 *
 * Pure functions only: no window, no network, no client imports, so the mapping can be
 * tested and reused by any surface. `track.ts` owns the transport.
 */

export type ContentRef = {
  /** Stored in `user_behavior.content_type`. */
  contentType: string;
  /**
   * Human-readable reference (slug, number, ayah). `user_behavior.content_id` is a uuid
   * column, so slugs live in metadata and content_id stays null unless the route carries one.
   */
  ref: string | null;
};

/**
 * Areas where behaviour is never recorded: staff tooling, auth, account screens, and kids,
 * where no child activity is tracked at all.
 */
const EXCLUDED_PREFIXES = [
  "/admin",
  "/api",
  "/auth",
  "/kids",
  "/profile",
  "/settings",
  "/offline-library",
  "/data-deletion",
  "/p",
] as const;

const CONTENT_ROUTES: Array<{ pattern: RegExp; contentType: string; refPrefix?: string }> = [
  { pattern: /^\/quran\/([^/]+)\/([^/]+)\/?$/, contentType: "quran_ayah" },
  { pattern: /^\/quran\/([^/]+)\/?$/, contentType: "quran_surah" },
  { pattern: /^\/hadith\/([^/]+)\/([^/]+)\/?$/, contentType: "hadith" },
  { pattern: /^\/hadith\/([^/]+)\/?$/, contentType: "hadith_book" },
  // A route move must not split the same editorial article across analytics types.
  // The knowledge shelf has its own content and is not an article slug.
  { pattern: /^\/articles\/([^/]+)\/?$/, contentType: "article" },
  { pattern: /^\/library\/((?!knowledge\/?$)[^/]+)\/?$/, contentType: "article" },
  // Preserve the generic analytics identity of the old /content detail routes too.
  { pattern: /^\/library\/knowledge\/([^/]+)\/?$/, contentType: "content", refPrefix: "content/" },
  { pattern: /^\/dua\/([^/]+)\/?$/, contentType: "dua" },
  { pattern: /^\/videos\/([^/]+)\/?$/, contentType: "video" },
  { pattern: /^\/stories\/([^/]+)\/?$/, contentType: "story" },
  { pattern: /^\/prophets\/([^/]+)\/?$/, contentType: "prophet_story" },
  { pattern: /^\/companions\/([^/]+)\/?$/, contentType: "companion_story" },
  { pattern: /^\/battles\/([^/]+)\/?$/, contentType: "battle_story" },
];

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isExcludedPath(pathname: string): boolean {
  const path = pathname.split("?")[0] || "/";
  return EXCLUDED_PREFIXES.some(prefix => path === prefix || path.startsWith(`${prefix}/`));
}

/** Strip the locale prefix the app serves under, so `/en/quran/2` maps like `/quran/2`. */
export function stripLocale(pathname: string): string {
  const path = (pathname.split("?")[0] || "/").replace(/\/+$/, "");
  const localized = path.match(/^\/(ar|en)(\/.*)?$/);
  if (localized) return localized[2] && localized[2].length > 0 ? localized[2] : "/";
  return path.length > 0 ? path : "/";
}

/**
 * Describe a pathname as a content reference. Returns null for excluded areas; every other
 * path falls back to a generic page view so traffic is never silently dropped.
 */
export function describeRoute(pathname: string): ContentRef | null {
  if (isExcludedPath(pathname)) return null;
  const path = stripLocale(pathname);

  for (const route of CONTENT_ROUTES) {
    const match = path.match(route.pattern);
    if (!match) continue;
    const ref = match.slice(1).filter(Boolean).join("/");
    if (route.refPrefix) return { contentType: route.contentType, ref: route.refPrefix + ref };
    return { contentType: route.contentType, ref: ref.length > 0 ? decodeURIComponent(ref) : null };
  }

  if (path === "/") return { contentType: "home", ref: null };
  const slug = path.replace(/^\//, "");
  return { contentType: slug.length > 0 ? slug.split("/")[0] : "home", ref: slug.length > 0 ? slug : null };
}

export type BehaviorAction =
  | "view"
  | "read"
  | "listen"
  | "watch"
  | "search"
  | "favorite"
  | "share";

export type BehaviorRow = {
  action_type: BehaviorAction;
  content_type: string;
  content_id: string | null;
  duration_seconds: number | null;
  metadata: Record<string, unknown>;
};

/**
 * Build the row written to `user_behavior`. A uuid-looking ref becomes `content_id`; anything
 * else stays in metadata so the uuid column is never handed a slug.
 */
export function buildBehaviorRow(
  action: BehaviorAction,
  ref: ContentRef,
  options: { durationSeconds?: number; metadata?: Record<string, unknown>; path?: string } = {},
): BehaviorRow {
  const value = ref.ref;
  const isUuid = typeof value === "string" && UUID_PATTERN.test(value);
  const duration = options.durationSeconds;
  const metadata: Record<string, unknown> = { ...options.metadata };
  if (options.path) metadata.path = options.path;
  if (value && !isUuid) metadata.ref = value;

  return {
    action_type: action,
    content_type: ref.contentType,
    content_id: isUuid ? value : null,
    duration_seconds:
      typeof duration === "number" && Number.isFinite(duration)
        ? Math.max(0, Math.min(86_400, Math.floor(duration)))
        : null,
    metadata,
  };
}
