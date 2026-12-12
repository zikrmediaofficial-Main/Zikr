import type { Locale } from "@/lib/i18n";
import { isEnglishPath, localizePath } from "@/lib/i18n/paths";

/**
 * The one answer to "where does a signed-out reader sign in?".
 *
 * There were four: the nav actions, the mobile drawer, the favorites view and the profile
 * page each built their own login URL, and they disagreed. /en/profile sent the reader to
 * /auth/login?next=/profile and came back to the Arabic page, while /en/favorites sent the
 * reader to /auth/login?next=/en/favorites and came back in English. Two paths, two
 * behaviours, same product.
 *
 * The English tree now has its own sign-in route, /en/auth/login, so an English reader
 * stays on an English URL with English chrome instead of being handed an Arabic page with a
 * query parameter that asks it to pretend. The language switcher used to produce
 * /en/auth/login by localising the Arabic route, and that URL was a 404 until this route
 * existed.
 */
export function loginHrefFor(pathname?: string | null, locale?: Locale): string {
  const path = pathname?.trim() || "/";
  const resolved: Locale = locale ?? (isEnglishPath(path) ? "en" : "ar");
  const returnTo = localizePath(path, resolved);
  const base = resolved === "en" ? "/en/auth/login" : "/auth/login";
  return `${base}?next=${encodeURIComponent(returnTo)}`;
}
