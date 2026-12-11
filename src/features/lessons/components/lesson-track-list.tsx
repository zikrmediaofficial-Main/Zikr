"use client";

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { useEffect, useState } from "react";

import { DetailCard } from "@/features/sections/components/detail-shell";
import {
  completedCount,
  readLessonProgress,
  type LessonProgress,
} from "@/features/lessons/services/lesson-progress";

const AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
const ar = (value: number) =>
  String(value)
    .split("")
    .map((digit) => AR_DIGITS[Number(digit)] ?? digit)
    .join("");

export type TrackLessonRow = {
  slug: string;
  title: string;
  summary?: string | null;
  minutes?: number | null;
};

/**
 * The track as a ladder a person can see their place on: finished lessons are
 * ticked, the next one is called out, and the count sits at the top. Progress is
 * read after mount so the server-rendered list never disagrees with the device.
 */
export function LessonTrackList({
  track,
  lessons,
}: {
  track: string;
  lessons: TrackLessonRow[];
}) {
  const [progress, setProgress] = useState<LessonProgress>({});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setProgress(readLessonProgress());
    setReady(true);
  }, []);

  const done = completedCount(progress, track);
  const total = lessons.length;
  const nextIndex = lessons.findIndex((lesson) => !progress[track]?.[lesson.slug]);
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;

  return (
    <>
      <DetailCard className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold text-[#8a6828]">
            {ready && done > 0
              ? `خلصت ${ar(done)} من ${ar(total)} درس`
              : `المنهج ${ar(total)} درس`}
          </h2>
          <span className="text-xs text-brand-emeraldDeep/60">
            {ready && done > 0
              ? `${ar(percent)}٪`
              : "ابدأ من الدرس الأول، والدرس اللي تخلصه بيتعلّم لوحده"}
          </span>
        </div>
        <div
          className="h-2 overflow-hidden rounded-full bg-[#0e4b45]/10"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={ready ? percent : 0}
        >
          <div
            className="h-full rounded-full bg-[#c7a86b] transition-[width] duration-500"
            style={{ width: `${ready ? percent : 0}%` }}
          />
        </div>
        {ready && total > 0 && done === total ? (
          <p className="text-sm leading-7 text-[#0b5c3d]">
            خلصت المنهج كله. ارجع لأي درس تحب تراجعه، والأسئلة تعيدها من جوه الدرس.
          </p>
        ) : null}
      </DetailCard>

      <ol className="grid gap-3 md:grid-cols-2">
        {lessons.map((lesson, index) => {
          const entry = progress[track]?.[lesson.slug];
          const isNext = index === nextIndex;
          return (
            <li key={lesson.slug}>
              <Link href={`/lessons/${track}/${lesson.slug}`} className="block">
                <DetailCard
                  className={`space-y-2 transition-all hover:border-brand-gold/60 ${
                    isNext ? "border-brand-gold/70" : ""
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 className="text-lg font-bold text-[#8a6828]">
                      {index + 1}. {lesson.title}
                    </h2>
                    {entry ? (
                      <span className="shrink-0 rounded-full border border-[#0e7a4f]/40 bg-[#0e7a4f]/8 px-2 py-0.5 text-xs font-semibold text-[#0b5c3d]">
                        ✓ مكتمل
                      </span>
                    ) : isNext ? (
                      <span className="shrink-0 rounded-full border border-brand-gold/60 bg-brand-gold/15 px-2 py-0.5 text-xs font-semibold text-[#8a6828]">
                        التالي
                      </span>
                    ) : lesson.minutes ? (
                      <span className="shrink-0 text-xs text-brand-emeraldDeep/55">
                        {lesson.minutes} دقايق
                      </span>
                    ) : null}
                  </div>
                  {lesson.summary ? (
                    <p className="text-sm leading-7 text-brand-emeraldDeep/80">{lesson.summary}</p>
                  ) : null}
                </DetailCard>
              </Link>
            </li>
          );
        })}
      </ol>
    </>
  );
}
