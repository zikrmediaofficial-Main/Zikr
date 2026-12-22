/**
 * Splitting one chapter recording into ayah-sized films, and the rule that stops it cutting a verse.
 *
 * A bundled quran film is one whole chapter, because the recording is chapter-level: 47 to 90
 * seconds of one reciter reading from the first ayah to the last. That makes the runway a count of
 * chapters. Two or three films per chapter would roughly double it, and it is also the shape the
 * khatmah series wants - ayah-sized films rather than one long one.
 *
 * What makes it possible is a timing: where each ayah starts and ends inside the file we play. What
 * makes it dangerous is doing it without one. Our files have no ayah timings and no silence to
 * detect - silencedetect finds no gaps in this recitation at any threshold - so a split placed by
 * estimating from text length would land mid-ayah, and a verse cut in half is the one failure this
 * project must never produce quietly. So this module refuses to invent a boundary. It plans windows
 * from timings it is given, cuts only between them, and fails loudly with the ayah and the numbers
 * when a window does not fit.
 */
export type AyahTiming = {
  surahId: number;
  ayahNumber: number;
  /** Milliseconds from the start of the file we play. */
  startMs: number;
  endMs: number;
};

export type QuranAyahWindow = {
  ayahs: readonly AyahTiming[];
  fromAyah: number;
  toAyah: number;
  startMs: number;
  endMs: number;
  durationSeconds: number;
};

export type AyahWindowPlan =
  | { ok: true; windows: readonly QuranAyahWindow[] }
  | { ok: false; reason: string };

const DEFAULT_MIN_SECONDS = 4;
/** How far the declared timings may miss the file's own length and still be trusted. */
const DURATION_TOLERANCE_SECONDS = 0.5;

