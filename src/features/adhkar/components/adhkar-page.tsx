'use client';

import { useEffect, useState } from 'react';
import { Container } from '@/components/ui/container';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/components/layout/language-provider';
import { Sun, Moon, BedDouble, Sunrise, BookOpen, type LucideIcon } from 'lucide-react';
import {
  ADHKAR_CATEGORY_KEYS,
  adhkarData,
  type AdhkarCategoryKey,
} from '@/features/adhkar/data/adhkar-data';

const ICONS: Record<AdhkarCategoryKey, LucideIcon> = {
  morning: Sun,
  evening: Moon,
  sleep: BedDouble,
  wakeup: Sunrise,
  afterPrayer: BookOpen,
};

const COUNTERS_KEY = 'zikr_adhkar_counters';
const SELECTED_CATEGORY_KEY = 'zikr_adhkar_selected_category';

const COPY = {
  ar: {
    title: 'الأذكار والأدعية',
    intro: 'حصّن نفسك بذكر الله، واجعل لسانك رطباً بالدعاء والاستغفار',
    reset: 'إعادة تعيين العدادات',
    source: 'المصدر:',
    done: 'تم بحمد الله',
    countLabel: (index: number, current: number, total: number) =>
      `عدّ الذكر ${index + 1}: ${current} من ${total}`,
    virtueTitle: 'فضل الذكر',
    virtueText:
      'قال رسول الله ﷺ: "أَلَا أُنَبِّئُكُمْ بِخَيْرِ أَعْمَالِكُمْ، وَأَزْكَاهَا عِنْدَ مَلِيكِكُمْ، وَأَرْفَعِهَا فِي دَرَجَاتِكُمْ، وَخَيْرٍ لَكُمْ مِنْ إِنْفَاقِ الذَّهَبِ وَالْوَرِقِ، وَخَيْرٍ لَكُمْ مِنْ أَنْ تَلْقَوْا عَدُوَّكُمْ فَتَضْرِبُوا أَعْنَاقَهُمْ وَيَضْرِبُوا أَعْنَاقَكُمْ؟" قَالُوا: بَلَى، قَالَ: "ذِكْرُ اللَّهِ تَعَالَى"',
    virtueSource: 'المصدر: جامع الترمذي 3377 — حسن (دارالسلام)',
    // Present in both shapes so the union type stays simple; the Arabic page never
    // needs it, because every Arabic card has its text.
    noTranslation: (_count: number) => '',
  },
  en: {
    title: 'Remembrance and supplication',
    intro:
      'Fortify yourself with the remembrance of Allah, and keep your tongue moist with supplication and seeking forgiveness.',
    reset: 'Reset the counters',
    source: 'Source:',
    done: 'Completed, praise be to Allah',
    countLabel: (index: number, current: number, total: number) =>
      `Count supplication ${index + 1}: ${current} of ${total}`,
    virtueTitle: 'The virtue of remembrance',
    virtueText:
      'قال رسول الله ﷺ: "أَلَا أُنَبِّئُكُمْ بِخَيْرِ أَعْمَالِكُمْ، وَأَزْكَاهَا عِنْدَ مَلِيكِكُمْ، وَأَرْفَعِهَا فِي دَرَجَاتِكُمْ، وَخَيْرٍ لَكُمْ مِنْ إِنْفَاقِ الذَّهَبِ وَالْوَرِقِ، وَخَيْرٍ لَكُمْ مِنْ أَنْ تَلْقَوْا عَدُوَّكُمْ فَتَضْرِبُوا أَعْنَاقَهُمْ وَيَضْرِبُوا أَعْنَاقَكُمْ؟" قَالُوا: بَلَى، قَالَ: "ذِكْرُ اللَّهِ تَعَالَى"',
    virtueSource: 'Jami\u2019 at-Tirmidhi 3377 — hasan (Darussalam). The hadith is shown in Arabic; no published translation is reproduced here.',
    noTranslation: (count: number) =>
      count === 1
        ? 'One remembrance here has no published English translation yet. The Arabic is shown for it, with its hadith reference.'
        : `${count} of these remembrances have no published English translation yet. The Arabic is shown for them, with its hadith reference.`,
  },
} as const;

