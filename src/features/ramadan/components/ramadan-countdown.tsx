"use client";

import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import {
  formatClock,
  formatCountdown,
  nextRamadanEvent,
  toArabicDigits,
  type RamadanDayTimings,
} from "@/features/ramadan/services/day-timings";
import type { KhatmahPhase } from "@/features/ramadan/services/khatmah";

interface RamadanCountdownProps {
  isEnglish: boolean;
  governorateName: string;
  phase: KhatmahPhase;
  dayIndex: number | null;
  totalDays: number;
  daysToStart: number;
  /** How sure the start date is: a calculated Hijri date can move by a day. */
  startConfidence?: string | null;
  today: RamadanDayTimings | null;
  tomorrow: RamadanDayTimings | null;
  loading: boolean;
  error: string | null;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * "58 days" is not "58 يوم": Arabic agrees the counted noun with the number, and the
 * countdown passes through every case on its way to Ramadan. One day, two days, three to
 * ten, and eleven and above each take a different form.
 */
function daysToRamadan(days: number): string {
  if (days === 1) return "يوم واحد";
  if (days === 2) return "يومان";
  if (days >= 3 && days <= 10) return `${toArabicDigits(days)} أيام`;
  return `${toArabicDigits(days)} يومًا`;
}

export function RamadanCountdown({
  isEnglish,
  governorateName,
  phase,
  dayIndex,
  totalDays,
  daysToStart,
  startConfidence,
  today,
  tomorrow,
  loading,
  error,
}: RamadanCountdownProps) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const event = useMemo(() => nextRamadanEvent(now, today, tomorrow), [now, today, tomorrow]);

  const headline = (() => {
    if (phase === "before") {
      return isEnglish
        ? `${daysToStart} ${daysToStart === 1 ? "day" : "days"} to Ramadan`
        : `باقي ${daysToRamadan(daysToStart)} على رمضان`;
    }
    if (phase === "after") {
      return isEnglish ? "Ramadan has ended. May Allah accept it." : "رمضان خلص. تقبّل الله منّا ومنكم.";
    }
    return isEnglish ? `Day ${dayIndex} of ${totalDays}` : `اليوم ${toArabicDigits(dayIndex ?? 0)} من ${toArabicDigits(totalDays)}`;
  })();

  const bigNumber = (() => {
    if (phase !== "during") return null;
    if (!event) return null;
    const totalSeconds = Math.max(0, event.minutesLeft * 60 - now.getSeconds());
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const digits = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
    return isEnglish ? digits : toArabicDigits(digits);
  })();

  const cards = today
    ? [
        { labelAr: "آخر وقت للسحور", labelEn: "Last suhoor", value: today.lastSuhoor, noteAr: "الإمساك", noteEn: "Imsak" },
        { labelAr: "الفجر", labelEn: "Fajr", value: today.fajr },
        { labelAr: "الشروق", labelEn: "Sunrise", value: today.sunrise },
        { labelAr: "المغرب — الفطار", labelEn: "Maghrib — iftar", value: today.maghrib },
      ]
    : [];

  return (
    <Card className="ramadan-pattern space-y-5 border-brand-gold/30">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-wide text-ink-faint">{isEnglish ? "Ramadan countdown" : "عدّاد رمضان"}</p>
          <h2 className="text-2xl font-bold text-ink">{headline}</h2>
          {phase === "before" && startConfidence === "calculated" ? (
            <p className="text-[11px] text-ink-faint">
              {isEnglish ? "Calculated date, may move by a day." : "التاريخ محسوب فلكيًا، ممكن يتغيّر يوم."}
            </p>
          ) : null}
          <p className="text-sm text-ink-soft">{governorateName}</p>
        </div>
        {phase === "during" ? (
          <span className="rounded-full border border-line-strong bg-paper-sunk px-3 py-1 text-xs font-semibold text-ink">
            {isEnglish ? "Fasting day" : "يوم صيام"}
          </span>
        ) : null}
      </div>

      {phase === "during" ? (
        <div className="rounded-2xl bg-paper-sunk px-4 py-5 text-center">
          {event && bigNumber ? (
            <>
              <p className="text-sm text-ink-soft">
                {isEnglish ? event.labelEn : event.labelAr}
                {" · "}
                {formatClock(event.time, isEnglish)}
                {event.tomorrow ? (isEnglish ? " (tomorrow)" : " (بكرة)") : ""}
              </p>
              <p className="ramadan-countdown-number mt-1 text-5xl font-bold text-brand-emerald">{bigNumber}</p>
              <p className="mt-1 text-xs text-ink-faint">
                {isEnglish ? `${formatCountdown(event.minutesLeft, true)} remaining` : `فاضل ${formatCountdown(event.minutesLeft, false)}`}
              </p>
            </>
          ) : (
            <p className="text-sm text-ink-soft">
              {loading
                ? isEnglish
                  ? "Loading today's times..."
                  : "بيجيب مواقيت النهارده..."
                : isEnglish
                  ? "Times for the next part of the day are not available yet."
                  : "مواقيت الجزء الجاي من اليوم مش متاحة دلوقتي."}
            </p>
          )}
        </div>
      ) : null}

      {cards.length > 0 ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {cards.map((card) => (
            <div key={card.labelEn} className="rounded-xl border border-line bg-paper-raised px-3 py-3 text-center">
              <p className="text-xs text-ink-faint">{isEnglish ? card.labelEn : card.labelAr}</p>
              <p className="ramadan-countdown-number mt-1 text-xl font-bold text-ink">{formatClock(card.value, isEnglish)}</p>
              {card.noteAr ? <p className="text-[11px] text-ink-faint">{isEnglish ? card.noteEn : card.noteAr}</p> : null}
            </div>
          ))}
        </div>
      ) : null}

      {error ? <p className="text-sm text-ink-soft">{error}</p> : null}

      <p className="text-xs leading-6 text-ink-faint">
        {isEnglish
          ? "Times come from the prayer-times provider for the governorate you picked. A minute either side is normal between calculation methods; the imsak time is the provider's own, and it is the last moment to stop eating."
          : "المواقيت من مزوّد مواقيت الصلاة للمحافظة اللي اخترتها. فرق دقيقة بين طرق الحساب طبيعي، ووقت الإمساك هو اللي المزوّد بيرجعه، وهو آخر لحظة تمسك فيها عن الأكل."}
      </p>
    </Card>
  );
}
