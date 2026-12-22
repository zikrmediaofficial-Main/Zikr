/**
 * The khatmah plan: the mushaf walked in order, one unit at a time.
 *
 * A khatmah is a partition of the Quran into ordered units that together cover every ayah exactly once.
 * This module is the arithmetic of that partition and nothing else: it does not read a database, it does
 * not decide what to film, and it has no opinion about how many nights the plan should take. The row in
 * `quran_khatmah_units` is the plan; these functions are what makes a plan checkable.
 *
 * Why the checks exist. A khatmah that skips an ayah is not a shorter khatmah, it is a wrong one, and the
 * skip would be invisible: 113 units in order look exactly like 114 until someone counts the ayahs. So the
 * partition is validated against the surah table it came from - every surah once, every ayah covered, the
 * positions contiguous - and the same numbers are asserted by the migration that seeds it.
 *
 * Why a unit is a window. `quranSpanSourceId` is the identity a quran film already carries, so a unit that
 * is a window is a unit the inventory can match to a film. A unit that were a page, a juz or "part three"
 * could not answer the only question that matters before generating: has this been filmed already.
 */

import { bundledQuranAudioUrl } from "./bundled-quran-audio";
import { MANUAL_QURAN_PATH_UNAVAILABLE_AR } from "./quran-manual-film-policy";
import { QURAN_AYAH_TIMINGS } from "./quran-ayah-windows";
import { toArabicIndic } from "./arabic-numerals";
import { quranSpanSourceId, type QuranVerseSpan } from "./quran-verse-span";

export type KhatmahUnitStatus =
  | "pending"
  | "queued"
  | "generated"
  | "published"
  | "skipped"
  | "awaiting_recording";

export type KhatmahUnit = QuranVerseSpan & {
  position: number;
  status?: KhatmahUnitStatus;
};

/** The mushaf, as the surah table holds it: an id, a name and how many ayahs the chapter has. */
export type KhatmahSurah = { id: number; ayahsCount: number; nameAr?: string };

/** One unit per surah, in mushaf order: the default plan, and the only one the renderer can film whole. */
export function partitionMushafBySurah(surahs: readonly KhatmahSurah[]): KhatmahUnit[] {
  return surahs
    .slice()
    .sort((a, b) => a.id - b.id)
    .map((surah, index) => ({
      position: index + 1,
      surahId: surah.id,
      fromAyah: 1,
      toAyah: surah.ayahsCount,
      status: "pending" as const,
    }));
}

export type KhatmahCoverageProblem =
  | { kind: "missing_surah"; surahId: number }
  | { kind: "unknown_surah"; surahId: number }
  | { kind: "gap"; surahId: number; fromAyah: number; toAyah: number }
  | { kind: "overlap"; surahId: number; fromAyah: number; toAyah: number }
  | { kind: "out_of_range"; surahId: number; fromAyah: number; toAyah: number }
  | { kind: "positions_not_contiguous"; expected: number; found: number };

export type KhatmahCoverage = {
  ok: boolean;
  problems: KhatmahCoverageProblem[];
  units: number;
  ayahs: number;
};

/**
 * Whether these units are a khatmah of this mushaf.
 *
 * Returns every problem rather than the first, because the person reading the answer is deciding whether to
 * generate from the plan, and "one gap" and "eleven gaps" lead to different decisions.
 */
export function validateKhatmahCoverage(
  units: readonly KhatmahUnit[],
  surahs: readonly KhatmahSurah[],
): KhatmahCoverage {
  const problems: KhatmahCoverageProblem[] = [];
  const bySurah = new Map<number, KhatmahUnit[]>();
  for (const unit of units) {
    const list = bySurah.get(unit.surahId) ?? [];
    list.push(unit);
    bySurah.set(unit.surahId, list);
  }

  const ordered = units.slice().sort((a, b) => a.position - b.position);
  ordered.forEach((unit, index) => {
    if (unit.position !== index + 1) {
      problems.push({ kind: "positions_not_contiguous", expected: index + 1, found: unit.position });
    }
  });

  for (const surah of surahs) {
    const list = (bySurah.get(surah.id) ?? []).slice().sort((a, b) => a.fromAyah - b.fromAyah);
    if (list.length === 0) {
      problems.push({ kind: "missing_surah", surahId: surah.id });
      continue;
    }
    let cursor = 1;
    for (const unit of list) {
      if (unit.fromAyah > unit.toAyah || unit.fromAyah < 1 || unit.toAyah > surah.ayahsCount) {
        problems.push({ kind: "out_of_range", surahId: surah.id, fromAyah: unit.fromAyah, toAyah: unit.toAyah });
        continue;
      }
      if (unit.fromAyah < cursor) {
        problems.push({ kind: "overlap", surahId: surah.id, fromAyah: unit.fromAyah, toAyah: unit.toAyah });
      } else if (unit.fromAyah > cursor) {
        problems.push({ kind: "gap", surahId: surah.id, fromAyah: cursor, toAyah: unit.fromAyah - 1 });
      }
      cursor = Math.max(cursor, unit.toAyah + 1);
    }
    if (cursor <= surah.ayahsCount) {
      problems.push({ kind: "gap", surahId: surah.id, fromAyah: cursor, toAyah: surah.ayahsCount });
    }
  }
  for (const surahId of bySurah.keys()) {
    if (!surahs.some((surah) => surah.id === surahId)) {
      problems.push({ kind: "unknown_surah", surahId });
    }
  }

  return {
    ok: problems.length === 0,
    problems,
    units: units.length,
    ayahs: units.reduce((total, unit) => total + (unit.toAyah - unit.fromAyah + 1), 0),
  };
}

