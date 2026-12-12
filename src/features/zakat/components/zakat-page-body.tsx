'use client';

import { LocaleLink as Link } from '@/components/layout/locale-link';
import { Container } from '@/components/ui/container';
import { useLanguage } from '@/components/layout/language-provider';
import { ZakatDashboard } from '@/features/zakat/components/zakat-dashboard';

// The page's own copy, in both languages. The zakat sentences that state a rule stay in
// Arabic inside the dashboard; see zakat-dashboard.tsx for which three, and why.
const copy = {
  ar: {
    home: 'الرئيسية',
    crumb: 'الزكاة',
    heading: 'الزكاة والتذكير السنوي',
    intro:
      'احسب مقدار زكاتك واضبط تذكيراً سنوياً متجدداً بموعد إخراجها. بياناتك محفوظة على جهازك.',
  },
  en: {
    home: 'Home',
    crumb: 'Zakat',
    heading: 'Zakat and the annual reminder',
    intro:
      'Work out your zakat and set a yearly reminder for when it falls due. Your data stays on your device.',
  },
} as const;

export function ZakatPageBody() {
  const { isEnglish } = useLanguage();
  const text = copy[isEnglish ? 'en' : 'ar'];
  const dir = isEnglish ? 'ltr' : 'rtl';

  return (
    <Container className="space-y-6 py-12">
      <nav className="text-sm text-brand-cream/60" dir={dir}>
        <Link href="/" className="hover:text-brand-gold">
          {text.home}
        </Link>
        {' / '}
        <span className="text-brand-gold">{text.crumb}</span>
      </nav>

      <header dir={dir}>
        <h1 className="text-3xl font-bold text-brand-gold sm:text-4xl">{text.heading}</h1>
        <p className="mt-2 max-w-2xl text-brand-cream/70">{text.intro}</p>
      </header>

      <ZakatDashboard />
    </Container>
  );
}
