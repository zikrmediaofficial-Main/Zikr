"use client";

import { Card } from "@/components/ui/card";
import { Play } from "lucide-react";
import { tawasheeh, type Tawasheeh } from "@/features/audio/data/tawasheeh-fallback";
import { useRamadanAudio } from "@/features/ramadan/components/ramadan-audio";

/**
 * Tawasheeh, in the section rather than behind a library tab.
 *
 * The catalogue is the audio feature's own verified list, so there is one copy of
 * it in the codebase; the section only decides which entries to put in front of a
 * reader during Ramadan and plays them through the section's single audio element.
 *
 * What gets shown is a separate function from what draws it, so a test can hold both
 * ends of it: the count that comes out of the catalogue, and the empty state when the
 * catalogue has nothing in it.
 */
export function selectTawasheeh(items: readonly Tawasheeh[], limit = 6): Tawasheeh[] {
  const featured = items.filter((item) => item.featured).slice(0, limit);
  return featured.length > 0 ? featured : items.slice(0, limit);
}

export const TAWASHEEH_EMPTY_AR = "التواشيح مش متاحة دلوقتي.";
export const TAWASHEEH_EMPTY_EN = "No tawasheeh are available right now.";

interface TawasheehListProps {
  items: readonly Tawasheeh[];
  isEnglish: boolean;
  currentId: string | null;
  playing: boolean;
  onPlay: (item: Tawasheeh) => void;
}

export function TawasheehList({ items, isEnglish, currentId, playing, onPlay }: TawasheehListProps) {
  if (items.length === 0) {
    return (
      <p className="rounded-xl border border-line bg-paper-raised px-3 py-2.5 text-sm text-ink-soft">
        {isEnglish ? TAWASHEEH_EMPTY_EN : TAWASHEEH_EMPTY_AR}
      </p>
    );
  }

  return (
    <ul className="space-y-2">
      {items.map((item) => {
        const isCurrent = currentId === `tawasheeh-${item.id}`;
        return (
          <li
            key={item.id}
            className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${
              isCurrent ? "border-brand-emerald bg-paper-sunk" : "border-line bg-paper-raised"
            }`}
          >
            <button
              type="button"
              onClick={() => onPlay(item)}
              aria-label={isEnglish ? `Play ${item.titleEn}` : `تشغيل ${item.titleAr}`}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-emerald text-brand-cream"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">{isEnglish ? item.titleEn : item.titleAr}</p>
              <p className="truncate text-xs text-ink-faint">{isEnglish ? item.artistEn : item.artistAr}</p>
            </div>
            {isCurrent && playing ? <span className="text-xs text-ink-soft">{isEnglish ? "playing" : "بيشتغل"}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}

export function RamadanTawasheeh({ isEnglish }: { isEnglish: boolean }) {
  const { play, current, playing } = useRamadanAudio();
  const items = selectTawasheeh(tawasheeh);

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">{isEnglish ? "Tawasheeh and ibtihalat" : "تواشيح وابتهالات"}</h2>
        <p className="ramadan-arabic text-ink-soft">
          {isEnglish
            ? "The voices that carry the month in Egypt, a tap away instead of buried in the audio library."
            : "الأصوات اللي بتحمل الشهر في مصر، دوسة واحدة بدل ما تدور عليها في المكتبة."}
        </p>
      </div>
      <TawasheehList
        items={items}
        isEnglish={isEnglish}
        currentId={current?.id ?? null}
        playing={playing}
        onPlay={(item) =>
          play({
            id: `tawasheeh-${item.id}`,
            title: isEnglish ? item.titleEn : item.titleAr,
            urls: [item.audioUrl],
            sourceLabel: isEnglish ? item.artistEn : item.artistAr,
          })
        }
      />
    </Card>
  );
}
