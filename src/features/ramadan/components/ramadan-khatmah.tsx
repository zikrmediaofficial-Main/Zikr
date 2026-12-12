"use client";

import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Check, RotateCcw } from "lucide-react";
import { juzStart } from "@/features/ramadan/data/juz-starts";
import { toArabicDigits } from "@/features/ramadan/services/day-timings";
import type { KhatmahState, KhatmahSummary } from "@/features/ramadan/services/khatmah";

interface RamadanKhatmahProps {
  isEnglish: boolean;
  state: KhatmahState;
  summary: KhatmahSummary;
  onToggleJuz: (juz: number) => void;
  onCompleteToday: () => void;
  onReset: () => void;
}

function juzLabel(juz: number, isEnglish: boolean): string {
  const start = juzStart(juz);
  if (!start) return isEnglish ? `Juz ${juz}` : `الجزء ${toArabicDigits(juz)}`;
  // The surah and ayah are references a reader matches against a mushaf, so they
  // stay in Latin digits; the juz counter is Arabic-Indic.
  return isEnglish
    ? `Juz ${juz} · ${start.surahName} ${start.surahId}:${start.ayah}`
    : `الجزء ${toArabicDigits(juz)} · ${start.surahName} ${start.surahId}:${start.ayah}`;
}

export function RamadanKhatmah({ isEnglish, state, summary, onToggleJuz, onCompleteToday, onReset }: RamadanKhatmahProps) {
  const currentJuz = summary.nextJuz ?? state.totalJuz;
  const start = juzStart(currentJuz);
  const todayTarget = [...summary.todayJuz, ...summary.catchUpJuz];

  return (
    <Card className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink">{isEnglish ? "Khatmah plan" : "خطة ختم القرآن"}</h2>
          <p className="text-sm text-ink-soft">
            {isEnglish
              ? `${summary.juzDone} of ${summary.juzTotal} juz read`
              : `قرأت ${toArabicDigits(summary.juzDone)} من ${toArabicDigits(summary.juzTotal)} جزء`}
          </p>
        </div>
        <span className="rounded-full border border-line-strong bg-paper-sunk px-3 py-1 text-xs font-semibold text-ink">
          {summary.finished
            ? isEnglish
              ? "Khatmah complete"
              : "تمّت الختمة"
            : summary.phase === "during"
              ? isEnglish
                ? `Day ${summary.dayIndex}`
                : `اليوم ${toArabicDigits(summary.dayIndex ?? 0)}`
              : summary.phase === "before"
                ? isEnglish
                  ? "Not started"
                  : "لسه ما بدأتش"
                : isEnglish
                  ? "Month over"
                  : "الشهر خلص"}
        </span>
      </div>

      <div className="space-y-2">
        <Progress value={summary.percent} aria-label={isEnglish ? "Khatmah progress" : "تقدّم الختمة"} />
        <div className="flex flex-wrap justify-between gap-2 text-xs text-ink-faint">
          <span>
            {isEnglish
              ? `${summary.percent}% · where you are: juz ${currentJuz}${start ? `, ${start.surahName} ${start.surahId}:${start.ayah}` : ""}`
              : `${toArabicDigits(summary.percent)}٪ · إنت في ${juzLabel(currentJuz, false)}`}
          </span>
          <span>
            {isEnglish
              ? `Plan expects ${summary.expectedJuz} by today`
              : `الخطة بتقول ${toArabicDigits(summary.expectedJuz)} جزء لحد النهارده`}
          </span>
        </div>
      </div>

      {summary.phase === "during" ? (
        <div className="rounded-2xl bg-paper-sunk p-4">
          <p className="text-sm font-semibold text-ink">{isEnglish ? "Today's share" : "نصيب النهارده"}</p>
          {todayTarget.length > 0 ? (
            <ul className="mt-2 flex flex-wrap gap-2">
              {todayTarget.map((juz) => {
                const read = state.readJuz.includes(juz);
                const isCatchUp = summary.catchUpJuz.includes(juz);
                return (
                  <li key={juz}>
                    <button
                      type="button"
                      onClick={() => onToggleJuz(juz)}
                      aria-pressed={read}
                      className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
                        read
                          ? "border-brand-emerald bg-brand-emerald text-brand-cream"
                          : "border-line-strong bg-paper-raised text-ink hover:border-brand-emerald/50"
                      }`}
                    >
                      {read ? <Check className="me-1 inline h-3 w-3" aria-hidden="true" /> : null}
                      {juzLabel(juz, isEnglish)}
                      {isCatchUp ? (isEnglish ? " · catch-up" : " · تعويض") : ""}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-ink-soft">
              {isEnglish ? "Nothing is assigned for today." : "مفيش جزء مطلوب النهارده."}
            </p>
          )}
          {summary.behind > 0 ? (
            <p className="mt-3 text-sm text-ink-soft">
              {isEnglish
                ? `You are ${summary.behind} juz behind. The plan moved up to ${summary.catchUpJuz.length} of them into today; the rest stays owed rather than being written off.`
                : `إنت متأخر ${toArabicDigits(summary.behind)} جزء. الخطة نقلت ${toArabicDigits(summary.catchUpJuz.length)} منهم على النهارده، والباقي فاضل عليك ومش بيتشال.`}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={onCompleteToday} disabled={todayTarget.length === 0}>
              {isEnglish ? "Mark today done" : "خلصت النهارده"}
            </Button>
            <Button size="sm" variant="ghost" onClick={onReset}>
              <RotateCcw className="me-1 h-3.5 w-3.5" aria-hidden="true" />
              {isEnglish ? "Start the plan again" : "ابدأ الخطة من جديد"}
            </Button>
          </div>
        </div>
      ) : null}

      <div>
        <p className="mb-2 text-sm font-semibold text-ink">{isEnglish ? "The thirty juz" : "الأجزاء التلاتين"}</p>
        <ul className="grid grid-cols-6 gap-2 sm:grid-cols-10">
          {Array.from({ length: state.totalJuz }, (_, index) => index + 1).map((juz) => {
            const read = state.readJuz.includes(juz);
            return (
              <li key={juz}>
                <button
                  type="button"
                  onClick={() => onToggleJuz(juz)}
                  aria-pressed={read}
                  aria-label={juzLabel(juz, isEnglish)}
                  title={juzLabel(juz, isEnglish)}
                  className={`flex h-10 w-full items-center justify-center rounded-lg border text-sm transition-colors ${
                    read
                      ? "border-brand-emerald bg-brand-emerald text-brand-cream"
                      : "border-line-strong bg-paper-raised text-ink hover:border-brand-gold"
                  }`}
                >
                  {isEnglish ? juz : toArabicDigits(juz)}
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <p className="text-xs leading-6 text-ink-faint">
        {isEnglish
          ? "Tapping a juz marks it read. Marks are kept on this device, and the plan recalculates itself from them, so a missed day shows up as catch-up instead of being quietly skipped."
          : "دوس على الجزء عشان تعلّمه مقروء. العلامات محفوظة على الجهاز، والخطة بتحسب نفسها منها، فاليوم اللي يفوتك يظهر كتعويض بدل ما يتعدّى بالسكوت."}
      </p>
    </Card>
  );
}
