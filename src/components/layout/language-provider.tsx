'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, LOCALE_STORAGE_KEY, isLocale, localeMeta, type Locale } from '@/lib/i18n';
import { saveOfflinePreference } from '@/lib/offline-settings';
import { localizePath } from '@/lib/i18n/paths';
import { hasLiveSessionCookie } from '@/lib/supabase/has-auth-cookie';

type LanguageContextValue = {
  locale: Locale;
  dir: 'rtl' | 'ltr';
  isEnglish: boolean;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
};

type LanguageProviderProps = {
  children: React.ReactNode;
  initialLocale?: Locale;
  /**
   * Render this subtree in one language regardless of the URL.
   *
   * Only the auth pages need it: /auth/login has no English mirror (the /en tree is
   * generated from public routes and auth is Arabic-only), so an English visitor who
   * signs in used to land on an Arabic form. The login page reads the locale from the
   * `next` path it was given and pins it here, which keeps the URL rule intact for
   * every other page.
   */
  overrideLocale?: Locale;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

function getStoredLocale(): Locale | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    return isLocale(stored) ? stored : null;
  } catch {
    return null;
  }
}

function persistLocale(locale: Locale) {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${LOCALE_COOKIE_MAX_AGE}; SameSite=Lax`;
  } catch {
    // IndexedDB remains the durable fallback when Web Storage is restricted.
  }
  void saveOfflinePreference(LOCALE_STORAGE_KEY, locale);
  // The language is a setting like any other: keep the account in step so the
  // next phone opens in the language this reader chose.
  //
  // Only when there is an account. This used to fire for every visitor and take a 401 for an
  // answer: on 2026-12-19 the route logged 382 refusals in 24 hours, a fifth of everything it
  // served, and every one of them was a request that could not have done anything. The cookie
  // is the same signal the header uses to decide whether to read the session at all, so the
  // device keeps its choice and the account is updated only when there is a live one - a cookie
  // whose token died weeks ago would otherwise make this request and take the same 401.
  if (!hasLiveSessionCookie()) return;
  void fetch("/api/user/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ section: "account", value: { locale } }),
  }).catch(() => undefined);
}

function localeFromPath(pathname: string | null): Locale {
  if (!pathname) return DEFAULT_LOCALE;
  return pathname === '/en' || pathname.startsWith('/en/') ? 'en' : 'ar';
}

export function LanguageProvider({ children, overrideLocale }: LanguageProviderProps) {
  const router = useRouter();
  const pathname = usePathname();
  // The URL owns the language: /en/* renders English, every other path renders Arabic.
  // The server already rendered this page in the path's language, so deriving the client
  // locale from the same source is what keeps hydration identical (React #418 came from
  // a remembered preference flipping the nav to English on top of Arabic content).
  const pathLocale = localeFromPath(pathname);
  const resolvedLocale: Locale = overrideLocale ?? pathLocale;
  const [locale, setLocaleState] = useState<Locale>(resolvedLocale);

  useEffect(() => {
    setLocaleState(resolvedLocale);
  }, [resolvedLocale]);

  // A remembered English choice decides which tree the visitor lands in, not which tree
  // they are allowed to reach. This used to redirect any Arabic path to its English
  // mirror whenever the cookie said English, so /companions was unreachable by its own
  // URL for anyone who had once picked English, and a shared Arabic link opened English.
  // The entry point keeps the preference; a deep URL is a deliberate choice and wins.
  useEffect(() => {
    if (overrideLocale) return;
    if (pathLocale !== DEFAULT_LOCALE) return;
    if (getStoredLocale() !== 'en') return;
    if ((pathname ?? '/') !== '/') return;
    const search = typeof window === 'undefined' ? '' : window.location.search;
    const hash = typeof window === 'undefined' ? '' : window.location.hash;
    router.replace(`${localizePath('/', 'en')}${search}${hash}`);
  }, [overrideLocale, pathLocale, pathname, router]);

  useEffect(() => {
    const meta = localeMeta[locale];
    document.documentElement.lang = meta.lang;
    document.documentElement.dir = meta.dir;
    document.documentElement.dataset.locale = locale;
    document.body.dir = meta.dir;
    document.body.dataset.locale = locale;
    persistLocale(locale);
  }, [locale]);

  const value = useMemo<LanguageContextValue>(() => {
    const dir = localeMeta[locale].dir;
    const setLocale = (nextLocale: Locale) => {
      if (nextLocale === locale) return;
      setLocaleState(nextLocale);
      persistLocale(nextLocale);
      // Locale lives in the URL, so switching navigates to the same page in the
      // other tree. The cookie stays as the remembered preference.
      const search = typeof window === 'undefined' ? '' : window.location.search;
      const hash = typeof window === 'undefined' ? '' : window.location.hash;
      router.push(`${localizePath(pathname ?? '/', nextLocale)}${search}${hash}`);
    };

    return {
      locale,
      dir,
      isEnglish: locale === 'en',
      setLocale,
      toggleLocale: () => setLocale(locale === 'ar' ? 'en' : 'ar'),
    };
  }, [locale, pathname, router]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLanguage must be used within LanguageProvider');
  return context;
}