export function planQuranAyahWindows(input: {
  surahId: number;
  timings: readonly AyahTiming[];
  /** The length of the file the film will actually play, measured, not declared. */
  audioDurationSeconds: number;
  /** The ceiling for one film. A window never exceeds it; a single longer ayah is refused. */
  maxSeconds: number;
  /** Windows shorter than this are refused unless they are the only window. */
  minSeconds?: number;
  /**
   * Audio before ayah 1 that belongs to the recording but not to an ayah - the basmala the reciter
   * opens with, which the mushaf text of ayah 1 also carries. Measured alignment puts ayah 1's first
   * word 7.5 seconds into surah 105, so the first window starts at 0 and includes it rather than the
   * planner refusing a file whose first ayah does not start at zero.
   */
  preambleSeconds?: number;
  /**
   * Audio after the last ayah that belongs to the recording: the breath and room tone a reciter leaves
   * at the end. Measured alignment of surah 105 puts the last word at 45.3s in a 47.9s file, so a
   * half-second tolerance would refuse every real file. The last window carries the tail, so the film
   * does not cut the recording off at its final word.
   */
  tailSeconds?: number;
}): AyahWindowPlan {
  const { surahId, timings, audioDurationSeconds, maxSeconds } = input;
  const minSeconds = input.minSeconds ?? DEFAULT_MIN_SECONDS;

  if (!Number.isFinite(audioDurationSeconds) || audioDurationSeconds <= 0) {
    return { ok: false, reason: "the chapter recording has no measured length, so no window can be planned" };
  }
  if (!Number.isFinite(maxSeconds) || maxSeconds <= 0) {
    return { ok: false, reason: "no window ceiling was given" };
  }
  if (timings.length === 0) {
    return {
      ok: false,
      reason:
        "this chapter has no ayah timings, so it cannot be split: the recording is one file and its " +
        "ayah boundaries have not been measured. Estimating them from text length would cut a verse " +
        "in half, which this project does not do quietly",
    };
  }

  const ordered = [...timings].sort((a, b) => a.ayahNumber - b.ayahNumber);
  for (const [index, timing] of ordered.entries()) {
    if (timing.surahId !== surahId) {
      return { ok: false, reason: `a timing for surah ${timing.surahId} was passed to surah ${surahId}` };
    }
    if (timing.ayahNumber !== index + 1) {
      return {
        ok: false,
        reason:
          `the timings for surah ${surahId} skip ayah ${index + 1}: they must cover the chapter from ` +
          `ayah 1 without a gap, or a window would silently leave an ayah out`,
      };
    }
    if (!Number.isFinite(timing.startMs) || !Number.isFinite(timing.endMs) || timing.endMs <= timing.startMs) {
      return { ok: false, reason: `ayah ${surahId}:${timing.ayahNumber} has no usable start and end` };
    }
    if (index > 0 && timing.startMs < ordered[index - 1].endMs) {
      return {
        ok: false,
        reason: `the timing for ayah ${surahId}:${timing.ayahNumber} overlaps the ayah before it`,
      };
    }
  }

  const lastEnd = ordered[ordered.length - 1].endMs;
  const audioMs = audioDurationSeconds * 1000;
  const preambleMs = Math.max(0, (input.preambleSeconds ?? 0) * 1000);
  if (Math.abs(ordered[0].startMs - preambleMs) > DURATION_TOLERANCE_SECONDS * 1000) {
    return {
      ok: false,
      reason:
        `the first ayah starts ${(ordered[0].startMs / 1000).toFixed(1)}s into the file and the declared ` +
        `preamble is ${(preambleMs / 1000).toFixed(1)}s; the timings do not describe this recording`,
    };
  }
  const tailMs = Math.max(0, (input.tailSeconds ?? 0) * 1000);
  if (lastEnd > audioMs + DURATION_TOLERANCE_SECONDS * 1000 || audioMs - lastEnd > tailMs + DURATION_TOLERANCE_SECONDS * 1000) {
    return {
      ok: false,
      reason:
        `the timings end at ${(lastEnd / 1000).toFixed(1)}s but the recording runs ` +
        `${audioDurationSeconds.toFixed(1)}s; the timings do not describe this file`,
    };
  }

  const windows: QuranAyahWindow[] = [];
  let current: AyahTiming[] = [];
  const flush = () => {
    if (current.length === 0) return;
    // The first window carries the preamble: the basmala is part of what the reciter performs before
    // ayah 1, and a film that dropped it would start mid-recitation.
    const startMs = windows.length === 0 ? 0 : current[0].startMs;
    const endMs = current[current.length - 1].endMs;
    windows.push({
      ayahs: current,
      fromAyah: current[0].ayahNumber,
      toAyah: current[current.length - 1].ayahNumber,
      startMs,
      endMs,
      durationSeconds: Number(((endMs - startMs) / 1000).toFixed(3)),
    });
    current = [];
  };

  for (const timing of ordered) {
    const ayahSeconds = (timing.endMs - timing.startMs) / 1000;
    if (ayahSeconds > maxSeconds) {
      // The one case that must never be resolved by cutting: an ayah longer than a whole film.
      return {
        ok: false,
        reason:
          `ayah ${surahId}:${timing.ayahNumber} runs ${ayahSeconds.toFixed(1)}s, longer than the ` +
          `${maxSeconds.toFixed(1)}s a film may run. It cannot be split inside the ayah and it cannot ` +
          `be trimmed, so this chapter cannot be filmed at this ceiling`,
      };
    }
    const startMs = current.length > 0 ? current[0].startMs : timing.startMs;
    if (current.length > 0 && (timing.endMs - startMs) / 1000 > maxSeconds) {
      flush();
    }
    current.push(timing);
  }
  flush();

  for (const window of windows) {
    if (window.durationSeconds < minSeconds && windows.length > 1) {
      return {
        ok: false,
        reason:
          `ayahs ${surahId}:${window.fromAyah}-${window.toAyah} would make a ` +
          `${window.durationSeconds.toFixed(1)}s film, under the ${minSeconds}s floor. The windows need ` +
          `rebalancing rather than a shorter film`,
      };
    }
  }

  return { ok: true, windows };
}

/**
 * The card for a window: the ayahs it recites, not just the surah.
 *
 * Once a chapter is three films, «سورة البقرة» tells a viewer nothing about which part they are
 * watching. The range is what makes the film a film rather than a fragment.
 */
export function quranAyahWindowCardText(input: {
  surahNameAr: string;
  fromAyah: number;
  toAyah: number;
}): string {
  const digits = (value: number) => String(value).replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
  const from = digits(input.fromAyah);
  const to = digits(input.toAyah);
  return input.fromAyah === input.toAyah
    ? `سورة ${input.surahNameAr}، الآية ${from}`
    : `سورة ${input.surahNameAr}، الآيات ${from}-${to}`;
}

