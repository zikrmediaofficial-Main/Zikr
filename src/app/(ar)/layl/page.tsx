import type { Metadata } from 'next';
import Image from 'next/image';
import { Clock3, MoonStar, ShieldCheck } from 'lucide-react';
import { Container } from '@/components/ui/container';
import {
  LAYL_EPISODES,
  LAYL_MAX_DURATION_SECONDS,
  LAYL_PROGRAM_TITLE,
} from '@/features/videos/data/layl-program';
import { getRequestLocale } from '@/lib/i18n/server';
import { LocaleLink as Link } from '@/components/layout/locale-link';
import { pageMetadata } from '@/lib/site';

// resource-gate: cost requests=0 bytes=96161
// resource-gate: cache static the episode list is bundled, so the page is pre-populated at build
// The page is a fixed list from src/features/videos/data/layl-program.ts and a set of bundled
// images: a view spends no database request and nothing here changes between deploys. A
// time-based revalidate would make the route ISR and turn every view into a Worker invocation,
// which is the CPU this site cannot afford; the deploy carries a new episode instead.
export const revalidate = false;

export const metadata: Metadata = pageMetadata({
  title: 'دقيقتين مع ليل',
  description:
    'برنامج «دقيقتين مع ليل»: حلقات قصيرة عن القرآن والذكر والصلاة والأخلاق، كل حلقة بمصدرها ومرجعها.',
  path: '/layl',
});

const POSES = [
  { key: 'reading', file: 'layl-reading-bust-1024.png', ar: 'القراءة', en: 'Reading' },
  { key: 'remembering', file: 'layl-remembering-bust-1024.png', ar: 'الأذكار', en: 'Remembrance' },
  { key: 'worship', file: 'layl-worship-bust-1024.png', ar: 'الصلاة', en: 'Prayer' },
  { key: 'listening', file: 'layl-listening-bust-1024.png', ar: 'الاستماع', en: 'Listening' },
  { key: 'kids', file: 'layl-kids-bust-1024.png', ar: 'الأطفال', en: 'Kids' },
] as const;

