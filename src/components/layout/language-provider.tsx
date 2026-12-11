'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, LOCALE_STORAGE_KEY, isLocale, localeMeta, type Locale } from '@/lib/i18n';
import { saveOfflinePreference } from '@/lib/offline-settings';
import { hasEnglishMirror, localizePath } from '@/lib/i18n/paths';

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
}

function localeFromPath(pathname: string | null): Locale {
  if (!pathname) return DEFAULT_LOCALE;
  return pathname === '/en' || pathname.startsWith('/en/') ? 'en' : 'ar';
}

export function LanguageProvider({ children }: LanguageProviderProps) {
  const router = useRouter();
  const pathname = usePathname();
  // The URL owns the language: /en/* renders English, every other path renders Arabic.
  // The server already rendered this page in the path's language, so deriving the client
  // locale from the same source is what keeps hydration identical (React #418 came from
  // a remembered preference flipping the nav to English on top of Arabic content).
  const pathLocale = localeFromPath(pathname);
  const [locale, setLocaleState] = useState<Locale>(pathLocale);

  useEffect(() => {
    setLocaleState(pathLocale);
  }, [pathLocale]);

  // A remembered English choice still takes the visitor to the English tree, but by
  // navigating rather than by rendering English inside an Arabic page.
  useEffect(() => {
    if (pathLocale !== DEFAULT_LOCALE) return;
    if (getStoredLocale() !== 'en') return;
    const search = typeof window === 'undefined' ? '' : window.location.search;
    const hash = typeof window === 'undefined' ? '' : window.location.hash;
    // Only paths with an English mirror are switched; /auth, /admin and /api have none.
    if (!hasEnglishMirror(pathname)) return;
    router.replace(`${localizePath(pathname ?? '/', 'en')}${search}${hash}`);
  }, [pathLocale, pathname, router]);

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
