import type { PaginationMeta } from "@/lib/types/common";

export interface HadithBook {
  id: string;
  slug?: string;
  name: string;
  nameAr?: string;
  nameEn?: string;
  available: number;
}

export interface Hadith {
  number: number;
  arab?: string;
  english?: string;
  id?: string;
  contentLocale?: "ar" | "en";
  /** Degree and grader exactly as the source records them, e.g. «صحيح — صحيح مسلم 1162». */
  gradeAr?: string;
  gradeEn?: string;
}

export function resolveHadithBookName(
  nameAr: string,
  nameEn: string | null | undefined,
  locale: "ar" | "en",
): string {
  const arabicName = nameAr.trim();
  const englishName = nameEn?.trim();
  return locale === "en" && englishName ? englishName : arabicName;
}

export type HadithDisplay = {
  text: string;
  contentLocale: "ar" | "en";
  usedArabicFallback: boolean;
};

/** A locally seeded page is authoritative only when it contains rows. */
export function hasHadithPageRows<T>(
  rows: readonly T[] | null | undefined,
): rows is readonly T[] {
  return Array.isArray(rows) && rows.length > 0;
}

export function resolveHadithDisplay(hadith: Hadith, requestedLocale: "ar" | "en"): HadithDisplay {
  if (requestedLocale === "en" && hadith.english?.trim()) {
    return { text: hadith.english, contentLocale: "en", usedArabicFallback: false };
  }
  return {
    text: hadith.arab ?? "",
    contentLocale: "ar",
    usedArabicFallback: requestedLocale === "en",
  };
}

export interface HadithResponse<T> {
  name: string;
  slug: string;
  total: number;
  pagination?: PaginationMeta;
  /** Set when the collection is only partly available in the open source. */
  coverageNote?: string;
  data: T;
}

/**
 * Most rows in the corpus carry a placeholder where a degree should be. Rendering that
 * placeholder would look like an authority while telling a reader nothing, so it counts as
 * "no degree recorded" and is never shown as a grade.
 */
const GRADE_PLACEHOLDERS = new Set(["غير مذكور في سجل المصدر", "not provided in source dataset"]);

export function cleanHadithGrade(value: string | null | undefined): string | undefined {
  const grade = value?.trim();
  if (!grade) return undefined;
  if (GRADE_PLACEHOLDERS.has(grade) || GRADE_PLACEHOLDERS.has(grade.toLowerCase())) return undefined;
  return grade;
}
