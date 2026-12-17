'use client';

import { LocaleLink as Link } from '@/components/layout/locale-link';
import { useAuthState } from '@/components/layout/auth-state-provider';
import { useQuranWird } from '@/features/quran/hooks/use-quran-wird';
import { readBookmark, readPosition, type ReadingPosition } from '@/features/quran/services/reading-position';
import { loginHrefFor } from '@/lib/auth/login-path';
import { useEffect, useState } from 'react';
import { CARD_PAPER } from './card-grammar';

type Locale = 'ar' | 'en';

/**
 * The personal layer, on the client.
 *
 * This page is the most visited one on the site and it is prerendered, so
 * nothing here is decided on the server: the greeting comes from the clock, the
 * reading card from the position the mushaf already keeps on this device, and
 * the wird card from the same hook the wird page uses. A visitor with nothing
 * stored sees the way in rather than an empty box, and no card ever invents a
 * number it does not have.
 */
function greetingFor(hour: number, isEnglish: boolean): string {
  if (hour >= 5 && hour < 12) return isEnglish ? 'Good morning' : 'صباح الخير';
  if (hour >= 12 && hour < 19) return isEnglish ? 'Good evening' : 'مساء الخير';
  return isEnglish ? 'A quiet night' : 'ليلة هادئة';
}

export function HomePersonal({ locale }: { locale: Locale }) {
  const isEnglish = locale === 'en';
  const { user } = useAuthState();
  const wird = useQuranWird();
  const [greeting, setGreeting] = useState<string | null>(null);
  const [position, setPosition] = useState<ReadingPosition | null>(null);
  const [bookmark, setBookmark] = useState<ReadingPosition | null>(null);

  useEffect(() => {
    const now = new Date();
    setGreeting(greetingFor(now.getHours(), isEnglish));
    setPosition(readPosition());
    setBookmark(readBookmark());
  }, [isEnglish]);

  const place = position ?? bookmark;
  const readingTitle = place
    ? (isEnglish ? 'Continue reading' : 'تابع القراءة')
    : (isEnglish ? 'Start reading' : 'ابدأ القراءة');
  const readingValue = place
    ? (isEnglish ? `Page ${place.page}` : `صفحة ${place.page}`)
    : (isEnglish ? 'Al-Fatihah' : 'الفاتحة');
  const readingMeta = place
    ? (place.surah
        ? (isEnglish ? `Surah ${place.surah}` : `سورة ${place.surah}`)
        : place.juz
          ? (isEnglish ? `Juz ${place.juz}` : `الجزء ${place.juz}`)
          : (isEnglish ? 'Where you stopped' : 'من حيث توقفت'))
    : (isEnglish ? 'The book has not been opened yet' : 'لم تُفتح المصحف بعد');

  // Today's count against today's target, not the khatma percentage: the two
  // measure different things, and pairing them reads as one broken number.
  //
  // The count lives on the device, so the prerendered card has no number to print.
  // It used to print "Loading…" there, which a reader without JavaScript read
  // forever; it now starts on the same empty state a reader with no portion set
  // sees, and the count replaces it once the hook has read the store.
  const wirdValue = wird.loaded && wird.state.dailyTarget > 0
    ? (isEnglish
        ? `${wird.state.todayCount} of ${wird.state.dailyTarget}`
        : `${wird.state.todayCount} من ${wird.state.dailyTarget}`)
    : (isEnglish ? 'Set your portion' : 'حدّد وردك');
  const wirdMeta = wird.loaded
    ? (wird.state.dailyTarget > 0
        ? (wird.todayRemaining > 0
            ? (isEnglish ? `${wird.todayRemaining} ayahs left today` : `بقي ${wird.todayRemaining} آية اليوم`)
            : (isEnglish ? 'Today is complete' : 'أتممت ورد اليوم'))
        : (isEnglish ? 'A short daily portion' : 'جزء يومي قصير'))
    : (isEnglish ? 'A short daily portion' : 'جزء يومي قصير');

  const savedTitle = isEnglish ? 'Saved' : 'المحفوظات';
  const savedValue = user === null
    ? (isEnglish ? 'Sign in to keep' : 'سجّل لتحفظ')
    : (isEnglish ? 'Open your list' : 'افتح قائمتك');
  const savedMeta = user
    ? (isEnglish ? 'Verses, hadith and duas you kept' : 'آيات وأحاديث وأدعية حفظتها')
    : (isEnglish ? 'One list across the site' : 'قائمة واحدة في الموقع');
  const savedHref = user === null ? loginHrefFor('/', isEnglish ? 'en' : 'ar') : '/favorites';

  const cards = [
    {
      key: 'reading',
      title: readingTitle,
      value: readingValue,
      meta: readingMeta,
      href: place ? `/mushaf/${place.page}` : '/mushaf/1',
    },
    { key: 'wird', title: isEnglish ? 'Your daily wird' : 'وردك اليومي', value: wirdValue, meta: wirdMeta, href: '/wird' },
    { key: 'saved', title: savedTitle, value: savedValue, meta: savedMeta, href: savedHref },
  ];

  return (
    <section
      aria-labelledby="personal-heading"
      className="border-b border-brand-gold/15 px-3 py-8 sm:px-4 sm:py-10"
    >
      <div className="mx-auto w-full max-w-6xl">
        <div className="flex flex-col gap-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#74551a]">
            {isEnglish ? 'For you today' : 'لك اليوم'}
          </p>
          <h2 id="personal-heading" className="text-2xl font-bold text-[#12211c] sm:text-3xl">
            {greeting ?? (isEnglish ? 'Welcome' : 'أهلًا بك')}
          </h2>
        </div>
        <div className="mt-5 grid gap-2 sm:grid-cols-3 sm:gap-3">
          {cards.map((card) => (
            <Link key={card.key} href={card.href} className={CARD_PAPER}>
              <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#74551a]">{card.title}</span>
              <span className="mt-2 block text-lg font-bold text-[#12211c]">{card.value}</span>
              <span className="mt-1 block text-xs text-[#3d4a45]">{card.meta}</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
