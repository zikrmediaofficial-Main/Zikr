'use client';

import { useLayoutEffect } from 'react';

/**
 * Pin the document's language and direction for a page that lives in one URL tree but
 * renders in the other language.
 *
 * /auth/login is the case: there is no /en/auth/login to generate, so the Arabic root
 * layout declares lang="ar" dir="rtl" for the document, and the English form inside it
 * was declared Arabic to the browser - wrong for screen readers and wrong for text
 * direction. The LanguageProvider corrects this on mount for pages it wraps, but the
 * document attributes are already painted by then; this runs before paint.
 */
export function DocumentLocale({ locale }: { locale: 'ar' | 'en' }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.lang = locale;
    root.dir = locale === 'ar' ? 'rtl' : 'ltr';
    root.dataset.locale = locale;
    document.body.dir = locale === 'ar' ? 'rtl' : 'ltr';
    document.body.dataset.locale = locale;
  }, [locale]);

  return null;
}
