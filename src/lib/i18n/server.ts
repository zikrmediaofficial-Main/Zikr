import "server-only";

import { readRequestLocaleSlot, setRequestLocale } from "@/lib/i18n/locale-slot";
import { cookies, headers } from "next/headers";
import { isEnglishPath } from "@/lib/i18n/paths";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  getLocaleDirection,
  isLocale,
  localeMeta,
  type Locale,
} from "@/lib/i18n";

export { setRequestLocale };

/**
 * Resolve the request locale for a page.
 *
 * The URL tree decides: English mirrors under /en call setRequestLocale("en") and
 * every other page is Arabic. Nothing is read from headers or cookies, so each
 * locale has one stable, cacheable rendering. Code that really needs the
 * visitor's cookie (non-page routes, actions) uses getVisitorLocale().
 */
export async function getRequestLocale(): Promise<Locale> {
  return readRequestLocaleSlot() ?? DEFAULT_LOCALE;
}

/** Cookie and path based lookup for non-page code. Opts the caller into dynamic rendering. */
export async function getVisitorLocale(): Promise<Locale> {
  const slot = readRequestLocaleSlot();
  if (slot) return slot;
  const headerStore = await headers();
  const pathname = headerStore.get("x-zikr-pathname");
  if (isEnglishPath(pathname)) return "en";

  const cookieStore = await cookies();
  const value = cookieStore.get(LOCALE_COOKIE)?.value ?? null;
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

export async function getRequestLocaleContext() {
  const locale = await getRequestLocale();
  return {
    locale,
    dir: getLocaleDirection(locale),
    lang: localeMeta[locale].lang,
    htmlLocale: localeMeta[locale].htmlLocale,
  };
}
