'use client';

import { Languages } from 'lucide-react';
import { useLanguage } from './language-provider';

export function LanguageToggle() {
  const { locale, toggleLocale, isEnglish } = useLanguage();
  const nextLabel = isEnglish ? 'العربية' : 'English';

  return (
    <button
      type="button"
      onClick={toggleLocale}
      aria-label={isEnglish ? 'Switch to Arabic' : 'التبديل إلى الإنجليزية'}
      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-brand-gold/30 bg-black/25 px-3 py-2 text-xs font-semibold text-brand-cream transition-all hover:border-brand-gold/60 hover:bg-brand-gold/10 hover:text-brand-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold"
    >
      <Languages className="h-4 w-4" aria-hidden="true" />
      <span>{nextLabel}</span>
      {/* Solid gold with dark text: a translucent gold chip over the dark navbar put this
          10px label at 4.13:1, under the 4.5:1 floor for small text. Solid keeps the pair
          at 7.6:1 and does not depend on what sits behind the chip. */}
      <span className="rounded-full bg-brand-gold px-1.5 py-0.5 text-[10px] uppercase text-black/80">{locale}</span>
    </button>
  );
}
