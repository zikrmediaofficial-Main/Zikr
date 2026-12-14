import type { Metadata } from 'next';
import Image from 'next/image';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import { getCompetitions } from '@/features/site-content/services/site-content';
import { pageMetadata } from '@/lib/site';
import { getRequestLocale } from '@/lib/i18n/server';
import type { Locale } from '@/lib/i18n';

// Page copy in both languages: the /en mirror inherits whatever language this declares.
const copy = {
  ar: {
    metaTitle: 'المسابقات الإسلامية',
    metaDescription: 'شارك في المسابقات الإسلامية القرآنية والدينية على منصة ذِكرٌ.',
    heading: 'المسابقات',
    intro: 'كل مسابقة يضيفها الأدمن من لوحة التحكم تظهر هنا بعد نشرها مباشرة.',
    prize: 'الجائزة:',
    rules: 'الشروط:',
    starts: 'تبدأ:',
    ends: 'تنتهي:',
    empty: 'لا توجد مسابقات منشورة حاليًا. يمكن للأدمن إضافتها من لوحة التحكم.',
    adminButton: 'لوحة الأدمن',
  },
  en: {
    metaTitle: 'Islamic Competitions',
    metaDescription: 'Quran and Islamic competitions on ZIKR.',
    heading: 'Competitions',
    intro: 'Every competition an admin adds from the dashboard appears here as soon as it is published.',
    prize: 'Prize:',
    rules: 'Rules:',
    starts: 'Starts:',
    ends: 'Ends:',
    empty: 'No competitions are published right now. An admin can add one from the dashboard.',
    adminButton: 'Admin dashboard',
  },
} as const satisfies Record<Locale, unknown>;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const competitions = await getCompetitions();
  return pageMetadata({
    title: copy[locale].metaTitle,
    description: copy[locale].metaDescription,
    path: '/competitions',
    noindex: competitions.length === 0,
  });
}

export default async function CompetitionsPage() {
  const locale = await getRequestLocale();
  const text = copy[locale];
  const dateLocale = locale === 'en' ? 'en-GB' : 'ar-EG';
  const competitions = await getCompetitions();

  return <Container className={`space-y-8 py-10 ${locale === 'en' ? 'text-left' : 'text-right'}`}>
    <section className='space-y-3'>
      <h1 className='text-3xl font-bold text-brand-gold'>{text.heading}</h1>
      <p className='max-w-3xl leading-8 arabic-muted'>{text.intro}</p>
    </section>

    <section className='grid gap-4 md:grid-cols-2 lg:grid-cols-3'>
      {competitions.map((competition) => <Card key={competition.id} className='space-y-3'>
        {competition.metadata?.imageUrl ? <Image src={competition.metadata.imageUrl} alt={competition.title} width={640} height={360} sizes='(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 33vw' className='aspect-video w-full rounded-xl object-cover' /> : null}
        <h2 className='text-xl text-brand-gold'>{competition.title}</h2>
        <p className='leading-7 arabic-muted'>{competition.description}</p>
        {competition.prize ? <p className='text-sm text-emerald-200'>{text.prize} {competition.prize}</p> : null}
        {competition.metadata?.rules ? <p className='text-sm leading-6 arabic-muted'>{text.rules} {competition.metadata.rules}</p> : null}
        <div className='text-xs arabic-muted'>
          {competition.starts_at ? <p>{text.starts} {new Date(competition.starts_at).toLocaleString(dateLocale)}</p> : null}
          {competition.ends_at ? <p>{text.ends} {new Date(competition.ends_at).toLocaleString(dateLocale)}</p> : null}
        </div>
      </Card>)}
      {!competitions.length ? <Card className='md:col-span-2 lg:col-span-3'>{text.empty}</Card> : null}
    </section>

    <Button href='/admin' variant='ghost'>{text.adminButton}</Button>
  </Container>;
}
