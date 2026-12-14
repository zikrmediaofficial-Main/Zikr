'use client';

import { useEffect, useState } from 'react';

/**
 * Today's date as a calendar plate, not a sentence.
 *
 * The Hijri date is the object: the month names the plate in Amiri, the day
 * numeral carries it, the year closes it, and a hairline gold rule sets the
 * quieter Gregorian line underneath — the shape of a printed Islamic calendar
 * card, on the cream paper of the نور direction.
 *
 * The public pages are prerendered at build time, so the date is resolved in the
 * browser instead of being frozen into the HTML — a build-time date would be
 * wrong the next day. The server HTML carries the frame and the labels only, so
 * the markup is identical on every render.
 *
 * Umm al-Qura is the calendar Egyptian readers recognise for Islamic dates.
 * Arabic-Indic digits are asked for explicitly: the default numbering system of
 * the Arabic locales depends on the ICU build, and the two dates once sat next
 * to each other in different digits on the live page.
 */
type Parts = { day: string; month: string; year: string };

function hijriParts(locale: 'ar' | 'en', date: Date): Parts {
  const formatted = new Intl.DateTimeFormat(`${locale === 'ar' ? 'ar' : 'en'}-SA-u-ca-islamic-umalqura`, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    ...(locale === 'ar' ? { numberingSystem: 'arab' } : {}),
  }).formatToParts(date);

  const pick = (type: Intl.DateTimeFormatPartTypes) => formatted.find((part) => part.type === type)?.value ?? '';
  return { day: pick('day'), month: pick('month'), year: pick('year') };
}

function gregorianLine(locale: 'ar' | 'en', date: Date): string {
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    ...(locale === 'ar' ? { numberingSystem: 'arab' } : {}),
  }).format(date);
}

type Today = Parts & { gregorian: string; iso: string };

export function DualDate({
  locale = 'ar',
  className = '',
}: {
  locale?: 'ar' | 'en';
  className?: string;
}) {
  const [today, setToday] = useState<Today | null>(null);

  useEffect(() => {
    const now = new Date();
    setToday({
      ...hijriParts(locale, now),
      gregorian: gregorianLine(locale, now),
      iso: now.toISOString().slice(0, 10),
    });
  }, [locale]);

  const arabic = locale === 'ar';

  return (
    <figure
      className={`dual-date-plate${today ? "" : " is-loading"} ${className}`.trim()}
      dir={arabic ? 'rtl' : 'ltr'}
      aria-label={arabic ? 'تاريخ اليوم بالتقويمين' : "Today's date in both calendars"}
    >
      <figcaption className="dual-date-hijri">
        <span className="dual-date-month">{today ? today.month : arabic ? 'التاريخ الهجري' : 'Hijri date'}</span>
        <time className="dual-date-body" dateTime={today?.iso}>
          <span className="dual-date-day">{today ? today.day : '\u00a0'}</span>
          <span className="dual-date-year">
            {today ? `${today.year}${arabic ? ' هـ' : ' AH'}` : arabic ? 'هجري' : 'Hijri'}
          </span>
        </time>
      </figcaption>
      <span className="dual-date-rule" aria-hidden="true" />
      <p className="dual-date-gregorian">
        {today ? today.gregorian : arabic ? 'التاريخ الميلادي' : 'Gregorian date'}
      </p>
    </figure>
  );
}
