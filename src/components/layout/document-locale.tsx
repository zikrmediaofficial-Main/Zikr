'use client';

import { useEffect } from 'react';

/**
 * Pin the document's language and direction for a page that lives in one URL tree but
 * renders in the other language.
 *
 * /auth/login is the case: there is no /en/auth/login to generate, so the Arabic root
 * layout declares lang="ar" dir="rtl" for the document, and the English form inside it
 * was declared Arabic to the browser - wrong for screen readers and wrong for text
 * direction. The LanguageProvider corrects this on mount for pages it wraps, but the
 * document attributes are already painted by then; this runs before paint.
 *
 * It also re-applies on the next task. Effects run child-first, so the root provider's
 * own effect (which derives the language from the path, and the path here is Arabic)
 * used to run after this one and put lang="ar" back: the live page was English with an
 * Arabic document. Re-applying after the whole tree has settled is what makes this
 * component the last word, and it is idempotent if nothing overwrote it.
 */
export function DocumentLocale({ locale }: { locale: 'ar' | 'en' }) {
  useEffect(() => {
    const apply = () => {
      const root = document.documentElement;
      root.lang = locale;
      root.dir = locale === 'ar' ? 'rtl' : 'ltr';
      root.dataset.locale = locale;
      document.body.dir = locale === 'ar' ? 'rtl' : 'ltr';
      document.body.dataset.locale = locale;
    };
    apply();
    const id = setTimeout(apply, 0);
    return () => clearTimeout(id);
  }, [locale]);

  return null;
}
