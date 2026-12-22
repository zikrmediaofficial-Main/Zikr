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

/**
 * Paths inside an Arabic-only prefix that do have a generated English route.
 *
 * /en/auth/login exists and answers with English chrome. Leaving it inside the blanket
 * /auth rule made every English page's Sign in link lose its prefix on the way to the DOM:
 * LocaleLink asks hasEnglishMirror before it keeps the /en, got false, and stripped it, so
 * an English reader was handed /auth/login, which is the Arabic page. The rule is now the
 * truth about the tree rather than a guess from the prefix. /auth/register was the second
 * such path: it answered 404 in English while the Arabic page answered 200, so it now has a
 * mirror of its own and is named here.
 */
const ENGLISH_MIRROR_EXCEPTIONS = ["/auth/login", "/auth/register"];

export function hasEnglishMirror(pathname: string | null | undefined): boolean {
  // Compare without the query or hash: the exception list names paths, and a link like
  // /auth/login?next=%2Fen is the same path as /auth/login.
  const path = stripLocalePrefix(pathname ?? "/").split(/[?#]/)[0] || "/";
  if (
    ENGLISH_MIRROR_EXCEPTIONS.some(
      (exception) => path === exception || path.startsWith(`${exception}/`),
    )
  ) {
    return true;
  }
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
 * localizePath for a link a reader will follow, where the query and the hash are part of where
 * the link goes.
 *
 * localizePath is for canonical output and drops both on purpose. Using it for navigation lost
 * them: /auth/login?next=/en came back as /auth/login, so nobody was returned to the page they
 * signed in from, /hadith/<slug>?page=2 came back as /hadith/<slug> so next and previous both
 * landed on page one, and /quran/2?ayah=2:153 opened the surah at its start. Every one of those
 * was a link, not a canonical tag.
 */
export function localizeHref(pathname: string | null | undefined, locale: Locale): string {
  const raw = pathname ?? "/";
  const cut = raw.search(/[?#]/);
  const suffix = cut === -1 ? "" : raw.slice(cut);
  return `${localizePath(raw, locale)}${suffix}`;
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
