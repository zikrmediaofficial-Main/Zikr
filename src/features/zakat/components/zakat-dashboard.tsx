'use client';

import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useZakatReminder, type ZakatCalendar } from '@/features/zakat/hooks/use-zakat-reminder';
import { requestNotificationPermission } from '@/features/notifications/services/notifications';
import { useLanguage } from '@/components/layout/language-provider';

const ZAKAT_RATE = 0.025; // 2.5%

/**
 * Field names and button labels follow the page language. The three sentences that state a
 * rule of zakat stay in Arabic on both trees, because a calculator is not the place to phrase
 * a ruling and a sentence that gets it slightly wrong is worse than an Arabic one an English
 * reader has to look past:
 *
 *   - the hawl explanation under the reminder settings
 *   - "زكاة المال 2.5% مما بلغ النصاب وحال عليه الحول"
 *   - "مالك لم يبلغ النصاب، فلا تجب فيه الزكاة"
 */
const copy = {
  ar: {
    loading: 'جارٍ التحميل…',
    nextReminder: 'تذكيرك القادم',
    remaining: (days: number, date: string) => `يتبقّى ${days} يوماً على موعد إخراج زكاتك (${date})`,
    dueToday: 'حان موعد إخراج زكاتك اليوم',
    reminderTitle: 'التذكير السنوي بالزكاة',
    enable: 'تفعيل التذكير',
    calendarType: 'نوع التقويم',
    hijri: 'هجري',
    gregorian: 'ميلادي',
    dueDateLabel: 'تاريخ حولان الحول',
    hijriEquivalent: (date: string) => `الموافق هجرياً: ${date}`,
    remindBefore: 'تذكيري قبل الموعد بـ (أيام)',
    calculatorTitle: 'حاسبة الزكاة',
    wealthLabel: 'إجمالي مالك الخاضع للزكاة',
    nisabLabel: 'قيمة النصاب (سعر 85 غرام ذهب)',
    enterValues: 'أدخل القيم لحساب زكاتك',
    dueAmount: 'مقدار الزكاة الواجبة',
  },
  en: {
    loading: 'Loading…',
    nextReminder: 'Your next reminder',
    remaining: (days: number, date: string) => `${days} days until your zakat falls due (${date})`,
    dueToday: 'Your zakat falls due today',
    reminderTitle: 'The yearly zakat reminder',
    enable: 'Turn the reminder on',
    calendarType: 'Calendar',
    hijri: 'Hijri',
    gregorian: 'Gregorian',
    dueDateLabel: 'The date the year completes',
    hijriEquivalent: (date: string) => `Hijri equivalent: ${date}`,
    remindBefore: 'Remind me this many days before (days)',
    calculatorTitle: 'Zakat calculator',
    wealthLabel: 'Total wealth subject to zakat',
    nisabLabel: 'Nisab value (the price of 85 grams of gold)',
    enterValues: 'Enter the values to work out your zakat',
    dueAmount: 'The zakat due',
  },
} as const;

/** The three rule sentences, shown in Arabic on both trees. */
const RULE_TEXT = {
  hawlExplanation: 'حدّد تاريخ حولان الحول (مرور عام على بلوغ مالك النصاب) ليصلك تذكير سنوي متجدد.',
  rateRule: 'زكاة المال 2.5% مما بلغ النصاب وحال عليه الحول.',
  belowNisab: 'مالك لم يبلغ النصاب، فلا تجب فيه الزكاة.',
} as const;

function formatDate(iso: string, english: boolean): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat(english ? 'en-GB' : 'ar', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(new Date(iso + 'T00:00:00'));
  } catch {
    return iso;
  }
}

function hijriDate(iso: string, english: boolean): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat(english ? 'en-GB-u-ca-islamic' : 'ar-SA-u-ca-islamic', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(new Date(iso + 'T00:00:00'));
  } catch {
    return '';
  }
}

