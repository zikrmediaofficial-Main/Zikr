/**
 * The switch that decides whether the quran slot films windows or whole chapters, in one place.
 *
 * The splitter, the alignment gate and the measured timings all exist so the slot keeps running past the
 * point where every bundled chapter has been filmed once. Turning that on changes what goes into the
 * publish queue, so the answer to "stop doing that" has to be one flag rather than a revert: if the gate
 * refuses a window in production, `QURAN_WINDOW_FILMS=off` puts the slot back on whole chapters on the
 * next run, and nothing else in the queue code has to change.
 *
 * A chapter with no measured timings is filmed whole even with the switch on. That is not a silent
 * fallback to guessing: the timings are the thing that makes a split safe, so a chapter without them has
 * no window to ask for, and asking for one would mean estimating a boundary.
 */
import { QURAN_AYAH_TIMINGS, QURAN_AYAH_TIMING_TAIL_SECONDS, type AyahTiming } from "./quran-ayah-windows";
import type { QuranWindow } from "./quran-window-identity";

const OFF_VALUES = new Set(["0", "false", "off", "no", "disabled"]);

export function quranWindowFilmsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const raw = env.QURAN_WINDOW_FILMS;
  if (raw === undefined) return true;
  return !OFF_VALUES.has(raw.trim().toLowerCase());
}

export type QuranFilmPlan =
  | {
      kind: "window";
      window: QuranWindow;
      startMs: number;
      endMs: number;
      durationSeconds: number;
      /** The verses the film draws, in order. */
      ayahs: readonly { ayahNumber: number; text: string }[];
    }
  | { kind: "chapter" };

/**
 * What one quran film should be: a window of the chapter when the recording has measured timings for it,
 * and the whole chapter otherwise.
 *
 * The window's boundaries are the measured ayah boundaries, so the film starts in the breath before its
 * first ayah and ends in the breath after its last one. Nothing here estimates: a window that does not
 * sit on measured boundaries is not returned at all.
 */
export function planQuranFilm(input: {
  window: QuranWindow | null;
  verses: readonly { ayahNumber: number; text: string }[];
  timings?: ReadonlyMap<number, readonly AyahTiming[]>;
}): QuranFilmPlan {
  const { window } = input;
  if (!window) return { kind: "chapter" };
  const timings = (input.timings ?? QURAN_AYAH_TIMINGS).get(window.surahId);
  if (!timings || timings.length === 0) return { kind: "chapter" };
  const inWindow = timings
    .filter((timing) => timing.ayahNumber >= window.fromAyah && timing.ayahNumber <= window.toAyah)
    .sort((a, b) => a.ayahNumber - b.ayahNumber);
  if (inWindow.length !== window.toAyah - window.fromAyah + 1) return { kind: "chapter" };
  const startMs = inWindow[0].startMs;
  const endMs = inWindow[inWindow.length - 1].endMs;
  if (!(endMs > startMs)) return { kind: "chapter" };
  const ayahs = input.verses
    .filter((verse) => verse.ayahNumber >= window.fromAyah && verse.ayahNumber <= window.toAyah)
    .sort((a, b) => a.ayahNumber - b.ayahNumber);
  if (ayahs.length !== inWindow.length) return { kind: "chapter" };
  return {
    kind: "window",
    window,
    startMs,
    endMs,
    durationSeconds: Number(((endMs - startMs) / 1000).toFixed(3)),
    ayahs,
  };
}

/** How much recording follows the last ayah of a chapter, for the planner's own validity check. */
export function quranTimingTailSeconds(surahId: number): number {
  return QURAN_AYAH_TIMING_TAIL_SECONDS.get(surahId) ?? 0;
}
