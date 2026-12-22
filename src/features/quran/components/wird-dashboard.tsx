'use client';

import { useState } from 'react';
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useQuranWird } from '@/features/quran/hooks/use-quran-wird';
import { getAllSurahNames } from '@/features/quran/utils/surah-names';
import { surahHref } from "@/lib/content/surah-pages";
import type { Locale } from '@/lib/i18n';

const TARGET_PRESETS = [5, 10, 20, 50, 100];
const LOG_PRESETS = [5, 10, 20, 50];

/**
 * The dashboard's copy, in both languages, in one place.
 *
 * /en/wird is a generated mirror of /wird, so this component renders on an English page and used to
 * render Arabic there - and `dir="rtl"` with it, which put an English page's tool in the wrong
 * direction. The page passes its locale down; nothing here reads the path or the cookie, so the two
 * languages sit side by side and a missing one is a type error.
 */
const copy = {
  ar: {
    dir: 'rtl' as const,
    loading: 'جارٍ التحميل…',
    todayHeading: 'وردك اليوم',
    todayCount: (done: number, target: number) => `${done} / ${target} آية`,
    todayAria: 'تقدم الورد اليومي',
    remaining: (n: number) => `تبقّى ${n} آية لإتمام وردك اليوم`,
    completedToday: 'أتممت وردك اليوم — تقبّل الله منك',
    logLabel: 'سجّل قراءتك:',
    continueHeading: 'متابعة القراءة',
    resumeAt: (surah: string, ayah: number) => `تابع من سورة ${surah} — الآية ${ayah}`,
    startAt: (surah: string) => `ابدأ ختمتك من سورة ${surah}`,
    continueCta: 'متابعة القراءة',
    startCta: 'ابدأ القراءة',
    khatmaHeading: 'ختمة القرآن',
    khatmaAria: 'تقدم ختمة القرآن',
    khatmaDone: 'ختمة مكتملة',
    ayahsRead: 'آية مقروءة',
    ayahsLeft: 'آية متبقية',
    pace: (target: number, days: number) =>
      `بمعدّل ${target} آية يومياً، ستُتِمّ ختمتك خلال ${days} يوماً تقريباً.`,
    setTargetFirst: 'حدّد ورداً يومياً لمتابعة تقدّمك نحو الختمة.',
    streakHeading: 'المداومة',
    streakSub: 'أيام متتالية أتممت فيها وردك',
    day: 'يوم',
    dailyHeading: 'الورد اليومي',
    dailySub: 'اختر عدد الآيات التي تلتزم بقراءتها يومياً',
    ayahOption: (n: number) => `${n} آية`,
    customPlaceholder: 'عدد مخصص',
    setCta: 'تعيين',
    browseMushaf: 'تصفّح المصحف',
    resetConfirm: 'هل تريد إعادة ضبط تقدّم الختمة والورد؟',
    resetCta: 'إعادة ضبط التقدّم',
  },
  en: {
    dir: 'ltr' as const,
    loading: 'Loading…',
    todayHeading: 'Your portion today',
    todayCount: (done: number, target: number) => `${done} / ${target} verses`,
    todayAria: "Today's portion progress",
    remaining: (n: number) => `${n} verses left to finish today's portion`,
    completedToday: "You have finished today's portion",
    logLabel: 'Log your reading:',
    continueHeading: 'Continue reading',
    resumeAt: (surah: string, ayah: number) => `Continue from Surah ${surah}, verse ${ayah}`,
    startAt: (surah: string) => `Begin your completion from Surah ${surah}`,
    continueCta: 'Continue reading',
    startCta: 'Start reading',
    khatmaHeading: 'Quran completion',
    khatmaAria: 'Quran completion progress',
    khatmaDone: 'Completed readings',
    ayahsRead: 'Verses read',
    ayahsLeft: 'Verses left',
    pace: (target: number, days: number) =>
      `At ${target} verses a day, you will complete the Quran in about ${days} days.`,
    setTargetFirst: 'Set a daily portion to follow your progress towards completing the Quran.',
    streakHeading: 'Consistency',
    streakSub: 'Days in a row you finished your portion',
    day: 'days',
    dailyHeading: 'Daily portion',
    dailySub: 'Choose how many verses you commit to reading each day',
    ayahOption: (n: number) => `${n} verses`,
    customPlaceholder: 'Custom number',
    setCta: 'Set',
    browseMushaf: 'Browse the Quran',
    resetConfirm: 'Reset your completion and daily portion progress?',
    resetCta: 'Reset progress',
  },
} as const satisfies Record<Locale, unknown>;

