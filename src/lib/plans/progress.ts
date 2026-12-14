/**
 * Progress a plan shows its owner: how much is done, the run of days they kept
 * up, and the nearest milestone ahead. Kept pure so it can be tested without a
 * database.
 */
import { arabicDigits, type PlanTarget } from "./generate";

export type ProgressDay = { day_index: number; amount: number; unit: string; status: string };

export type PlanProgress = {
  doneDays: number;
  totalDays: number;
  percent: number;
  /** Consecutive finished days, counting back from the last finished one. */
  streak: number;
  /** The next juz (page plans) or the end of the surah (ayah plans). */
  milestone: { label: string; remaining: number } | null;
};

const JUZ_PAGES = 20;

export function planProgress(target: PlanTarget, days: ProgressDay[]): PlanProgress {
  const totalDays = days.length;
  const done = days.filter((day) => day.status === "done");
  const doneDays = done.length;

  const ordered = [...days].sort((a, b) => a.day_index - b.day_index);
  // Trailing pending days are today or later and do not break the run; the
  // streak counts back from the most recent finished day.
  let streak = 0;
  let cursor = ordered.length - 1;
  while (cursor >= 0 && ordered[cursor].status !== "done") cursor -= 1;
  for (; cursor >= 0; cursor -= 1) {
    if (ordered[cursor].status !== "done") break;
    streak += 1;
  }

  const unit = ordered[0]?.unit ?? "page";
  const doneAmount = done.reduce((sum, day) => sum + day.amount, 0);

  let milestone: PlanProgress["milestone"] = null;
  if (unit === "page") {
    // Juz boundaries are what a memoriser counts in, whatever the plan target.
    const nextJuz = Math.floor(doneAmount / JUZ_PAGES) + 1;
    const remaining = Math.min(nextJuz * JUZ_PAGES, target.kind === "juz" ? JUZ_PAGES : Infinity) - doneAmount;
    if (remaining > 0) milestone = { label: target.kind === "juz" ? `آخر الجزء ${arabicDigits(target.juz)}` : `الجزء ${arabicDigits(nextJuz)}`, remaining };
  } else if (target.kind === "surah" || target.kind === "range") {
    const total = target.kind === "surah" ? target.ayahs : target.to - target.from + 1;
    const remaining = total - doneAmount;
    if (remaining > 0) milestone = { label: target.kind === "surah" ? "آخر السورة" : "آخر المقطع", remaining };
  }

  return {
    doneDays,
    totalDays,
    percent: totalDays ? Math.round((doneDays / totalDays) * 100) : 0,
    streak,
    milestone,
  };
}
