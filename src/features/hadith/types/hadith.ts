import type { PaginationMeta } from "@/lib/types/common";

export interface HadithBook {
  id: string;
  slug?: string;
  name: string;
  nameAr?: string;
  nameEn?: string;
  available: number;
  /** Set when the open source holds only part of the collection. */
  coverageNote?: string;
}

export interface Hadith {
  number: number;
  /**
   * The collection's slug, when the caller knows it. A search result needs it to link to
   * /hadith/{book}/{number}: without it the result pointed at /hadith, so a reader who found a
   * hadith by searching could not reach our own copy of it.
   */
  bookSlug?: string;
  /** The collection's Arabic name, when the row carried it: a search result titles itself with it. */
  bookNameAr?: string;
  arab?: string;
  english?: string;
  id?: string;
  contentLocale?: "ar" | "en";
  /** Degree and grader exactly as the source records them, e.g. «صحيح — صحيح مسلم 1162». */
  gradeAr?: string;
  gradeEn?: string;
  /** A short label for the listing row and the page header. Null when the row needs none. */
  degreeBadge?: DegreeBadge | null;
}

/**
 * What a reader needs before reading the text: is this weak, and do the scholars disagree.
 * The badge never turns a disagreement into a verdict of its own.
 */
export type DegreeBadge = "weak" | "disputed";

function classOf(degree: string): "acceptable" | "weak" | "other" {
  if (/ضعيف جد|منكر|شاذ|موضوع|da'?if jiddan|mawdu|munkar|shadh/i.test(degree)) return "weak";
  if (/ضعيف|da'?if/i.test(degree)) return "weak";
  if (/صحيح|حسن|sahih|hasan/i.test(degree)) return "acceptable";
  return "other";
}

/**
 * «ضعيف» when every grader says weak, «اختلاف في الدرجة» when they split, nothing otherwise.
 * A hasan-versus-sahih difference is not a dispute about authenticity, so it stays quiet;
 * only weak against acceptable raises the label.
 */
export function degreeBadge(gradeAr?: string | null): DegreeBadge | null {
  const segments = (gradeAr ?? "")
    .split("·")
    .map((segment) => segment.split("—")[0].trim())
    .filter(Boolean);
  if (segments.length === 0) return null;
  const classes = segments.map(classOf).filter((value) => value !== "other");
  if (classes.length === 0) return null;
  const weak = classes.filter((value) => value === "weak").length;
  if (weak === classes.length) return "weak";
  if (weak > 0) return "disputed";
  return null;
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
  /**
   * The book's stored `source` line, which names the provenances that book actually holds. Absent
   * when the page was served from a fallback that never read the book row.
   */
  source?: string;
  pagination?: PaginationMeta;
  /** Set when the collection is only partly available in the open source. */
  coverageNote?: string;
  /**
   * Set when this page was served from the bundled snapshot after the database read failed.
   * The snapshot holds a fraction of each book, so `total` and `pagination` describe the copy,
   * not the collection, and must not be printed as if they described the collection.
   */
  fromSnapshot?: boolean;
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