export function WirdDashboard({ locale = 'ar' }: { locale?: Locale }) {
  const text = copy[locale];
  const {
    state,
    loaded,
    percent,
    ayahsRemaining,
    todayRemaining,
    resumePosition,
    setDailyTarget,
    logAyahs,
    reset,
  } = useQuranWird();
  const [customTarget, setCustomTarget] = useState('');

  if (!loaded) {
    return (
      <Card className="p-8 text-center text-brand-cream/60">{text.loading}</Card>
    );
  }

  const surahNames = getAllSurahNames();
  const resumeSurahName = surahNames[resumePosition.surah - 1] ?? '';
  const todayDone = Math.min(state.todayCount, state.dailyTarget);
  const todayPercent =
    state.dailyTarget > 0 ? Math.round((todayDone / state.dailyTarget) * 100) : 0;

  return (
    <div className="space-y-6" dir={text.dir}>
      {/* Today's wird progress */}
      <Card className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-brand-gold">{text.todayHeading}</h2>
          <span className="text-sm text-brand-cream/60">
            {text.todayCount(state.todayCount, state.dailyTarget)}
          </span>
        </div>

        <div
          className="h-3 w-full overflow-hidden rounded-full bg-brand-gold/10"
          role="progressbar"
          aria-valuenow={todayPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={text.todayAria}
        >
          <div
            className="h-full rounded-full bg-brand-gold transition-all"
            style={{ width: `${todayPercent}%` }}
          />
        </div>

        {todayRemaining > 0 ? (
          <p className="text-sm text-brand-cream/70">{text.remaining(todayRemaining)}</p>
        ) : (
          <p className="text-sm font-semibold text-brand-gold">{text.completedToday}</p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <span className="text-sm text-brand-cream/60">{text.logLabel}</span>
          {LOG_PRESETS.map((n) => (
            <Button key={n} size="sm" variant="outline" onClick={() => logAyahs(n)}>
              +{n}
            </Button>
          ))}
        </div>
      </Card>

      {/* Continue reading */}
      <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-brand-gold">{text.continueHeading}</h2>
          <p className="text-sm text-brand-cream/70">
            {state.position > 0
              ? text.resumeAt(resumeSurahName, resumePosition.ayah)
              : text.startAt(resumeSurahName)}
          </p>
        </div>
        <Button href={surahHref(resumePosition.surah)}>
          {state.position > 0 ? text.continueCta : text.startCta}
        </Button>
      </Card>

      {/* Khatma progress */}
      <Card className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-brand-gold">{text.khatmaHeading}</h2>
          <span className="text-sm text-brand-cream/60">{percent}%</span>
        </div>

        <div
          className="h-3 w-full overflow-hidden rounded-full bg-brand-gold/10"
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={text.khatmaAria}
        >
          <div
            className="h-full rounded-full bg-brand-gold transition-all"
            style={{ width: `${percent}%` }}
          />
        </div>

        <div className="grid grid-cols-3 gap-3 pt-2 text-center">
          <div className="rounded-2xl bg-brand-gold/5 p-3">
            <p className="text-2xl font-bold text-brand-gold">{state.khatmaCount}</p>
            <p className="text-xs text-brand-cream/60">{text.khatmaDone}</p>
          </div>
          <div className="rounded-2xl bg-brand-gold/5 p-3">
            <p className="text-2xl font-bold text-brand-gold">{state.position}</p>
            <p className="text-xs text-brand-cream/60">{text.ayahsRead}</p>
          </div>
          <div className="rounded-2xl bg-brand-gold/5 p-3">
            <p className="text-2xl font-bold text-brand-gold">{ayahsRemaining}</p>
            <p className="text-xs text-brand-cream/60">{text.ayahsLeft}</p>
          </div>
        </div>

        <p className="text-xs text-brand-cream/50">
          {state.dailyTarget > 0 && ayahsRemaining > 0
            ? text.pace(state.dailyTarget, Math.ceil(ayahsRemaining / state.dailyTarget))
            : text.setTargetFirst}
        </p>
      </Card>

      {/* Streak */}
      <Card className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-brand-gold">{text.streakHeading}</h2>
          <p className="text-sm text-brand-cream/70">{text.streakSub}</p>
        </div>
        <div className="text-center">
          <p className="text-3xl font-bold text-brand-gold">{state.streak}</p>
          <p className="text-xs text-brand-cream/60">{text.day}</p>
        </div>
      </Card>

      {/* Daily target settings */}
      <Card className="space-y-4">
        <h2 className="text-lg font-bold text-brand-gold">{text.dailyHeading}</h2>
        <p className="text-sm text-brand-cream/70">{text.dailySub}</p>
        <div className="flex flex-wrap gap-2">
          {TARGET_PRESETS.map((n) => (
            <Button
              key={n}
              size="sm"
              variant={state.dailyTarget === n ? 'primary' : 'outline'}
              onClick={() => setDailyTarget(n)}
            >
              {text.ayahOption(n)}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={6236}
            value={customTarget}
            onChange={(e) => setCustomTarget(e.target.value)}
            placeholder={text.customPlaceholder}
            className="w-32 rounded-xl border border-brand-gold/30 bg-black/40 px-3 py-2 text-sm text-brand-cream focus:border-brand-gold focus:outline-none"
          />
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              const n = Number.parseInt(customTarget, 10);
              if (!Number.isNaN(n) && n > 0) {
                setDailyTarget(n);
                setCustomTarget('');
              }
            }}
          >
            {text.setCta}
          </Button>
        </div>
      </Card>

      <div className="flex justify-between">
        <Link href="/quran" className="text-sm text-brand-gold hover:underline">
          {text.browseMushaf}
        </Link>
        <button
          onClick={() => {
            if (confirm(text.resetConfirm)) reset();
          }}
          className="text-sm text-brand-cream/50 hover:text-brand-cream"
        >
          {text.resetCta}
        </button>
      </div>
    </div>
  );
}
