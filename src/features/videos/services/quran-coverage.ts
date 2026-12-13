/**
 * What the Quran video queue should make next.
 *
 * The worker used to walk the mushaf by ordinal, so the queue asked for "the
 * next ayah" rather than "the ayah that is missing". That builds a highlight
 * reel of the early surahs and leaves the rest of the Quran unrepresented.
 *
 * The rule here is coverage first: an ayah with no film yet, in the surah with
 * the fewest films, so a surah gets its first film before any surah gets its
 * tenth. Nothing in this file talks to the database or the network, so the
 * ordering can be tested without a fixture of 6,236 rows.
 */

export type CoverageAyah = {
  surahId: number;
  ayahNumber: number;
  /** Length of the Uthmani text, used to skip ayahs too long for a short video. */
  textLength: number;
};

/** The source id the worker stores on a request, and the key coverage is counted by. */
export function quranSourceId(surahId: number, ayahNumber: number): string {
  return `quran:${surahId}:${ayahNumber}`;
}

/** Films already made or queued, counted per surah. Unknown ids are ignored. */
export function countFilmsBySurah(sourceIds: Iterable<string>): Map<number, number> {
  const counts = new Map<number, number>();
  for (const id of sourceIds) {
    const match = /^quran:(\d+):(\d+)$/.exec(id.trim());
    if (!match) continue;
    const surahId = Number(match[1]);
    if (!Number.isSafeInteger(surahId) || surahId < 1 || surahId > 114) continue;
    counts.set(surahId, (counts.get(surahId) ?? 0) + 1);
  }
  return counts;
}

/**
 * Every surah in the order the queue should try them: fewest films first, then
 * by surah number so the order is stable and reproducible between runs.
 */
export function rankSurahsByCoverage(counts: Map<number, number>): number[] {
  return Array.from({ length: 114 }, (_, index) => index + 1).sort((left, right) => {
    const byCount = (counts.get(left) ?? 0) - (counts.get(right) ?? 0);
    return byCount !== 0 ? byCount : left - right;
  });
}

/**
 * The ayah to film from one surah's candidates, or null when every candidate is
 * already filmed or too long. The earliest unfilmed ayah wins: within a surah the
 * mushaf order is the reading order, and a series should not jump around.
 */
export function chooseCoverageFirstAyah(
  ayahs: readonly CoverageAyah[],
  filmed: Iterable<string>,
  options: { maxChars?: number } = {},
): CoverageAyah | null {
  const maxChars = options.maxChars ?? 300;
  const seen = new Set(filmed);
  const ordered = [...ayahs].sort((left, right) => left.ayahNumber - right.ayahNumber);
  for (const ayah of ordered) {
    if (seen.has(quranSourceId(ayah.surahId, ayah.ayahNumber))) continue;
    if (ayah.textLength <= 0 || ayah.textLength > maxChars) continue;
    return ayah;
  }
  return null;
}
