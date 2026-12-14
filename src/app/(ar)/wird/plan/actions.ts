"use server";

import { revalidatePath } from "next/cache";

import { surahs } from "@/features/quran/data/fallback";
import { createPlan, markDayDone, setPlanCarryLimit, setPlanReminderHour } from "@/features/plans/services/plan-store";

export async function createPlanAction(formData: FormData) {
  const kind = String(formData.get("kind") ?? "khatm");
  const paceKind = String(formData.get("pace") ?? "days");
  const value = Number(formData.get("value") ?? 30);
  const number = Number(formData.get("number") ?? 1);
  const startDate = String(formData.get("startDate") ?? new Date().toISOString().slice(0, 10));
  const wirdPages = Number(formData.get("wird") ?? 1);
  const kidsAyahs = Number(formData.get("kidsAyahs") ?? 3);

  // The Worker has no filesystem, so the ayah count comes from the bundled
  // surah list rather than a file read at request time.
  const surahAyahs =
    kind === "surah" || kind === "kids" ? (surahs.find((row) => row.id === number)?.ayahCount ?? 0) : 0;

  const kidsTarget = { kind: "surah", surah: number, ayahs: surahAyahs } as const;
  const target =
    kind === "juz"
      ? ({ kind: "juz", juz: number } as const)
      : kind === "surah"
        ? ({ kind: "surah", surah: number, ayahs: surahAyahs } as const)
        : kind === "wird"
          ? ({ kind: "wird", perDay: wirdPages } as const)
          : kind === "kids"
            ? kidsTarget
            : ({ kind: "khatm" } as const);

  // A wird is a fixed amount every day, so its only variable is how long the
  // user wants to keep it; a pages-per-day pace would fight the amount itself.
  const pace =
    kind === "kids"
      ? ({ kind: "ayahs_per_day", ayahs: Math.min(Math.max(kidsAyahs, 1), 10) } as const)
      : kind === "wird"
        ? ({ kind: "days", days: value } as const)
      : paceKind === "pages"
        ? ({ kind: "pages_per_day", pages: value } as const)
        : ({ kind: "days", days: value } as const);

  await createPlan({
    kind: kind === "juz" ? "hifz" : kind === "surah" ? "surah" : kind === "wird" ? "wird" : kind === "kids" ? "kids" : "khatm",
    target,
    pace,
    startDate,
    ...(kind === "kids" ? { audience: "kids" as const } : {}),
    // What is memorised has to be revisited: juz, surah and children's plans
    // get a review day every five content days. A khatm or a wird is reading,
    // so it is left alone.
    ...(kind === "juz" || kind === "surah" || kind === "kids" ? { reviewEveryDays: 5 } : {}),
  });
  revalidatePath("/wird/plan");
}

export async function completeDayAction(formData: FormData) {
  const planId = String(formData.get("planId") ?? "");
  const dayIndex = Number(formData.get("dayIndex") ?? 0);
  if (planId && dayIndex) await markDayDone(planId, dayIndex);
  revalidatePath("/wird/plan");
}

export async function setReminderAction(formData: FormData) {
  const planId = String(formData.get("planId") ?? "");
  const hour = Number(formData.get("hour") ?? 0);
  if (planId) await setPlanReminderHour(planId, hour);
  revalidatePath("/wird/plan");
}

export async function setCarryLimitAction(formData: FormData) {
  const planId = String(formData.get("planId") ?? "");
  const limit = Number(formData.get("limit") ?? 0);
  if (planId) await setPlanCarryLimit(planId, limit);
  revalidatePath("/wird/plan");
}