/** The unit the plan walks next: lowest position that has not been filmed or skipped. */
export function nextKhatmahUnit(units: readonly KhatmahUnit[]): KhatmahUnit | null {
  const open = units
    .filter((unit) => unit.status !== "generated" && unit.status !== "published" && unit.status !== "skipped")
    .sort((a, b) => a.position - b.position);
  return open[0] ?? null;
}

/** The identity a film of this unit carries, and the key the coverage view matches on. */
export function khatmahUnitSourceId(unit: QuranVerseSpan): string {
  return quranSpanSourceId(unit);
}

/** `سورة الفيل، الآيات ١-٥` — the same phrasing the card prints, so the plan and the film agree. */
export function khatmahUnitLabelAr(unit: QuranVerseSpan, surahNameAr: string): string {
  const from = toArabicIndic(unit.fromAyah);
  const to = toArabicIndic(unit.toAyah);
  return unit.fromAyah === unit.toAyah
    ? `سورة ${surahNameAr}، الآية ${from}`
    : `سورة ${surahNameAr}، الآيات ${from}-${to}`;
}

/**
 * Why this unit cannot become a film today, or null when it can.
 *
 * The rule is the one the manual quran path already applies, and it is deliberately not a new gate: a whole
 * chapter needs a licensed recording and nothing else, because the recording recites the whole chapter and
 * there is no boundary to place. A passage inside a chapter needs the recording *and* the measured boundary
 * of every ayah it covers, because the only other way to cut a verse is to guess where it ends.
 *
 * This is answered at the choice and at generation. It is never a check on a finished film: a film that
 * exists is a film that was made, and refusing it afterwards would throw away work that is already right.
 */
export function khatmahUnitRefusalAr(
  unit: QuranVerseSpan,
  options?: { ayahCount?: number },
): string | null {
  if (!Number.isInteger(unit.surahId) || unit.surahId < 1 || unit.surahId > 114) {
    return "رقم السورة غير صحيح.";
  }
  if (!Number.isInteger(unit.fromAyah) || !Number.isInteger(unit.toAyah) || unit.fromAyah < 1 || unit.toAyah < unit.fromAyah) {
    return "نطاق الآيات غير صحيح.";
  }
  const ayahCount = options?.ayahCount;
  const wholeChapter = ayahCount !== undefined && unit.fromAyah === 1 && unit.toAyah === ayahCount;

  if (!bundledQuranAudioUrl(unit.surahId)) {
    return (
      "هذه السورة بلا تلاوة محفوظة بعد، فلا يمكن تصوير وحدة منها الآن. " +
      "التلاوة المرخّصة تغطي السور المحفوظة في المستودع حتى تُضاف غيرها."
    );
  }
  if (wholeChapter) return null;

  const timings = QURAN_AYAH_TIMINGS.get(unit.surahId);
  const measured = new Set((timings ?? []).map((entry) => entry.ayahNumber));
  for (let ayah = unit.fromAyah; ayah <= unit.toAyah; ayah += 1) {
    if (!measured.has(ayah)) return MANUAL_QURAN_PATH_UNAVAILABLE_AR;
  }
  return null;
}

export type KhatmahProgress = {
  unitsTotal: number;
  unitsFilmed: number;
  unitsPublished: number;
  unitsRemaining: number;
  ayahsTotal: number;
  ayahsFilmed: number;
};

/** How far the plan has walked, counted in units and in ayahs. */
export function khatmahProgress(units: readonly KhatmahUnit[]): KhatmahProgress {
  let ayahsTotal = 0;
  let ayahsFilmed = 0;
  let unitsFilmed = 0;
  let unitsPublished = 0;
  for (const unit of units) {
    const ayahs = unit.toAyah - unit.fromAyah + 1;
    ayahsTotal += ayahs;
    if (unit.status === "generated" || unit.status === "published") {
      ayahsFilmed += ayahs;
      unitsFilmed += 1;
    }
    if (unit.status === "published") unitsPublished += 1;
  }
  return {
    unitsTotal: units.length,
    unitsFilmed,
    unitsPublished,
    unitsRemaining: units.length - unitsFilmed,
    ayahsTotal,
    ayahsFilmed,
  };
}

