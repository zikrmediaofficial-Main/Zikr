/**
 * What a quran film actually covers, now that a film can be part of a chapter rather than a whole one.
 *
 * Until now the identity was the chapter: a film cut from the bundled recording of surah 105 wrote
 * `quran:105:1`, and every reader treated that id as "the whole chapter is filmed". That was fine while
 * the recording was the unit. It stops being fine the moment one chapter becomes two or three films: the
 * inventory looks for `quran:105:1`, finds nothing, decides surah 105 was never filmed, and re-films a
 * chapter that is already published - the one failure that costs the channel real work and cannot be
 * undone once it is out.
 *
 * So the identity is the window: `quran:105:1-4` is ayahs 1 to 4 of surah 105, `quran:105:5` is the fifth
 * ayah alone, and a chapter is filmed when the windows we have cover all of its ayahs. The ayah range is
 * the thing the card already prints («سورة الفيل، الآيات ١-٤»), the thing the splitter plans in, and the
 * thing the day rule has to compare, so it is the thing the id should name.
 *
 * Rows written before this module keep working without a migration, because what a row covers is read
 * from the row: an explicit range if it has one, the verses it carries if it has those, and otherwise the
 * bundled chapter recording it plays. A row from the old path is a whole chapter and still reads as one.
 */
import { bundledQuranSurahIdFromAudioUrl } from "./bundled-quran-audio";
import { parseQuranSpanSourceId, quranSpanSourceId, type QuranVerseSpan } from "./quran-verse-span";

export type QuranWindow = QuranVerseSpan;

/** `quran:105:1-4`, or `quran:105:5` for a single ayah. */
export function quranWindowId(window: QuranWindow): string {
  return quranSpanSourceId(window);
}

export function quranWindowAyahCount(window: QuranWindow): number {
  return window.toAyah - window.fromAyah + 1;
}

export function quranWindowsOverlap(a: QuranWindow, b: QuranWindow): boolean {
  return a.surahId === b.surahId && a.fromAyah <= b.toAyah && b.fromAyah <= a.toAyah;
}

function asAyahNumber(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * The window a row covers, read from the row itself.
 *
 * The order matters: an explicit range wins, because a film cut from a chapter recording still plays that
 * chapter's audio URL and must not be mistaken for the whole chapter. Then the verses the row carries,
 * which is what the old whole-chapter path wrote. Then the bundled chapter recording, which is how a row
 * from before the verses travelled with the row still reads as the chapter it filmed.
 */
export function quranWindowFromContent(
  content: unknown,
  ayahCountOf?: (surahId: number) => number | null,
): QuranWindow | null {
  if (!content || typeof content !== "object") return null;
  const row = content as Record<string, unknown>;
  const surahId = asAyahNumber(row.surahId);
  if (surahId === null) return null;

  const explicit = row.quranWindow;
  if (explicit && typeof explicit === "object") {
    const window = explicit as Record<string, unknown>;
    const from = asAyahNumber(window.fromAyah);
    const to = asAyahNumber(window.toAyah);
    if (from !== null && to !== null && to >= from) return { surahId, fromAyah: from, toAyah: to };
  }

  const from = asAyahNumber(row.fromAyah);
  const to = asAyahNumber(row.toAyah);
  if (from !== null && to !== null && to >= from) return { surahId, fromAyah: from, toAyah: to };

  const verses = row.quranAyahs;
  if (Array.isArray(verses) && verses.length > 0) {
    const numbers = verses
      .map((verse) => (verse && typeof verse === "object" ? asAyahNumber((verse as Record<string, unknown>).ayahNumber) : null))
      .filter((value): value is number => value !== null);
    if (numbers.length > 0) {
      return { surahId, fromAyah: Math.min(...numbers), toAyah: Math.max(...numbers) };
    }
  }

  if (ayahCountOf && bundledQuranSurahIdFromAudioUrl(row.audioUrl) === surahId) {
    const ayahCount = ayahCountOf(surahId);
    if (ayahCount !== null && ayahCount > 0) return { surahId, fromAyah: 1, toAyah: ayahCount };
  }

  const fromSourceId = parseQuranSpanSourceId(row.sourceId);
  return fromSourceId ? { surahId: fromSourceId.surahId, fromAyah: fromSourceId.fromAyah, toAyah: fromSourceId.toAyah } : null;
}

/** Which ayahs of each surah we have films for. */
export function quranWindowCoverage(windows: readonly QuranWindow[]): Map<number, Set<number>> {
  const coverage = new Map<number, Set<number>>();
  for (const window of windows) {
    let ayahs = coverage.get(window.surahId);
    if (!ayahs) {
      ayahs = new Set<number>();
      coverage.set(window.surahId, ayahs);
    }
    for (let ayah = window.fromAyah; ayah <= window.toAyah; ayah += 1) ayahs.add(ayah);
  }
  return coverage;
}

/** A chapter is filmed when every one of its ayahs is covered - not when some film mentions it. */
export function quranChapterCovered(
  coverage: ReadonlyMap<number, ReadonlySet<number>>,
  surahId: number,
  ayahCount: number,
): boolean {
  const ayahs = coverage.get(surahId);
  if (!ayahs) return false;
  for (let ayah = 1; ayah <= ayahCount; ayah += 1) if (!ayahs.has(ayah)) return false;
  return true;
}

/**
 * The next window to film: the first surah with unfilmed ayahs, starting at its first unfilmed ayah.
 *
 * This is what the seed loop asks once a chapter can be filmed in parts. It is deliberately one window,
 * not a plan for the chapter: the splitter and the alignment gate decide what the recording can actually
 * be cut into, and a window asked for here is a request to film, not a promise that the timing exists.
 */
export function quranNextUnfilmedWindow(input: {
  surahIds: readonly number[];
  ayahCountOf: (surahId: number) => number | null;
  filmed: readonly QuranWindow[];
  maxAyahsPerWindow: number;
  /**
   * Windows already claimed by something that is not a film yet - the rows queued for the day being filled.
   * They are treated as taken, so a second window asked for on the same day is the next one after them: no
   * ayah published twice, and no ayah jumped over and never filmed.
   */
  reserved?: readonly QuranWindow[];
}): QuranWindow | null {
  const coverage = quranWindowCoverage([...input.filmed, ...(input.reserved ?? [])]);
  const maxAyahs = Math.max(1, Math.floor(input.maxAyahsPerWindow));
  for (const surahId of input.surahIds) {
    const ayahCount = input.ayahCountOf(surahId);
    if (ayahCount === null || ayahCount <= 0) continue;
    const ayahs = coverage.get(surahId) ?? new Set<number>();
    let first = 0;
    for (let ayah = 1; ayah <= ayahCount; ayah += 1) {
      if (!ayahs.has(ayah)) {
        first = ayah;
        break;
      }
    }
    if (first === 0) continue;
    let last = first;
    while (last + 1 <= ayahCount && last + 1 - first + 1 <= maxAyahs && !ayahs.has(last + 1)) last += 1;
    return { surahId, fromAyah: first, toAyah: last };
  }
  return null;
}