export function ZakatDashboard() {
  const { isEnglish } = useLanguage();
  const text = copy[isEnglish ? 'en' : 'ar'];
  const dir = isEnglish ? 'ltr' : 'rtl';
  const { settings, loaded, days, update } = useZakatReminder();

  // Calculator state
  const [wealth, setWealth] = useState('');
  const [nisab, setNisab] = useState('');

  if (!loaded) {
    return <Card className="p-8 text-center text-brand-cream/60">{text.loading}</Card>;
  }

  const wealthNum = Number.parseFloat(wealth) || 0;
  const nisabNum = Number.parseFloat(nisab) || 0;
  const meetsNisab = nisabNum > 0 && wealthNum >= nisabNum;
  const zakatDue = meetsNisab ? wealthNum * ZAKAT_RATE : 0;

  const handleEnableToggle = async (v: boolean) => {
    if (v) {
      await requestNotificationPermission();
    }
    update({ enabled: v });
  };

  return (
    <div className="space-y-6" dir={dir}>
      {/* Reminder status */}
      {settings.enabled && settings.dueDate && days !== null && (
        <Card className="space-y-2 border-brand-gold/30">
          <h2 className="text-lg font-bold text-brand-gold">{text.nextReminder}</h2>
          {days > 0 ? (
            <p className="text-sm text-brand-cream/70">
              {text.remaining(days, formatDate(settings.dueDate, isEnglish))}
            </p>
          ) : (
            <p className="text-sm font-semibold text-brand-gold">{text.dueToday}</p>
          )}
        </Card>
      )}

      {/* Reminder settings */}
      <Card className="space-y-4">
        <h2 className="text-lg font-bold text-brand-gold">{text.reminderTitle}</h2>
        {/* A rule sentence: the hawl, and what it means. Left in Arabic on both trees. */}
        <p className="text-sm leading-7 text-brand-cream/70" dir="rtl">
          {RULE_TEXT.hawlExplanation}
        </p>

        <label className="flex items-center justify-between gap-4">
          <span className="text-sm text-brand-cream/80">{text.enable}</span>
          <button
            role="switch"
            aria-checked={settings.enabled}
            onClick={() => handleEnableToggle(!settings.enabled)}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
              settings.enabled ? 'bg-brand-gold' : 'bg-brand-gold/20'
            }`}
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-brand-emeraldDeep transition-all ${
                settings.enabled ? 'right-0.5' : 'right-[22px]'
              }`}
            />
          </button>
        </label>

        <div className="space-y-2">
          <span className="block text-sm text-brand-cream/80">{text.calendarType}</span>
          <div className="flex gap-2">
            {(['hijri', 'gregorian'] as ZakatCalendar[]).map((cal) => (
              <Button
                key={cal}
                size="sm"
                variant={settings.calendar === cal ? 'primary' : 'outline'}
                onClick={() => update({ calendar: cal })}
              >
                {cal === 'hijri' ? text.hijri : text.gregorian}
              </Button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <label htmlFor="due-date" className="block text-sm text-brand-cream/80">
            {text.dueDateLabel}
          </label>
          <input
            id="due-date"
            type="date"
            value={settings.dueDate}
            onChange={(e) => update({ dueDate: e.target.value })}
            className="w-full rounded-xl border border-brand-gold/30 bg-black/40 px-3 py-2 text-sm text-brand-cream focus:border-brand-gold focus:outline-none"
          />
          {settings.dueDate && settings.calendar === 'hijri' && hijriDate(settings.dueDate, isEnglish) && (
            <p className="text-xs text-brand-cream/50">
              {text.hijriEquivalent(hijriDate(settings.dueDate, isEnglish))}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <label htmlFor="remind-before" className="block text-sm text-brand-cream/80">
            {text.remindBefore}
          </label>
          <div className="flex gap-2">
            {[3, 7, 14, 30].map((d) => (
              <Button
                key={d}
                size="sm"
                variant={settings.remindDaysBefore === d ? 'primary' : 'outline'}
                onClick={() => update({ remindDaysBefore: d })}
              >
                {d}
              </Button>
            ))}
          </div>
        </div>
      </Card>

      {/* Zakat calculator */}
      <Card className="space-y-4">
        <h2 className="text-lg font-bold text-brand-gold">{text.calculatorTitle}</h2>
        {/* A rule sentence: the rate, the nisab and the hawl. Left in Arabic on both trees. */}
        <p className="text-sm leading-7 text-brand-cream/70" dir="rtl">
          {RULE_TEXT.rateRule}
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor="wealth" className="block text-sm text-brand-cream/80">
              {text.wealthLabel}
            </label>
            <input
              id="wealth"
              type="number"
              inputMode="decimal"
              min={0}
              value={wealth}
              onChange={(e) => setWealth(e.target.value)}
              placeholder="0"
              className="w-full rounded-xl border border-brand-gold/30 bg-black/40 px-3 py-2 text-sm text-brand-cream focus:border-brand-gold focus:outline-none"
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="nisab" className="block text-sm text-brand-cream/80">
              {text.nisabLabel}
            </label>
            <input
              id="nisab"
              type="number"
              inputMode="decimal"
              min={0}
              value={nisab}
              onChange={(e) => setNisab(e.target.value)}
              placeholder="0"
              className="w-full rounded-xl border border-brand-gold/30 bg-black/40 px-3 py-2 text-sm text-brand-cream focus:border-brand-gold focus:outline-none"
            />
          </div>
        </div>

        <div className="rounded-2xl bg-brand-gold/5 p-4 text-center">
          {nisabNum <= 0 || wealthNum <= 0 ? (
            <p className="text-sm text-brand-cream/60">{text.enterValues}</p>
          ) : meetsNisab ? (
            <>
              <p className="text-sm text-brand-cream/70">{text.dueAmount}</p>
              <p className="text-3xl font-bold text-brand-gold">
                {zakatDue.toLocaleString(isEnglish ? 'en-GB' : 'ar', { maximumFractionDigits: 2 })}
              </p>
            </>
          ) : (
            /* A rule sentence: below the nisab nothing is due. Left in Arabic on both trees. */
            <p className="text-sm leading-7 text-brand-cream/70" dir="rtl">
              {RULE_TEXT.belowNisab}
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}