/**
 * Ayah timings we hold for the bundled recordings: none, and that is the fact the splitter is
 * built around rather than around a workaround.
 *
 * These files are chapter recordings. The app's other timing source - mp3quran's v4 Timing API,
 * used by the mushaf reader - is keyed to mp3quran's own files, so it describes different audio
 * and cannot be used here. So the boundaries below were measured from the files we play: forced
 * alignment of each recording against its own mushaf text, then the alignment gate, then the
 * planner. Each chapter here cleared all three, which is why it has an entry - a chapter that does
 * not clear them has none, and stays one whole film.
 *
 * Every boundary sits in the breath between two ayahs rather than on a word, because the aligner
 * drops words and a boundary at the last word it heard truncates the verse whenever the dropped
 * word is the last one. Ayah 1 starts at 0 in every chapter because the recording opens with the
 * basmala the reciter performs and the mushaf's first ayah carries.
 *
 * Re-measured with scripts/quran-ayah-timings-report.ts, which re-runs the gate and the planner
 * over a directory of aligner dumps and prints the entries plus every chapter it refused and why.
 */
/**
 * How long a run of ayahs actually lasts in the recording we play, from the timings the splitter cuts on.
 *
 * Null when this chapter has no timings, or the run runs past the last one: an unmeasured span is not a
 * zero-second span, and the caller must be able to tell the difference. The floor is judged on this
 * number, so a guessed one would move the gate.
 */
