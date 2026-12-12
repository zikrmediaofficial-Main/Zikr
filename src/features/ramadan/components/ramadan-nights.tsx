"use client";

import { Card } from "@/components/ui/card";
import { QADR_DUA, IFTAR_DUA, type RamadanNight } from "@/features/ramadan/services/ramadan-season";
import { toArabicDigits } from "@/features/ramadan/services/day-timings";

interface RamadanNightsProps {
  isEnglish: boolean;
  nights: RamadanNight[];
  /** True while the reader is inside the last ten nights. */
  active: boolean;
}

function nightDate(iso: string, isEnglish: boolean): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(isEnglish ? "en-GB" : "ar-EG", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
  });
}

export function RamadanNights({ isEnglish, nights, active }: RamadanNightsProps) {
  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">{isEnglish ? "The last ten nights" : "العشر الأواخر"}</h2>
        <p className="ramadan-arabic text-ink-soft">
          {isEnglish
            ? "The odd nights are the ones to watch for Laylat al-Qadr. Nobody is told which night it is, which is the point: the whole ten are worked."
            : "الليالي الوترية هي اللي بيتحرّى فيها ليلة القدر. محدش عارف هي أنهي ليلة، وده المقصود: العشر كلها بتتعبد."}
        </p>
      </div>

      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {nights.map((night) => (
          <li
            key={night.night}
            className={`rounded-xl border px-3 py-3 text-center ${
              night.mostLikely
                ? "border-brand-gold bg-brand-gold/10"
                : night.odd
                  ? "border-brand-emerald/40 bg-paper-sunk"
                  : "border-line bg-paper-raised"
            }`}
          >
            <p className="text-sm font-bold text-ink">
              {isEnglish ? `Night ${night.night}` : `ليلة ${toArabicDigits(night.night)}`}
            </p>
            <p className="text-xs text-ink-faint">{nightDate(night.date, isEnglish)}</p>
            {night.mostLikely ? (
              <p className="mt-1 text-[11px] font-semibold text-gold">{isEnglish ? "Most reported" : "أرجى الليالي"}</p>
            ) : night.odd ? (
              <p className="mt-1 text-[11px] text-ink-soft">{isEnglish ? "Odd night" : "ليلة وترية"}</p>
            ) : null}
          </li>
        ))}
      </ul>

      {active ? (
        <p className="rounded-xl bg-paper-sunk px-3 py-2 text-sm text-ink-soft">
          {isEnglish ? "You are inside the last ten nights now." : "إنت دلوقتي جوه العشر الأواخر."}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-line bg-paper-raised p-4">
          <p className="text-xs uppercase tracking-wide text-ink-faint">{isEnglish ? "Laylat al-Qadr" : "ليلة القدر"}</p>
          <p className="ramadan-verse mt-2" dir="rtl">
            {QADR_DUA.ar}
          </p>
          <p className="mt-1 text-sm text-ink-soft">{isEnglish ? QADR_DUA.en : ""}</p>
          <p className="mt-2 text-[11px] text-ink-faint">{isEnglish ? QADR_DUA.sourceEn : QADR_DUA.sourceAr}</p>
        </div>
        <div className="rounded-2xl border border-line bg-paper-raised p-4">
          <p className="text-xs uppercase tracking-wide text-ink-faint">{isEnglish ? "After breaking the fast" : "دعاء الفطار"}</p>
          <p className="ramadan-verse mt-2" dir="rtl">
            {IFTAR_DUA.ar}
          </p>
          <p className="mt-1 text-sm text-ink-soft">{isEnglish ? IFTAR_DUA.en : ""}</p>
          <p className="mt-2 text-[11px] text-ink-faint">
            {isEnglish ? `${IFTAR_DUA.sourceEn}; said after eating` : `${IFTAR_DUA.sourceAr}، ويُقال بعد الفطر`}
          </p>
        </div>
      </div>
    </Card>
  );
}