function loadCounters(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(COUNTERS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    const result: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const separator = key.lastIndexOf('-');
      const category = key.slice(0, separator) as AdhkarCategoryKey;
      const index = Number(key.slice(separator + 1));
      if (
        separator <= 0 ||
        !Object.prototype.hasOwnProperty.call(adhkarData, category) ||
        !Number.isInteger(index) ||
        index < 0 ||
        typeof value !== 'number' ||
        !Number.isSafeInteger(value) ||
        value < 0
      ) continue;
      const maximum = adhkarData[category].items[index]?.count;
      if (typeof maximum === 'number') result[key] = Math.min(value, maximum);
    }
    return result;
  } catch {
    return {};
  }
}

function loadSelectedCategory(): AdhkarCategoryKey {
  if (typeof window === 'undefined') return 'morning';
  try {
    const stored = localStorage.getItem(SELECTED_CATEGORY_KEY);
    return stored && (ADHKAR_CATEGORY_KEYS as string[]).includes(stored)
      ? (stored as AdhkarCategoryKey)
      : 'morning';
  } catch {
    return 'morning';
  }
}

export function AdhkarPage() {
  const { isEnglish } = useLanguage();
  const copy = isEnglish ? COPY.en : COPY.ar;
  const [counters, setCounters] = useState<Record<string, number>>({});
  const [selectedCategory, setSelectedCategory] = useState<AdhkarCategoryKey>('morning');
  // Nothing is written back until the stored values have been read, or the first render
  // would save an empty counter set over the reader's real one.
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);

  useEffect(() => {
    setCounters(loadCounters());
    setSelectedCategory(loadSelectedCategory());
    setPreferencesLoaded(true);
  }, []);

  useEffect(() => {
    if (!preferencesLoaded) return;
    try {
      localStorage.setItem(COUNTERS_KEY, JSON.stringify(counters));
    } catch {
      // Storage can be unavailable; the counters still work for this visit.
    }
  }, [counters, preferencesLoaded]);

  useEffect(() => {
    if (!preferencesLoaded) return;
    try {
      localStorage.setItem(SELECTED_CATEGORY_KEY, selectedCategory);
    } catch {
      // As above.
    }
  }, [selectedCategory, preferencesLoaded]);

  const currentAdhkar = adhkarData[selectedCategory];

  const handleCount = (index: number, maxCount: number) => {
    const key = `${selectedCategory}-${index}`;
    setCounters((current) => {
      const count = current[key] || 0;
      return count < maxCount ? { ...current, [key]: count + 1 } : current;
    });
  };

  const resetCounters = () => {
    const newCounters = { ...counters };
    currentAdhkar.items.forEach((_, idx) => {
      delete newCounters[`${selectedCategory}-${idx}`];
    });
    setCounters(newCounters);
  };

  // One note for the collection, not one under every card: the apology was repeating
  // per item, which reads as a page with a problem rather than a guide that is honest
  // about the two remembrances it has not translated yet.
  const missingTranslations = isEnglish
    ? currentAdhkar.items.filter((item) => !item.textEn).length
    : 0;

  const getProgress = (index: number, maxCount: number) => {
    const key = `${selectedCategory}-${index}`;
    const current = counters[key] || 0;
    return (current / maxCount) * 100;
  };

  return (
    <Container className="py-12 space-y-8">
      <div className="text-center space-y-4">
        <h1 className="text-4xl font-bold text-brand-gold">{copy.title}</h1>
        <p className="text-brand-cream/70 max-w-2xl mx-auto">{copy.intro}</p>
      </div>

      <div className="flex flex-wrap justify-center gap-3">
        {ADHKAR_CATEGORY_KEYS.map((key) => {
          const Icon = ICONS[key];
          return (
            <Button
              key={key}
              variant={selectedCategory === key ? 'primary' : 'outline'}
              onClick={() => setSelectedCategory(key)}
              className="flex items-center gap-2"
            >
              <Icon className="h-4 w-4" />
              <span>{isEnglish ? adhkarData[key].titleEn : adhkarData[key].title}</span>
            </Button>
          );
        })}
      </div>

      <div className="flex justify-center">
        <Button variant="ghost" onClick={resetCounters}>
          {copy.reset}
        </Button>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-bold text-brand-gold text-center">
          {isEnglish ? currentAdhkar.titleEn : currentAdhkar.title}
        </h2>

        {missingTranslations > 0 && (
          <p className="mx-auto max-w-2xl text-xs leading-6 text-brand-cream/60 text-center" dir="ltr">
            {copy.noTranslation(missingTranslations)}
          </p>
        )}

        {currentAdhkar.items.map((dhikr, idx) => {
          const key = `${selectedCategory}-${idx}`;
          const current = counters[key] || 0;
          const isCompleted = current >= dhikr.count;
          const showEnglish = isEnglish && Boolean(dhikr.textEn);

          return (
            <Card
              key={idx}
              className={`p-6 space-y-4 transition-all cursor-pointer ${isCompleted ? 'opacity-60 bg-green-900/20' : 'hover:border-brand-gold/50'}`}
              onClick={() => handleCount(idx, dhikr.count)}
              role="button"
              tabIndex={0}
              aria-label={copy.countLabel(idx, current, dhikr.count)}
              onKeyDown={e => {
                if (e.target !== e.currentTarget) return;
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  handleCount(idx, dhikr.count);
                }
              }}
            >
              {showEnglish ? (
                <>
                  <p className="text-lg leading-relaxed text-brand-cream text-center" dir="ltr">
                    {dhikr.textEn}
                  </p>
                  {dhikr.enSource && (
                    <p className="text-[11px] text-brand-cream/45 text-center" dir="ltr">
                      {copy.source}{' '}
                      <a
                        href={dhikr.enSource.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline underline-offset-2 hover:text-brand-gold"
                      >
                        {dhikr.enSource.label}
                      </a>
                    </p>
                  )}
                  <details
                    className="rounded-xl border border-brand-gold/20 bg-black/10 px-3 py-2"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <summary className="cursor-pointer text-sm font-bold text-brand-gold">Arabic text</summary>
                    <p className="mt-3 text-xl font-arabic leading-relaxed text-brand-cream text-center" dir="rtl">
                      {dhikr.text}
                    </p>
                  </details>
                </>
              ) : (
                <>
                  <p className="text-xl font-arabic leading-relaxed text-brand-cream text-center" dir="rtl">
                    {dhikr.text}
                  </p>
                </>
              )}

              {!isEnglish && dhikr.reward && dhikr.sourceUrl && (
                <p className="text-sm text-brand-gold/80 text-center border-t border-brand-gold/20 pt-3">
                  {dhikr.reward}
                </p>
              )}
              {!isEnglish && dhikr.source && (
                <p className="text-xs text-brand-cream/55 text-center" dir="rtl">
                  {copy.source} {dhikr.sourceUrl ? (
                    <a href={dhikr.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-brand-gold">
                      {dhikr.source}
                    </a>
                  ) : dhikr.source}
                </p>
              )}

              <div className="flex items-center justify-between">
                {/* A counter is one left-to-right figure: "0 / 1". Inside the page's
                    right-to-left direction the two numbers swapped places and an Arabic
                    reader saw the total as the current count ("1 / 0"), which is the
                    numeric-direction class the bidi-figures guard covers. The group
                    declares its own direction instead of inheriting the paragraph's. */}
                <div className="flex items-center gap-3" dir="ltr">
                  <span className="text-2xl font-bold text-brand-gold">{current}</span>
                  <span className="text-brand-cream/60">/ {dhikr.count}</span>
                </div>

                <div className="w-32 h-2 bg-black/30 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-brand-gold transition-all duration-300"
                    style={{ width: `${getProgress(idx, dhikr.count)}%` }}
                  />
                </div>

                {isCompleted && (
                  <span className="text-green-400 text-sm">{copy.done}</span>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      <Card className="p-6 text-center space-y-3 bg-brand-gold/10">
        <h3 className="text-xl font-bold text-brand-gold">{copy.virtueTitle}</h3>
        <p className="text-brand-cream/90 text-lg leading-relaxed font-arabic" dir="rtl">
          {copy.virtueText}
        </p>
        <a href="https://sunnah.com/tirmidhi:3377" target="_blank" rel="noopener noreferrer" className="text-xs text-brand-gold underline underline-offset-2">
          {copy.virtueSource}
        </a>
      </Card>
    </Container>
  );
}