export function quranSpanSecondsFromTimings(
  timings: readonly AyahTiming[] | null | undefined,
  fromAyah: number,
  width: number,
): number | null {
  if (!timings || width < 1) return null;
  const first = timings.find((timing) => timing.ayahNumber === fromAyah);
  const last = timings.find((timing) => timing.ayahNumber === fromAyah + width - 1);
  if (!first || !last || !Number.isFinite(first.startMs) || !Number.isFinite(last.endMs)) return null;
  const seconds = (last.endMs - first.startMs) / 1000;
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

export const QURAN_AYAH_TIMINGS: ReadonlyMap<number, readonly AyahTiming[]> = new Map([
  [93, [
    { surahId: 93, ayahNumber: 1, startMs: 0, endMs: 10320 },
    { surahId: 93, ayahNumber: 2, startMs: 10320, endMs: 14300 },
    { surahId: 93, ayahNumber: 3, startMs: 14300, endMs: 21620 },
    { surahId: 93, ayahNumber: 4, startMs: 21620, endMs: 28290 },
    { surahId: 93, ayahNumber: 5, startMs: 28290, endMs: 35140 },
    { surahId: 93, ayahNumber: 6, startMs: 35140, endMs: 41980 },
    { surahId: 93, ayahNumber: 7, startMs: 41980, endMs: 50760 },
    { surahId: 93, ayahNumber: 8, startMs: 50760, endMs: 59200 },
    { surahId: 93, ayahNumber: 9, startMs: 59200, endMs: 66500 },
    { surahId: 93, ayahNumber: 10, startMs: 66500, endMs: 74290 },
    { surahId: 93, ayahNumber: 11, startMs: 74290, endMs: 80400 },
  ]],
  [95, [
    { surahId: 95, ayahNumber: 1, startMs: 0, endMs: 13020 },
    { surahId: 95, ayahNumber: 2, startMs: 13020, endMs: 18780 },
    { surahId: 95, ayahNumber: 3, startMs: 18780, endMs: 25010 },
    { surahId: 95, ayahNumber: 4, startMs: 25010, endMs: 37560 },
    { surahId: 95, ayahNumber: 5, startMs: 37560, endMs: 45990 },
    { surahId: 95, ayahNumber: 6, startMs: 45990, endMs: 59060 },
    { surahId: 95, ayahNumber: 7, startMs: 59060, endMs: 66160 },
    { surahId: 95, ayahNumber: 8, startMs: 66160, endMs: 73120 },
  ]],
  [99, [
    { surahId: 99, ayahNumber: 1, startMs: 0, endMs: 13390 },
    { surahId: 99, ayahNumber: 2, startMs: 13390, endMs: 19140 },
    { surahId: 99, ayahNumber: 3, startMs: 19140, endMs: 25020 },
    { surahId: 99, ayahNumber: 4, startMs: 25020, endMs: 32600 },
    { surahId: 99, ayahNumber: 5, startMs: 32600, endMs: 38930 },
    { surahId: 99, ayahNumber: 6, startMs: 38930, endMs: 50520 },
    { surahId: 99, ayahNumber: 7, startMs: 50520, endMs: 59390 },
    { surahId: 99, ayahNumber: 8, startMs: 59390, endMs: 66080 },
  ]],
  [100, [
    { surahId: 100, ayahNumber: 1, startMs: 0, endMs: 11980 },
    { surahId: 100, ayahNumber: 2, startMs: 11980, endMs: 16740 },
    { surahId: 100, ayahNumber: 3, startMs: 16740, endMs: 21120 },
    { surahId: 100, ayahNumber: 4, startMs: 21120, endMs: 25380 },
    { surahId: 100, ayahNumber: 5, startMs: 25380, endMs: 29820 },
    { surahId: 100, ayahNumber: 6, startMs: 29820, endMs: 38810 },
    { surahId: 100, ayahNumber: 7, startMs: 38810, endMs: 46590 },
    { surahId: 100, ayahNumber: 8, startMs: 46590, endMs: 53680 },
    { surahId: 100, ayahNumber: 9, startMs: 53680, endMs: 62110 },
    { surahId: 100, ayahNumber: 10, startMs: 62110, endMs: 67880 },
    { surahId: 100, ayahNumber: 11, startMs: 67880, endMs: 76240 },
  ]],
  [101, [
    { surahId: 101, ayahNumber: 1, startMs: 0, endMs: 11480 },
    { surahId: 101, ayahNumber: 2, startMs: 11480, endMs: 12880 },
    { surahId: 101, ayahNumber: 3, startMs: 12880, endMs: 20160 },
    { surahId: 101, ayahNumber: 4, startMs: 20160, endMs: 29340 },
    { surahId: 101, ayahNumber: 5, startMs: 29340, endMs: 38180 },
    { surahId: 101, ayahNumber: 6, startMs: 38180, endMs: 45460 },
    { surahId: 101, ayahNumber: 7, startMs: 45460, endMs: 50120 },
    { surahId: 101, ayahNumber: 8, startMs: 50120, endMs: 56580 },
    { surahId: 101, ayahNumber: 9, startMs: 56580, endMs: 61140 },
    { surahId: 101, ayahNumber: 10, startMs: 61140, endMs: 68480 },
    { surahId: 101, ayahNumber: 11, startMs: 68480, endMs: 71520 },
  ]],
  [102, [
    { surahId: 102, ayahNumber: 1, startMs: 0, endMs: 10040 },
    { surahId: 102, ayahNumber: 2, startMs: 10040, endMs: 14620 },
    { surahId: 102, ayahNumber: 3, startMs: 14620, endMs: 19700 },
    { surahId: 102, ayahNumber: 4, startMs: 19700, endMs: 26240 },
    { surahId: 102, ayahNumber: 5, startMs: 26240, endMs: 35110 },
    { surahId: 102, ayahNumber: 6, startMs: 35110, endMs: 39140 },
    { surahId: 102, ayahNumber: 7, startMs: 39140, endMs: 46860 },
    { surahId: 102, ayahNumber: 8, startMs: 46860, endMs: 56840 },
  ]],
  [104, [
    { surahId: 104, ayahNumber: 1, startMs: 0, endMs: 11540 },
    { surahId: 104, ayahNumber: 2, startMs: 11540, endMs: 18180 },
    { surahId: 104, ayahNumber: 3, startMs: 18180, endMs: 25660 },
    { surahId: 104, ayahNumber: 4, startMs: 25660, endMs: 32060 },
    { surahId: 104, ayahNumber: 5, startMs: 32060, endMs: 38520 },
    { surahId: 104, ayahNumber: 6, startMs: 38520, endMs: 43800 },
    { surahId: 104, ayahNumber: 7, startMs: 43800, endMs: 50210 },
    { surahId: 104, ayahNumber: 8, startMs: 50210, endMs: 55800 },
    { surahId: 104, ayahNumber: 9, startMs: 55800, endMs: 60640 },
  ]],
  [105, [
    { surahId: 105, ayahNumber: 1, startMs: 0, endMs: 15480 },
    { surahId: 105, ayahNumber: 2, startMs: 15480, endMs: 22840 },
    { surahId: 105, ayahNumber: 3, startMs: 22840, endMs: 30800 },
    { surahId: 105, ayahNumber: 4, startMs: 30800, endMs: 39880 },
    { surahId: 105, ayahNumber: 5, startMs: 39880, endMs: 45320 },
  ]],
  [106, [
    { surahId: 106, ayahNumber: 1, startMs: 0, endMs: 11190 },
    { surahId: 106, ayahNumber: 2, startMs: 11190, endMs: 20370 },
    { surahId: 106, ayahNumber: 3, startMs: 20370, endMs: 26500 },
    { surahId: 106, ayahNumber: 4, startMs: 26500, endMs: 37660 },
  ]],
  [110, [
    { surahId: 110, ayahNumber: 1, startMs: 0, endMs: 15760 },
    { surahId: 110, ayahNumber: 2, startMs: 15760, endMs: 26730 },
    { surahId: 110, ayahNumber: 3, startMs: 26730, endMs: 39440 },
  ]],
  [111, [
    { surahId: 111, ayahNumber: 1, startMs: 0, endMs: 13910 },
    { surahId: 111, ayahNumber: 2, startMs: 13910, endMs: 22900 },
    { surahId: 111, ayahNumber: 3, startMs: 22900, endMs: 29400 },
    { surahId: 111, ayahNumber: 4, startMs: 29400, endMs: 34860 },
    { surahId: 111, ayahNumber: 5, startMs: 34860, endMs: 39760 },
  ]],
  [112, [
    { surahId: 112, ayahNumber: 1, startMs: 0, endMs: 10870 },
    { surahId: 112, ayahNumber: 2, startMs: 10870, endMs: 14510 },
    { surahId: 112, ayahNumber: 3, startMs: 14510, endMs: 19120 },
    { surahId: 112, ayahNumber: 4, startMs: 19120, endMs: 24180 },
  ]],
  [113, [
    { surahId: 113, ayahNumber: 1, startMs: 0, endMs: 11900 },
    { surahId: 113, ayahNumber: 2, startMs: 11900, endMs: 17200 },
    { surahId: 113, ayahNumber: 3, startMs: 17200, endMs: 23260 },
    { surahId: 113, ayahNumber: 4, startMs: 23260, endMs: 30600 },
    { surahId: 113, ayahNumber: 5, startMs: 30600, endMs: 37100 },
  ]],
  [114, [
    { surahId: 114, ayahNumber: 1, startMs: 0, endMs: 12070 },
    { surahId: 114, ayahNumber: 2, startMs: 12070, endMs: 16560 },
    { surahId: 114, ayahNumber: 3, startMs: 16560, endMs: 20940 },
    { surahId: 114, ayahNumber: 4, startMs: 20940, endMs: 28080 },
    { surahId: 114, ayahNumber: 5, startMs: 28080, endMs: 36620 },
    { surahId: 114, ayahNumber: 6, startMs: 36620, endMs: 42200 },
  ]],
]);

/**
 * How much recording follows the last ayah in each file, in seconds, with half a second of margin.
 *
 * The planner refuses timings that do not describe the file, and measured word boundaries never
 * reach the end of the file - a reciter breathes after the last ayah. Declaring the tail is what
 * lets a real recording through instead of being refused as a mismatch.
 */
export const QURAN_AYAH_TIMING_TAIL_SECONDS: ReadonlyMap<number, number> = new Map([
  [93, 2.02],
  [95, 2.58],
  [99, 5.68],
  [100, 2.75],
  [101, 2.35],
  [102, 1.99],
  [104, 1.30],
  [105, 2.56],
  [106, 2.15],
  [110, 2.28],
  [111, 3.79],
  [112, 1.26],
  [113, 1.64],
  [114, 1.61],
]);
