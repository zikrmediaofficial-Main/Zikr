import type { Locale } from '@/lib/i18n';
import { arabicDigits, generatePlan } from '@/lib/plans/generate';

/**
 * A seven-day worship plan, built by the site's own plan engine rather than by a
 * model: the daily Quran portion comes from generatePlan (the same engine behind
 * /wird/plan), and each day is paired with one section that already exists.
 *
 * Two rules hold this file together:
 * 1. Nothing here is a ruling. It says what to read, listen to or remember, and
 *    links to it; it never says what is obligatory or what a deed is worth.
 * 2. A practice is attached to a weekday only where that weekday is established
 *    for it. الكهف belongs to الجمعة and nothing else claims a day; the adhkar of
 *    morning and evening belong to every day, so they sit on the plan's daily
 *    line instead of on one row.
 */
export type WeeklyPlanDay = {
  day: string;
  date: string;
  /** The day's Quran portion, e.g. «صفحة ٤٢». */
  portion: string;
  /** Mushaf page to open. */
  href: string;
  /** One companion action for the same day, with the section that holds it. */
  extra: { label: string; href: string };
};

export type WeeklyPlan = {
  /** Repeats every day of the week, so it is not tied to a row. */
  daily: { label: string; href: string };
  days: WeeklyPlanDay[];
};

const DAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/**
 * Keyed by weekday, so the row that lands on Friday is the Friday row wherever
 * the week starts. Only الجمعة carries a day-specific practice (الكهف); the rest
 * are plain reading, listening or review that hold on any day.
 */
const BY_WEEKDAY: Record<number, { label: string; href: string }> = {
  0: { label: 'قراءة صفحة إضافية من المصحف', href: '/mushaf/1' },
  1: { label: 'حديث واحد مع درجته', href: '/hadith' },
  2: { label: 'دعاء من الأدعية المأثورة', href: '/dua' },
  3: { label: 'درس واحد في الفقه', href: '/lessons' },
  4: { label: 'استماع لسورة من مكتبة الصوت', href: '/audio' },
  5: { label: 'سورة الكهف', href: '/quran/18' },
  6: { label: 'مراجعة ما قرأته هذا الأسبوع', href: '/wird/plan' },
};

/** ISO date of "today" in the visitor's zone (Cairo), so the week starts on the right day. */
export function todayInCairo(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
}

export function buildWeeklyPlan(startDate: string = todayInCairo(), locale: Locale = 'ar'): WeeklyPlan {
  const days = generatePlan({ kind: 'wird', perDay: 1 }, { kind: 'days', days: 7 }, startDate);
  const english = locale === 'en';
  const englishExtra = ['Read an extra page', 'Read one hadith', 'Read a supplication', 'Open the lessons', 'Listen to a surah', 'Read Surah Al-Kahf', 'Review your reading'];
  return {
    daily: { label: english ? 'Morning and evening remembrance' : 'أذكار الصباح والمساء', href: '/adhkar' },
    days: days.map((day) => {
      const weekday = new Date(`${day.date}T00:00:00Z`).getUTCDay();
      const extra = BY_WEEKDAY[weekday] ?? BY_WEEKDAY[1];
      return {
        day: english ? new Intl.DateTimeFormat('en', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${day.date}T00:00:00Z`)) : DAY_NAMES[weekday],
        date: day.date,
        // A one-page day reads «صفحة ٤», not the engine's range label «صفحة ٤–٤».
        portion: english && day.page ? `Page ${day.page}` : day.amount === 1 && day.page ? `صفحة ${arabicDigits(day.page)}` : day.label,
        href: day.page ? `/mushaf/${day.page}` : '/mushaf/1',
        extra: english ? { ...extra, label: englishExtra[weekday] } : extra,
      };
    }),
  };
}
