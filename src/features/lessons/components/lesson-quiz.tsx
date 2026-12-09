"use client";

import { useState } from "react";

import type { LessonQuestion } from "@/lib/content/lessons";
import { markLessonComplete } from "@/features/lessons/services/lesson-progress";

const AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
const ar = (value: number) => String(value).split("").map((d) => AR_DIGITS[Number(d)] ?? d).join("");

/**
 * Five checks on the lesson the person just read, not a general exam. Each
 * answer is judged immediately and explained, so a wrong pick teaches the rule
 * instead of only costing a mark.
 */
export function LessonQuiz({
  questions,
  track,
  slug,
}: {
  questions: LessonQuestion[];
  track: string;
  slug: string;
}) {
  const [picked, setPicked] = useState<Record<number, number>>({});

  if (questions.length === 0) return null;

  const answered = Object.keys(picked).length;
  const correct = questions.reduce((total, question, index) => (picked[index] === question.answer ? total + 1 : total), 0);
  const finished = answered === questions.length;

  return (
    <section className="rounded-2xl border border-brand-gold/30 bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold text-[#8a6828]">أسئلة الدرس</h2>
        <span className="text-xs text-brand-emeraldDeep/60">
          {finished
            ? `خلصت: ${ar(correct)} من ${ar(questions.length)} صح`
            : `${ar(answered)} من ${ar(questions.length)}`}
        </span>
      </div>

      <ol className="mt-4 space-y-4">
        {questions.map((question, index) => {
          const chosen = picked[index];
          const answeredHere = chosen !== undefined;
          return (
            <li key={question.q} className="rounded-xl border border-[#0e4b45]/12 p-3">
              <p className="text-[17px] font-semibold leading-8 text-brand-emeraldDeep">
                {ar(index + 1)}. {question.q}
              </p>
              <div className="mt-2 grid gap-1.5">
                {question.options.map((option, optionIndex) => {
                  const isChosen = chosen === optionIndex;
                  const isRight = question.answer === optionIndex;
                  const tone = !answeredHere
                    ? "border-[#0e4b45]/15 text-brand-emeraldDeep/85 hover:border-brand-gold/60"
                    : isRight
                      ? "border-[#0e7a4f]/50 bg-[#0e7a4f]/8 text-[#0b5c3d]"
                      : isChosen
                        ? "border-[#a33a2a]/40 bg-[#a33a2a]/8 text-[#8c3223]"
                        : "border-[#0e4b45]/10 text-brand-emeraldDeep/50";
                  return (
                    <button
                      key={option}
                      type="button"
                      disabled={answeredHere}
                      onClick={() =>
                        setPicked((current) => {
                          const next = { ...current, [index]: optionIndex };
                          // Answering the last check is what finishes the lesson,
                          // so the track learns the rung from the same click.
                          if (Object.keys(next).length === questions.length) {
                            const right = questions.reduce(
                              (total, question, questionIndex) =>
                                next[questionIndex] === question.answer ? total + 1 : total,
                              0,
                            );
                            markLessonComplete(track, slug, right, questions.length);
                          }
                          return next;
                        })
                      }
                      className={`min-h-11 rounded-lg border px-3 py-2 text-start text-base leading-7 transition-colors ${tone}`}
                    >
                      {answeredHere && isRight ? "✓ " : answeredHere && isChosen ? "✕ " : ""}
                      {option}
                    </button>
                  );
                })}
              </div>
              {answeredHere && question.why ? (
                <p className="mt-2 text-[13px] leading-7 text-brand-emeraldDeep/70">{question.why}</p>
              ) : null}
            </li>
          );
        })}
      </ol>

      {finished ? (
        <button
          type="button"
          onClick={() => setPicked({})}
          className="mt-4 min-h-11 rounded-full border border-brand-gold/40 px-5 text-sm font-semibold text-brand-gold transition-colors hover:bg-brand-gold/10"
        >
          أعد الأسئلة
        </button>
      ) : null}
    </section>
  );
}
