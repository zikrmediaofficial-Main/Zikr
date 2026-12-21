import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/site';
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from '@/components/ui/container';
import { WirdDashboard } from '@/features/quran/components/wird-dashboard';
import { getRequestLocale } from '@/lib/i18n/server';
import type { Locale } from '@/lib/i18n';

// The page's own copy, in both languages: the dashboard underneath it is the tool, this is
// the breadcrumb, heading and description around it.
const copy = {
  ar: {
    metaTitle: 'الورد اليومي وختم القرآن',
    metaDescription:
      'حدّد وردك اليومي من الآيات وتابع تقدّمك في ختم القرآن الكريم مع عدّاد المداومة — يعمل بالكامل بدون إنترنت.',
    home: 'الرئيسية',
    crumb: 'الورد اليومي',
    heading: 'الورد اليومي وختم القرآن',
    intro:
      'اجعل لك ورداً ثابتاً من كتاب الله كل يوم، وتابع تقدّمك نحو ختم المصحف. بياناتك محفوظة على جهازك وتعمل بدون إنترنت.',
  },
  en: {
    metaTitle: 'Daily Portion and Quran Completion',
    metaDescription:
      'Set your daily portion of verses and follow your progress through the Quran, with a consistency counter. Works fully offline.',
    home: 'Home',
    crumb: 'Daily portion',
    heading: 'Daily portion and Quran completion',
    intro:
      'Keep a fixed portion of the Book of Allah every day, and follow your progress towards completing the Quran. Your data stays on your device and works without a connection.',
  },
} as const satisfies Record<Locale, unknown>;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return pageMetadata({
    title: copy[locale].metaTitle,
    description: copy[locale].metaDescription,
    path: '/wird',
    noindex: true,
  });
}

export default async function WirdPage() {
  const locale = await getRequestLocale();
  const text = copy[locale];
  const dir = locale === 'en' ? 'ltr' : 'rtl';

  return (
    <Container className="space-y-6 py-12">
      <nav className="text-sm text-brand-cream/60" dir={dir}>
        <Link href="/" className="hover:text-brand-gold">{text.home}</Link>
        {' / '}
        <span className="text-brand-gold">{text.crumb}</span>
      </nav>

      <header dir={dir}>
        <h1 className="text-3xl font-bold text-brand-gold sm:text-4xl">{text.heading}</h1>
        <p className="mt-2 max-w-2xl text-brand-cream/70">
          {text.intro}
        </p>
      </header>

      <WirdDashboard locale={locale} />
    </Container>
  );
}
