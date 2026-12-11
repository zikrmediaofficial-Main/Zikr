import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n";

/**
 * URL-based locale routing.
 *
 * Arabic keeps the existing paths exactly as they are (`/quran`, `/hadith`, ...).
 * English lives on real paths under `/en` (`/en/quran`, `/en/hadith`, ...) so each
 * locale has its own cacheable, linkable, canonical URL.
 *
 * The cookie stays as a fallback for routes that cannot express a locale in the
 * URL, and for one-time language preference memory.
 */

export const ENGLISH_PREFIX = "/en";

/** True when the pathname addresses the English tree (`/en` or `/en/...`). */
export function isEnglishPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const path = normalizePathname(pathname);
  return path === ENGLISH_PREFIX || path.startsWith(`${ENGLISH_PREFIX}/`);
}

/**
 * Locale encoded in the path, or null when the path carries none (Arabic tree,
 * API routes, static assets).
 */
export function getPathLocale(pathname: string | null | undefined): Locale | null {
  if (!pathname) return null;
  return isEnglishPath(pathname) ? "en" : null;
}

/**
 * Strip the English prefix, returning the Arabic-tree equivalent of the path.
 * `/en` becomes `/`, `/en/quran` becomes `/quran`, `/quran` stays `/quran`.
 */
export function stripLocalePrefix(pathname: string | null | undefined): string {
  const path = normalizePathname(pathname ?? "/");
  if (path === ENGLISH_PREFIX) return "/";
  if (path.startsWith(`${ENGLISH_PREFIX}/`)) {
    const rest = path.slice(ENGLISH_PREFIX.length);
    return rest.startsWith("/") ? rest : `/${rest}`;
  }
  return path;
}

/**
 * Paths that exist only in the Arabic tree.
 *
 * The English tree is generated from the Arabic one, and auth, admin and api are excluded
 * from it, so prefixing them with /en produces a 404. /en/auth/login was exactly that: a
 * reader with English chosen was sent there by the language switch and landed on nothing.
 */
const ARABIC_ONLY_PREFIXES = ["/auth", "/admin", "/api"];

export function hasEnglishMirror(pathname: string | null | undefined): boolean {
  const path = stripLocalePrefix(pathname ?? "/");
  return !ARABIC_ONLY_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

/** Build the path for a locale from any equivalent path in either tree. */
export function localizePath(pathname: string | null | undefined, locale: Locale): string {
  const base = stripLocalePrefix(pathname);
  if (locale === "en") return base === "/" ? ENGLISH_PREFIX : `${ENGLISH_PREFIX}${base}`;
  return base;
}

/**
 * The same page in the other locale, used by the language toggle and by
 * hreflang alternates. Never returns an empty string.
 */
export function alternateLocalePath(pathname: string | null | undefined): string {
  return localizePath(pathname, isEnglishPath(pathname) ? "ar" : "en");
}

/** Resolve the locale for a path, defaulting to Arabic when the path has none. */
export function resolvePathLocale(pathname: string | null | undefined): Locale {
  return getPathLocale(pathname) ?? DEFAULT_LOCALE;
}

function normalizePathname(pathname: string): string {
  const withoutQuery = pathname.split("?")[0]?.split("#")[0] ?? "/";
  if (!withoutQuery.startsWith("/")) return `/${withoutQuery}`;
  if (withoutQuery.length > 1 && withoutQuery.endsWith("/")) {
    return withoutQuery.replace(/\/+$/, "");
  }
  return withoutQuery;
}
