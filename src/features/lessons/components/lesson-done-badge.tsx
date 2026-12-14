"use client";

import { useEffect, useState } from "react";

import { readLessonProgress, type LessonProgressEntry } from "@/features/lessons/services/lesson-progress";

const AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
const ar = (value: number) =>
  String(value)
    .split("")
    .map((digit) => AR_DIGITS[Number(digit)] ?? digit)
    .join("");

/**
 * Says where this lesson already stands before the checks are answered again, so
 * a person coming back to revise sees what they scored last time instead of a
 * blank set of questions.
 */
export function LessonDoneBadge({ track, slug }: { track: string; slug: string }) {
  const [entry, setEntry] = useState<LessonProgressEntry | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setEntry(readLessonProgress()[track]?.[slug] ?? null);
    setReady(true);
  }, [track, slug]);

  if (!ready || !entry) return null;

  return (
    <p className="rounded-xl border border-[#0e7a4f]/35 bg-[#0e7a4f]/8 px-3 py-2 text-sm leading-7 text-[#0b5c3d]">
      ✓ خلصت الدرس ده قبل كده — نتيجتك {ar(entry.score)} من {ar(entry.total)}. الأسئلة تحت تعيدها وقت ما تحب.
    </p>
  );
}