export default async function LaylPage() {
  const isEnglish = (await getRequestLocale()) === 'en';
  const t = (ar: string, en: string) => (isEnglish ? en : ar);
  const minutes = Math.round(LAYL_MAX_DURATION_SECONDS / 60);

  return (
    <Container className="py-10 sm:py-14" dir={isEnglish ? 'ltr' : 'rtl'}>
      <header className="mx-auto max-w-4xl text-center">
        <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-brand-gold/20 bg-brand-gold/5 text-brand-gold">
          <MoonStar className="h-7 w-7" />
        </span>
        <p className="mt-5 text-xs font-semibold tracking-[0.18em] text-brand-gold/65">
          {t('برنامج قصير', 'A SHORT PROGRAMME')}
        </p>
        <h1 className="mt-2 text-4xl font-bold text-brand-gold">{LAYL_PROGRAM_TITLE}</h1>
        <p className="mt-4 text-base leading-8 text-brand-cream/70">
          {t(
            'ليل يتكلم معك في دقيقتين عن شيء واحد يخصّ يومك: آية، أو ذكر، أو صلاة، أو خُلق. كل حلقة تفتح بسؤال، ثم حكاية قصيرة، ثم النص الذي بُنيت عليه، ثم خطوة واحدة تعملها النهارده.',
            'Layl talks to you for two minutes about one thing that touches your day: a verse, a remembrance, a prayer, or a manner. Each episode opens with a question, tells a short story, quotes the text it is built on, and ends with one step you can take today.',
          )}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-xs font-semibold text-brand-cream/60">
          <span className="inline-flex items-center gap-2 rounded-full border border-brand-gold/20 bg-brand-gold/5 px-3 py-1.5">
            <Clock3 className="h-3.5 w-3.5 text-brand-gold" />
            {t(`${minutes} دقائق للحلقة`, `${minutes} minutes per episode`)}
          </span>
          <span className="inline-flex items-center gap-2 rounded-full border border-brand-gold/20 bg-brand-gold/5 px-3 py-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-brand-gold" />
            {t('مرجع مكتوب مع كل حلقة', 'A written reference with every episode')}
          </span>
        </div>
      </header>

      <section className="mx-auto mt-10 flex max-w-3xl flex-col items-center gap-4 sm:flex-row sm:items-end sm:justify-center">
        <Image
          src="/video/shows/layl/layl-resting-bust-1024.png"
          alt={t('ليل، مقدّم البرنامج', 'Layl, the presenter')}
          width={1024}
          height={1024}
          priority
          className="h-auto w-48 sm:w-56"
        />
        <p className="max-w-sm text-center text-sm leading-7 text-brand-cream/70 sm:text-start">
          {t(
            'ليل رفيقك في البرنامج: بيقف معاك على قد ما تحتاج، ويقفل كل حلقة بسؤال واحد ترجع بيه لنفسك.',
            'Layl is your companion here: he stays with you as long as you need, and closes every episode with one question to take back to yourself.',
          )}
        </p>
      </section>

      <section className="mx-auto mt-12 max-w-5xl">
        <h2 className="text-2xl font-bold text-brand-gold">{t('الحلقات', 'Episodes')}</h2>
        <p className="mt-2 text-sm leading-7 text-brand-cream/60">
          {t(
            'الحلقات المنشورة حتى الآن، بترتيبها وبمرجع كل واحدة منها.',
            'The episodes published so far, in order, each with its reference.',
          )}
        </p>
        {/* The episodes are written and recorded in Arabic, and they stay that way: translating an
            episode title is not translating the episode. So an English reader is told what they are
            about to get, and given the way to the Arabic page if that is what they came for. No
            redirect and no deletion - the page exists in both trees and says which is which. */}
        {isEnglish ? (
          <p className="mt-2 text-sm leading-7 text-brand-cream/50">
            The episodes themselves are in Arabic, titles and audio both.{" "}
            <Link href="/layl" className="text-brand-gold hover:underline">
              Read this page in Arabic
            </Link>
            .
          </p>
        ) : null}
        <ol className="mt-6 grid gap-4 sm:grid-cols-2">
          {LAYL_EPISODES.map((episode) => (
            <li
              key={episode.number}
              className="rounded-2xl border border-brand-gold/15 bg-brand-gold/5 p-5"
            >
              <div className="flex items-start gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand-gold/25 bg-brand-gold/10 text-sm font-bold text-brand-gold">
                  {episode.number}
                </span>
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-brand-cream">{episode.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-brand-cream/70">{episode.description}</p>
                </div>
              </div>
              <p className="mt-4 text-xs leading-6 text-brand-cream/55">
                <span className="font-semibold text-brand-gold/80">{t('المرجع', 'Reference')}: </span>
                <a
                  href={episode.referenceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-brand-gold/40 underline-offset-4 hover:text-brand-gold"
                >
                  {episode.referenceLabel}
                </a>
              </p>
              <p className="mt-2 text-xs leading-6 text-brand-cream/45">{episode.editorialNote}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto mt-14 max-w-5xl">
        <h2 className="text-2xl font-bold text-brand-gold">{t('شخصية ليل', 'The Layl character')}</h2>
        <p className="mt-2 text-sm leading-7 text-brand-cream/60">
          {t(
            'ليل واحد في كل قسم، بنفس الوجه ونفس المقاس، عشان يتحرك بين الصفحات من غير ما يتغير.',
            'One Layl across every section, the same face and the same size, so he moves between pages without changing.',
          )}
        </p>
        <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {POSES.map((pose) => (
            <li key={pose.key} className="rounded-2xl border border-brand-gold/15 bg-brand-gold/5 p-2">
              <Image
                src={`/video/shows/layl/${pose.file}`}
                alt={t(`ليل في قسم ${pose.ar}`, `Layl in the ${pose.en} section`)}
                width={1024}
                height={1024}
                className="h-auto w-full"
              />
              <p className="mt-1 text-center text-xs font-semibold text-brand-cream/70">
                {t(pose.ar, pose.en)}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </Container>
  );
}
