"use client";

import { Card } from "@/components/ui/card";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { RAMADAN_CLIP_PLAN, clipForDay } from "@/features/ramadan/data/ramadan-clips";
import { toArabicDigits } from "@/features/ramadan/services/day-timings";

interface RamadanClipsProps {
  isEnglish: boolean;
  /** 1..30 while the month is running, null outside it. */
  dayIndex: number | null;
}

export function RamadanClips({ isEnglish, dayIndex }: RamadanClipsProps) {
  const today = dayIndex ? clipForDay(dayIndex) : null;

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-ink">{isEnglish ? "A clip for every day" : "كليب لكل يوم"}</h2>
          <p className="text-sm text-ink-soft">
            {isEnglish
              ? "Thirty short clips, one per day, built in the studio from the month's own verses."
              : "تلاتين كليب قصير، واحد لكل يوم، بيتعمل في الاستوديو من آيات الشهر نفسه."}
          </p>
        </div>
        <Link href="/videos" className="text-sm text-gold underline">
          {isEnglish ? "All videos" : "كل الفيديوهات"}
        </Link>
      </div>

      {today ? (
        <div className="rounded-2xl border border-brand-gold/40 bg-brand-gold/10 p-4">
          <p className="text-xs uppercase tracking-wide text-ink-faint">{isEnglish ? "Today's clip" : "كليب النهارده"}</p>
          <p className="mt-1 text-lg font-bold text-ink">{isEnglish ? today.titleEn : today.titleAr}</p>
          <p className="ramadan-arabic text-ink-soft">{isEnglish ? today.hookEn : today.hookAr}</p>
          <p className="mt-2 text-xs text-ink-faint">
            {isEnglish ? "Verse " : "الآية "}
            {today.reference}
          </p>
        </div>
      ) : null}

      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {RAMADAN_CLIP_PLAN.map((clip) => {
          const isToday = dayIndex === clip.day;
          return (
            <li
              key={clip.day}
              className={`rounded-xl border px-3 py-3 ${
                isToday ? "border-brand-gold bg-paper-sunk" : "border-line bg-paper-raised"
              }`}
            >
              <p className="text-xs text-ink-faint">
                {isEnglish ? `Day ${clip.day}` : `يوم ${toArabicDigits(clip.day)}`}
                {" · "}
                {isEnglish ? clip.arcEn : clip.arcAr}
              </p>
              <p className="mt-1 text-sm font-semibold text-ink">{isEnglish ? clip.titleEn : clip.titleAr}</p>
              <p className="mt-1 text-xs text-ink-faint">{clip.reference}</p>
            </li>
          );
        })}
      </ul>

      <p className="text-xs leading-6 text-ink-faint">
        {isEnglish
          ? "This is the month's plan: a day, an idea and a verse. The clips themselves are published on the videos page, which is where to watch them; this grid is the written plan, and it does not pretend to be rendered films."
          : "دي خطة الشهر: يوم ويوم، وفكرة، وآية. الكليبات نفسها بتتنشر في قسم الفيديوهات، وده مكان تشوفها فيه؛ الشبكة دي خطة مكتوبة ومش بتحاول تبان فيديوهات اتعملت."}
      </p>
    </Card>
  );
}
