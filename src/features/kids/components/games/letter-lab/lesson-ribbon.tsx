"use client";
/**
 * Where the child is, in the lesson and in the game.
 *
 * The flasks that used to sit here showed the same information as five different
 * coloured bottles, one per round, which told a child nothing about what was left. The
 * ribbon shows the seven letters of this lesson, the letter they are on, and which
 * lesson of four this is, so the game reads as something with a beginning and an end.
 */
import { kidsEmerald, kidsGold, kidsLine } from "@/lib/games/kids-visual-language";

export function LessonRibbon({
  letters,
  current,
  lessonIndex,
  lessonCount,
  labels,
}: {
  letters: string[];
  current: number;
  lessonIndex: number;
  lessonCount: number;
  labels: { lesson: string; of: string };
}) {
  return (
    <div className="flex w-full flex-col items-center gap-2">
      <ol className="flex items-center justify-center gap-2" aria-label={labels.lesson + " " + lessonIndex + " " + labels.of + " " + lessonCount}>
        {letters.map((letter, index) => {
          const done = index < current;
          const here = index === current;
          return (
            <li
              key={letter + index}
              aria-current={here ? "step" : undefined}
              className="grid h-9 w-9 place-items-center rounded-full text-sm font-black"
              style={{
                border: "1.5px solid " + (here ? kidsGold : done ? kidsEmerald : kidsLine),
                background: done ? "rgba(95,209,166,0.14)" : here ? "rgba(243,201,105,0.16)" : "transparent",
                color: here ? kidsGold : done ? kidsEmerald : "rgba(246,239,221,0.62)",
              }}
            >
              <span lang="ar">{done || here ? letter : "·"}</span>
            </li>
          );
        })}
      </ol>
      <p className="text-[0.7rem] font-bold tracking-wide" style={{ color: "rgba(246,239,221,0.66)" }}>
        {labels.lesson} {lessonIndex + 1} {labels.of} {lessonCount}
      </p>
    </div>
  );
}
