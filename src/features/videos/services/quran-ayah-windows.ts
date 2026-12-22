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
  }

  /**
   * How long a film would run from ayah `from` to ayah `to`, in seconds.
   *
   * The first window carries the preamble: the basmala is part of what the reciter performs before
   * ayah 1, and a film that dropped it would start mid-recitation.
   */
  const windowSeconds = (from: number, to: number) =>
    (ordered[to].endMs - (from === 0 ? 0 : ordered[from].startMs)) / 1000;

  const windows: QuranAyahWindow[] = [];
  const build = (from: number, to: number) => {
    const ayahs = ordered.slice(from, to + 1);
    const startMs = from === 0 ? 0 : ayahs[0].startMs;
    const endMs = ayahs[ayahs.length - 1].endMs;
    windows.push({
      ayahs,
      fromAyah: ayahs[0].ayahNumber,
      toAyah: ayahs[ayahs.length - 1].ayahNumber,
      startMs,
      endMs,
      durationSeconds: Number(((endMs - startMs) / 1000).toFixed(3)),
    });
  };

  const totalSeconds = windowSeconds(0, ordered.length - 1);
  if (totalSeconds <= maxSeconds) {
    // One film, and the floor does not apply to it: a chapter that fits in a single film has nothing
    // to rebalance against, and refusing it would leave the chapter unfilmable rather than short.
    build(0, ordered.length - 1);
    return { ok: true, windows };
  }

  // Fewest films whose every window clears the floor and the ceiling, found as a partition of the
  // ayahs rather than as a greedy fill that is checked afterwards.
  //
  // The greedy version is what produced the refusals this replaced: filling each film to the ceiling
  // leaves the last ayahs of a chapter alone, so a chapter of 149 seconds planned as 118 + 31 and the
  // 31 was refused for being under a 60-second floor even though 74 + 75 was right there. The fix is
  // not a better check after the fact; it is that a partition with a short window is unreachable, so
  // this function cannot return one. When no such partition exists the chapter is refused by name.
  const count = ordered.length;
  const films = new Array<number>(count + 1).fill(Number.POSITIVE_INFINITY);
  films[count] = 0;
  for (let from = count - 1; from >= 0; from -= 1) {
    for (let to = from; to < count; to += 1) {
      const seconds = windowSeconds(from, to);
      if (seconds > maxSeconds) break;
      if (seconds < minSeconds) continue;
      if (films[to + 1] + 1 < films[from]) films[from] = films[to + 1] + 1;
    }
  }

  if (!Number.isFinite(films[0])) {
    return {
      ok: false,
      reason:
        `the chapter runs ${totalSeconds.toFixed(1)}s of ayahs, and at a ${minSeconds}s floor and a ` +
        `${maxSeconds.toFixed(1)}s ceiling no split of its ${count} ayahs gives every film a length ` +
        `between the two. The boundaries need hand measurement rather than a shorter film`,
    };
  }

  let from = 0;
  for (let remaining = films[0]; remaining > 0; remaining -= 1) {
    let chosen = -1;
    // The latest end that still leaves the rest of the chapter planable: early films fill first, and
    // the reachability table guarantees the remainder can still clear the floor.
    for (let to = from; to < count; to += 1) {
      const seconds = windowSeconds(from, to);
      if (seconds > maxSeconds) break;
      if (seconds < minSeconds) continue;
      if (films[to + 1] === remaining - 1) chosen = to;
    }
    if (chosen < 0) {
      return { ok: false, reason: `the windows for surah ${surahId} could not be rebuilt from the plan` };
    }
    build(from, chosen);
    from = chosen + 1;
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
  [1, [
    { surahId: 1, ayahNumber: 1, startMs: 0, endMs: 13090 },
    { surahId: 1, ayahNumber: 2, startMs: 13090, endMs: 19720 },
    { surahId: 1, ayahNumber: 3, startMs: 19720, endMs: 24230 },
    { surahId: 1, ayahNumber: 4, startMs: 24230, endMs: 28880 },
    { surahId: 1, ayahNumber: 5, startMs: 28880, endMs: 36130 },
    { surahId: 1, ayahNumber: 6, startMs: 36130, endMs: 42660 },
    { surahId: 1, ayahNumber: 7, startMs: 42660, endMs: 56840 },
  ]],
  [62, [
    { surahId: 62, ayahNumber: 1, startMs: 0, endMs: 21310 },
    { surahId: 62, ayahNumber: 2, startMs: 21310, endMs: 58680 },
    { surahId: 62, ayahNumber: 3, startMs: 58680, endMs: 71730 },
    { surahId: 62, ayahNumber: 4, startMs: 71730, endMs: 87350 },
    { surahId: 62, ayahNumber: 5, startMs: 87350, endMs: 121080 },
    { surahId: 62, ayahNumber: 6, startMs: 121080, endMs: 150000 },
    { surahId: 62, ayahNumber: 7, startMs: 150000, endMs: 170450 },
    { surahId: 62, ayahNumber: 8, startMs: 170450, endMs: 198380 },
    { surahId: 62, ayahNumber: 9, startMs: 198380, endMs: 231890 },
    { surahId: 62, ayahNumber: 10, startMs: 231890, endMs: 252670 },
    { surahId: 62, ayahNumber: 11, startMs: 252670, endMs: 282820 },
  ]],
  [63, [
    { surahId: 63, ayahNumber: 1, startMs: 0, endMs: 34090 },
    { surahId: 63, ayahNumber: 2, startMs: 34090, endMs: 56900 },
    { surahId: 63, ayahNumber: 3, startMs: 56900, endMs: 71990 },
    { surahId: 63, ayahNumber: 4, startMs: 71990, endMs: 106840 },
    { surahId: 63, ayahNumber: 5, startMs: 106840, endMs: 126740 },
    { surahId: 63, ayahNumber: 6, startMs: 126740, endMs: 149200 },
    { surahId: 63, ayahNumber: 7, startMs: 149200, endMs: 179600 },
    { surahId: 63, ayahNumber: 8, startMs: 179600, endMs: 207500 },
    { surahId: 63, ayahNumber: 9, startMs: 207500, endMs: 235960 },
    { surahId: 63, ayahNumber: 10, startMs: 235960, endMs: 274480 },
    { surahId: 63, ayahNumber: 11, startMs: 274480, endMs: 291360 },
  ]],
  [75, [
    { surahId: 75, ayahNumber: 1, startMs: 0, endMs: 14940 },
    { surahId: 75, ayahNumber: 2, startMs: 14940, endMs: 23670 },
    { surahId: 75, ayahNumber: 3, startMs: 23670, endMs: 32080 },
    { surahId: 75, ayahNumber: 4, startMs: 32080, endMs: 42680 },
    { surahId: 75, ayahNumber: 5, startMs: 42680, endMs: 51100 },
    { surahId: 75, ayahNumber: 6, startMs: 51100, endMs: 57580 },
    { surahId: 75, ayahNumber: 7, startMs: 57580, endMs: 62360 },
    { surahId: 75, ayahNumber: 8, startMs: 62360, endMs: 65000 },
    { surahId: 75, ayahNumber: 9, startMs: 65000, endMs: 69580 },
    { surahId: 75, ayahNumber: 10, startMs: 69580, endMs: 77360 },
    { surahId: 75, ayahNumber: 11, startMs: 77360, endMs: 81660 },
    { surahId: 75, ayahNumber: 12, startMs: 81660, endMs: 88560 },
    { surahId: 75, ayahNumber: 13, startMs: 88560, endMs: 99020 },
    { surahId: 75, ayahNumber: 14, startMs: 99020, endMs: 108360 },
    { surahId: 75, ayahNumber: 15, startMs: 108360, endMs: 113480 },
    { surahId: 75, ayahNumber: 16, startMs: 113480, endMs: 121040 },
    { surahId: 75, ayahNumber: 17, startMs: 121040, endMs: 128140 },
    { surahId: 75, ayahNumber: 18, startMs: 128140, endMs: 135820 },
    { surahId: 75, ayahNumber: 19, startMs: 135820, endMs: 141500 },
    { surahId: 75, ayahNumber: 20, startMs: 141500, endMs: 148040 },
    { surahId: 75, ayahNumber: 21, startMs: 148040, endMs: 152760 },
    { surahId: 75, ayahNumber: 22, startMs: 152760, endMs: 159700 },
    { surahId: 75, ayahNumber: 23, startMs: 159700, endMs: 164460 },
    { surahId: 75, ayahNumber: 24, startMs: 164460, endMs: 171540 },
    { surahId: 75, ayahNumber: 25, startMs: 171540, endMs: 178640 },
    { surahId: 75, ayahNumber: 26, startMs: 178640, endMs: 186360 },
    { surahId: 75, ayahNumber: 27, startMs: 186360, endMs: 192580 },
    { surahId: 75, ayahNumber: 28, startMs: 192580, endMs: 200020 },
    { surahId: 75, ayahNumber: 29, startMs: 200020, endMs: 206170 },
    { surahId: 75, ayahNumber: 30, startMs: 206170, endMs: 213740 },
    { surahId: 75, ayahNumber: 31, startMs: 213740, endMs: 218220 },
    { surahId: 75, ayahNumber: 32, startMs: 218220, endMs: 224700 },
    { surahId: 75, ayahNumber: 33, startMs: 224700, endMs: 233160 },
    { surahId: 75, ayahNumber: 34, startMs: 233160, endMs: 238120 },
    { surahId: 75, ayahNumber: 35, startMs: 238120, endMs: 244290 },
    { surahId: 75, ayahNumber: 36, startMs: 244290, endMs: 252460 },
    { surahId: 75, ayahNumber: 37, startMs: 252460, endMs: 258620 },
    { surahId: 75, ayahNumber: 38, startMs: 258620, endMs: 268700 },
    { surahId: 75, ayahNumber: 39, startMs: 268700, endMs: 278330 },
    { surahId: 75, ayahNumber: 40, startMs: 278330, endMs: 289080 },
  ]],
  [80, [
    { surahId: 80, ayahNumber: 1, startMs: 0, endMs: 9320 },
    { surahId: 80, ayahNumber: 2, startMs: 9320, endMs: 14800 },
    { surahId: 80, ayahNumber: 3, startMs: 14800, endMs: 21220 },
    { surahId: 80, ayahNumber: 4, startMs: 21220, endMs: 27170 },
    { surahId: 80, ayahNumber: 5, startMs: 27170, endMs: 31120 },
    { surahId: 80, ayahNumber: 6, startMs: 31120, endMs: 35920 },
    { surahId: 80, ayahNumber: 7, startMs: 35920, endMs: 40760 },
    { surahId: 80, ayahNumber: 8, startMs: 40760, endMs: 49440 },
    { surahId: 80, ayahNumber: 9, startMs: 49440, endMs: 51740 },
    { surahId: 80, ayahNumber: 10, startMs: 51740, endMs: 56500 },
    { surahId: 80, ayahNumber: 11, startMs: 56500, endMs: 62480 },
    { surahId: 80, ayahNumber: 12, startMs: 62480, endMs: 68100 },
    { surahId: 80, ayahNumber: 13, startMs: 68100, endMs: 72440 },
    { surahId: 80, ayahNumber: 14, startMs: 72440, endMs: 77160 },
    { surahId: 80, ayahNumber: 15, startMs: 77160, endMs: 80320 },
    { surahId: 80, ayahNumber: 16, startMs: 80320, endMs: 83880 },
    { surahId: 80, ayahNumber: 17, startMs: 83880, endMs: 90600 },
    { surahId: 80, ayahNumber: 18, startMs: 90600, endMs: 95220 },
    { surahId: 80, ayahNumber: 19, startMs: 95220, endMs: 101260 },
    { surahId: 80, ayahNumber: 20, startMs: 101260, endMs: 106880 },
    { surahId: 80, ayahNumber: 21, startMs: 106880, endMs: 111640 },
    { surahId: 80, ayahNumber: 22, startMs: 111640, endMs: 119280 },
    { surahId: 80, ayahNumber: 23, startMs: 119280, endMs: 127860 },
    { surahId: 80, ayahNumber: 24, startMs: 127860, endMs: 134500 },
    { surahId: 80, ayahNumber: 25, startMs: 134500, endMs: 140700 },
    { surahId: 80, ayahNumber: 26, startMs: 140700, endMs: 146500 },
    { surahId: 80, ayahNumber: 27, startMs: 146500, endMs: 152180 },
    { surahId: 80, ayahNumber: 28, startMs: 152180, endMs: 159540 },
    { surahId: 80, ayahNumber: 29, startMs: 159540, endMs: 163420 },
    { surahId: 80, ayahNumber: 30, startMs: 163420, endMs: 169240 },
    { surahId: 80, ayahNumber: 31, startMs: 169240, endMs: 175080 },
    { surahId: 80, ayahNumber: 32, startMs: 175080, endMs: 180570 },
    { surahId: 80, ayahNumber: 33, startMs: 180570, endMs: 189060 },
    { surahId: 80, ayahNumber: 34, startMs: 189060, endMs: 195360 },
    { surahId: 80, ayahNumber: 35, startMs: 195360, endMs: 199910 },
    { surahId: 80, ayahNumber: 36, startMs: 199910, endMs: 203940 },
    { surahId: 80, ayahNumber: 37, startMs: 203940, endMs: 215320 },
    { surahId: 80, ayahNumber: 38, startMs: 215320, endMs: 220300 },
    { surahId: 80, ayahNumber: 39, startMs: 220300, endMs: 226780 },
    { surahId: 80, ayahNumber: 40, startMs: 226780, endMs: 234680 },
    { surahId: 80, ayahNumber: 41, startMs: 234680, endMs: 237820 },
    { surahId: 80, ayahNumber: 42, startMs: 237820, endMs: 244700 },
  ]],
  [81, [
    { surahId: 81, ayahNumber: 1, startMs: 0, endMs: 10200 },
    { surahId: 81, ayahNumber: 2, startMs: 10200, endMs: 15600 },
    { surahId: 81, ayahNumber: 3, startMs: 15600, endMs: 20940 },
    { surahId: 81, ayahNumber: 4, startMs: 20940, endMs: 25060 },
    { surahId: 81, ayahNumber: 5, startMs: 25060, endMs: 29740 },
    { surahId: 81, ayahNumber: 6, startMs: 29740, endMs: 34820 },
    { surahId: 81, ayahNumber: 7, startMs: 34820, endMs: 40900 },
    { surahId: 81, ayahNumber: 8, startMs: 40900, endMs: 46680 },
    { surahId: 81, ayahNumber: 9, startMs: 46680, endMs: 52570 },
    { surahId: 81, ayahNumber: 10, startMs: 52570, endMs: 56500 },
    { surahId: 81, ayahNumber: 11, startMs: 56500, endMs: 62520 },
    { surahId: 81, ayahNumber: 12, startMs: 62520, endMs: 67140 },
    { surahId: 81, ayahNumber: 13, startMs: 67140, endMs: 73720 },
    { surahId: 81, ayahNumber: 14, startMs: 73720, endMs: 80300 },
    { surahId: 81, ayahNumber: 15, startMs: 80300, endMs: 87780 },
    { surahId: 81, ayahNumber: 16, startMs: 87780, endMs: 93420 },
    { surahId: 81, ayahNumber: 17, startMs: 93420, endMs: 97160 },
    { surahId: 81, ayahNumber: 18, startMs: 97160, endMs: 102270 },
    { surahId: 81, ayahNumber: 19, startMs: 102270, endMs: 110160 },
    { surahId: 81, ayahNumber: 20, startMs: 110160, endMs: 118270 },
    { surahId: 81, ayahNumber: 21, startMs: 118270, endMs: 125370 },
    { surahId: 81, ayahNumber: 22, startMs: 125370, endMs: 132140 },
    { surahId: 81, ayahNumber: 23, startMs: 132140, endMs: 139580 },
    { surahId: 81, ayahNumber: 24, startMs: 139580, endMs: 147000 },
    { surahId: 81, ayahNumber: 25, startMs: 147000, endMs: 154640 },
    { surahId: 81, ayahNumber: 26, startMs: 154640, endMs: 159700 },
    { surahId: 81, ayahNumber: 27, startMs: 159700, endMs: 167170 },
    { surahId: 81, ayahNumber: 28, startMs: 167170, endMs: 176380 },
    { surahId: 81, ayahNumber: 29, startMs: 176380, endMs: 193280 },
  ]],
  [82, [
    { surahId: 82, ayahNumber: 1, startMs: 0, endMs: 12940 },
    { surahId: 82, ayahNumber: 2, startMs: 12940, endMs: 15900 },
    { surahId: 82, ayahNumber: 3, startMs: 15900, endMs: 23430 },
    { surahId: 82, ayahNumber: 4, startMs: 23430, endMs: 27890 },
    { surahId: 82, ayahNumber: 5, startMs: 27890, endMs: 35140 },
    { surahId: 82, ayahNumber: 6, startMs: 35140, endMs: 46550 },
    { surahId: 82, ayahNumber: 7, startMs: 46550, endMs: 51800 },
    { surahId: 82, ayahNumber: 8, startMs: 51800, endMs: 62460 },
    { surahId: 82, ayahNumber: 9, startMs: 62460, endMs: 69850 },
    { surahId: 82, ayahNumber: 10, startMs: 69850, endMs: 76120 },
    { surahId: 82, ayahNumber: 11, startMs: 76120, endMs: 81630 },
    { surahId: 82, ayahNumber: 12, startMs: 81630, endMs: 87970 },
    { surahId: 82, ayahNumber: 13, startMs: 87970, endMs: 92760 },
    { surahId: 82, ayahNumber: 14, startMs: 92760, endMs: 102040 },
    { surahId: 82, ayahNumber: 15, startMs: 102040, endMs: 107860 },
    { surahId: 82, ayahNumber: 16, startMs: 107860, endMs: 115910 },
    { surahId: 82, ayahNumber: 17, startMs: 115910, endMs: 123280 },
    { surahId: 82, ayahNumber: 18, startMs: 123280, endMs: 132220 },
    { surahId: 82, ayahNumber: 19, startMs: 132220, endMs: 144760 },
  ]],
  [84, [
    { surahId: 84, ayahNumber: 1, startMs: 0, endMs: 12000 },
    { surahId: 84, ayahNumber: 2, startMs: 12000, endMs: 19940 },
    { surahId: 84, ayahNumber: 3, startMs: 19940, endMs: 24240 },
    { surahId: 84, ayahNumber: 4, startMs: 24240, endMs: 31160 },
    { surahId: 84, ayahNumber: 5, startMs: 31160, endMs: 36650 },
    { surahId: 84, ayahNumber: 6, startMs: 36650, endMs: 52920 },
    { surahId: 84, ayahNumber: 7, startMs: 52920, endMs: 60850 },
    { surahId: 84, ayahNumber: 8, startMs: 60850, endMs: 68440 },
    { surahId: 84, ayahNumber: 9, startMs: 68440, endMs: 76910 },
    { surahId: 84, ayahNumber: 10, startMs: 76910, endMs: 86500 },
    { surahId: 84, ayahNumber: 11, startMs: 86500, endMs: 92200 },
    { surahId: 84, ayahNumber: 12, startMs: 92200, endMs: 96880 },
    { surahId: 84, ayahNumber: 13, startMs: 96880, endMs: 106000 },
    { surahId: 84, ayahNumber: 14, startMs: 106000, endMs: 115150 },
    { surahId: 84, ayahNumber: 15, startMs: 115150, endMs: 124080 },
    { surahId: 84, ayahNumber: 16, startMs: 124080, endMs: 130640 },
    { surahId: 84, ayahNumber: 17, startMs: 130640, endMs: 136090 },
    { surahId: 84, ayahNumber: 18, startMs: 136090, endMs: 140920 },
    { surahId: 84, ayahNumber: 19, startMs: 140920, endMs: 147440 },
    { surahId: 84, ayahNumber: 20, startMs: 147440, endMs: 154110 },
    { surahId: 84, ayahNumber: 21, startMs: 154110, endMs: 163080 },
    { surahId: 84, ayahNumber: 22, startMs: 163080, endMs: 170580 },
    { surahId: 84, ayahNumber: 23, startMs: 170580, endMs: 179010 },
    { surahId: 84, ayahNumber: 24, startMs: 179010, endMs: 186350 },
    { surahId: 84, ayahNumber: 25, startMs: 186350, endMs: 197940 },
  ]],
  [85, [
    { surahId: 85, ayahNumber: 1, startMs: 0, endMs: 12110 },
    { surahId: 85, ayahNumber: 2, startMs: 12110, endMs: 15980 },
    { surahId: 85, ayahNumber: 3, startMs: 15980, endMs: 21370 },
    { surahId: 85, ayahNumber: 4, startMs: 21370, endMs: 27200 },
    { surahId: 85, ayahNumber: 5, startMs: 27200, endMs: 31860 },
    { surahId: 85, ayahNumber: 6, startMs: 31860, endMs: 37020 },
    { surahId: 85, ayahNumber: 7, startMs: 37020, endMs: 45330 },
    { surahId: 85, ayahNumber: 8, startMs: 45330, endMs: 58210 },
    { surahId: 85, ayahNumber: 9, startMs: 58210, endMs: 71580 },
    { surahId: 85, ayahNumber: 10, startMs: 71580, endMs: 90540 },
    { surahId: 85, ayahNumber: 11, startMs: 90540, endMs: 110100 },
    { surahId: 85, ayahNumber: 12, startMs: 110100, endMs: 116160 },
    { surahId: 85, ayahNumber: 13, startMs: 116160, endMs: 122320 },
    { surahId: 85, ayahNumber: 14, startMs: 122320, endMs: 127160 },
    { surahId: 85, ayahNumber: 15, startMs: 127160, endMs: 131560 },
    { surahId: 85, ayahNumber: 16, startMs: 131560, endMs: 136930 },
    { surahId: 85, ayahNumber: 17, startMs: 136930, endMs: 142020 },
    { surahId: 85, ayahNumber: 18, startMs: 142020, endMs: 146520 },
    { surahId: 85, ayahNumber: 19, startMs: 146520, endMs: 152760 },
    { surahId: 85, ayahNumber: 20, startMs: 152760, endMs: 161440 },
    { surahId: 85, ayahNumber: 21, startMs: 161440, endMs: 167300 },
    { surahId: 85, ayahNumber: 22, startMs: 167300, endMs: 172580 },
  ]],
  [86, [
    { surahId: 86, ayahNumber: 1, startMs: 0, endMs: 12250 },
    { surahId: 86, ayahNumber: 2, startMs: 12250, endMs: 18400 },
    { surahId: 86, ayahNumber: 3, startMs: 18400, endMs: 22320 },
    { surahId: 86, ayahNumber: 4, startMs: 22320, endMs: 32270 },
    { surahId: 86, ayahNumber: 5, startMs: 32270, endMs: 39860 },
    { surahId: 86, ayahNumber: 6, startMs: 39860, endMs: 48280 },
    { surahId: 86, ayahNumber: 7, startMs: 48280, endMs: 57650 },
    { surahId: 86, ayahNumber: 8, startMs: 57650, endMs: 63900 },
    { surahId: 86, ayahNumber: 9, startMs: 63900, endMs: 69980 },
    { surahId: 86, ayahNumber: 10, startMs: 69980, endMs: 78530 },
    { surahId: 86, ayahNumber: 11, startMs: 78530, endMs: 83420 },
    { surahId: 86, ayahNumber: 12, startMs: 83420, endMs: 88530 },
    { surahId: 86, ayahNumber: 13, startMs: 88530, endMs: 93680 },
    { surahId: 86, ayahNumber: 14, startMs: 93680, endMs: 98960 },
    { surahId: 86, ayahNumber: 15, startMs: 98960, endMs: 104850 },
    { surahId: 86, ayahNumber: 16, startMs: 104850, endMs: 108810 },
    { surahId: 86, ayahNumber: 17, startMs: 108810, endMs: 115260 },
  ]],
  [87, [
    { surahId: 87, ayahNumber: 1, startMs: 0, endMs: 11360 },
    { surahId: 87, ayahNumber: 2, startMs: 11360, endMs: 16180 },
    { surahId: 87, ayahNumber: 3, startMs: 16180, endMs: 21340 },
    { surahId: 87, ayahNumber: 4, startMs: 21340, endMs: 27060 },
    { surahId: 87, ayahNumber: 5, startMs: 27060, endMs: 33260 },
    { surahId: 87, ayahNumber: 6, startMs: 33260, endMs: 39000 },
    { surahId: 87, ayahNumber: 7, startMs: 39000, endMs: 52420 },
    { surahId: 87, ayahNumber: 8, startMs: 52420, endMs: 57180 },
    { surahId: 87, ayahNumber: 9, startMs: 57180, endMs: 64340 },
    { surahId: 87, ayahNumber: 10, startMs: 64340, endMs: 70470 },
    { surahId: 87, ayahNumber: 11, startMs: 70470, endMs: 74840 },
    { surahId: 87, ayahNumber: 12, startMs: 74840, endMs: 81740 },
    { surahId: 87, ayahNumber: 13, startMs: 81740, endMs: 87940 },
    { surahId: 87, ayahNumber: 14, startMs: 87940, endMs: 93880 },
    { surahId: 87, ayahNumber: 15, startMs: 93880, endMs: 100000 },
    { surahId: 87, ayahNumber: 16, startMs: 100000, endMs: 106720 },
    { surahId: 87, ayahNumber: 17, startMs: 106720, endMs: 112800 },
    { surahId: 87, ayahNumber: 18, startMs: 112800, endMs: 119120 },
    { surahId: 87, ayahNumber: 19, startMs: 119120, endMs: 124200 },
  ]],
  [88, [
    { surahId: 88, ayahNumber: 1, startMs: 0, endMs: 11700 },
    { surahId: 88, ayahNumber: 2, startMs: 11700, endMs: 17460 },
    { surahId: 88, ayahNumber: 3, startMs: 17460, endMs: 22140 },
    { surahId: 88, ayahNumber: 4, startMs: 22140, endMs: 26640 },
    { surahId: 88, ayahNumber: 5, startMs: 26640, endMs: 31380 },
    { surahId: 88, ayahNumber: 6, startMs: 31380, endMs: 39480 },
    { surahId: 88, ayahNumber: 7, startMs: 39480, endMs: 46260 },
    { surahId: 88, ayahNumber: 8, startMs: 46260, endMs: 52900 },
    { surahId: 88, ayahNumber: 9, startMs: 52900, endMs: 56560 },
    { surahId: 88, ayahNumber: 10, startMs: 56560, endMs: 62240 },
    { surahId: 88, ayahNumber: 11, startMs: 62240, endMs: 66460 },
    { surahId: 88, ayahNumber: 12, startMs: 66460, endMs: 71500 },
    { surahId: 88, ayahNumber: 13, startMs: 71500, endMs: 78090 },
    { surahId: 88, ayahNumber: 14, startMs: 78090, endMs: 82320 },
    { surahId: 88, ayahNumber: 15, startMs: 82320, endMs: 86900 },
    { surahId: 88, ayahNumber: 16, startMs: 86900, endMs: 91500 },
    { surahId: 88, ayahNumber: 17, startMs: 91500, endMs: 98800 },
    { surahId: 88, ayahNumber: 18, startMs: 98800, endMs: 105560 },
    { surahId: 88, ayahNumber: 19, startMs: 105560, endMs: 110860 },
    { surahId: 88, ayahNumber: 20, startMs: 110860, endMs: 116200 },
    { surahId: 88, ayahNumber: 21, startMs: 116200, endMs: 123880 },
    { surahId: 88, ayahNumber: 22, startMs: 123880, endMs: 129300 },
    { surahId: 88, ayahNumber: 23, startMs: 129300, endMs: 135900 },
    { surahId: 88, ayahNumber: 24, startMs: 135900, endMs: 141840 },
    { surahId: 88, ayahNumber: 25, startMs: 141840, endMs: 149060 },
    { surahId: 88, ayahNumber: 26, startMs: 149060, endMs: 155980 },
  ]],
  [89, [
    { surahId: 89, ayahNumber: 1, startMs: 0, endMs: 8960 },
    { surahId: 89, ayahNumber: 2, startMs: 8960, endMs: 12500 },
    { surahId: 89, ayahNumber: 3, startMs: 12500, endMs: 16300 },
    { surahId: 89, ayahNumber: 4, startMs: 16300, endMs: 20430 },
    { surahId: 89, ayahNumber: 5, startMs: 20430, endMs: 25940 },
    { surahId: 89, ayahNumber: 6, startMs: 25940, endMs: 32240 },
    { surahId: 89, ayahNumber: 7, startMs: 32240, endMs: 37160 },
    { surahId: 89, ayahNumber: 8, startMs: 37160, endMs: 45520 },
    { surahId: 89, ayahNumber: 9, startMs: 45520, endMs: 52000 },
    { surahId: 89, ayahNumber: 10, startMs: 52000, endMs: 57080 },
    { surahId: 89, ayahNumber: 11, startMs: 57080, endMs: 63280 },
    { surahId: 89, ayahNumber: 12, startMs: 63280, endMs: 68340 },
    { surahId: 89, ayahNumber: 13, startMs: 68340, endMs: 75700 },
    { surahId: 89, ayahNumber: 14, startMs: 75700, endMs: 83120 },
    { surahId: 89, ayahNumber: 15, startMs: 83120, endMs: 101090 },
    { surahId: 89, ayahNumber: 16, startMs: 101090, endMs: 112340 },
    { surahId: 89, ayahNumber: 17, startMs: 112340, endMs: 122240 },
    { surahId: 89, ayahNumber: 18, startMs: 122240, endMs: 133660 },
    { surahId: 89, ayahNumber: 19, startMs: 133660, endMs: 141290 },
    { surahId: 89, ayahNumber: 20, startMs: 141290, endMs: 146740 },
    { surahId: 89, ayahNumber: 21, startMs: 146740, endMs: 159840 },
    { surahId: 89, ayahNumber: 22, startMs: 159840, endMs: 169000 },
    { surahId: 89, ayahNumber: 23, startMs: 169000, endMs: 185340 },
    { surahId: 89, ayahNumber: 24, startMs: 185340, endMs: 193960 },
    { surahId: 89, ayahNumber: 25, startMs: 193960, endMs: 201980 },
    { surahId: 89, ayahNumber: 26, startMs: 201980, endMs: 208900 },
    { surahId: 89, ayahNumber: 27, startMs: 208900, endMs: 219160 },
    { surahId: 89, ayahNumber: 28, startMs: 219160, endMs: 228180 },
    { surahId: 89, ayahNumber: 29, startMs: 228180, endMs: 232940 },
    { surahId: 89, ayahNumber: 30, startMs: 232940, endMs: 238080 },
  ]],
  [90, [
    { surahId: 90, ayahNumber: 1, startMs: 0, endMs: 14460 },
    { surahId: 90, ayahNumber: 2, startMs: 14460, endMs: 21860 },
    { surahId: 90, ayahNumber: 3, startMs: 21860, endMs: 26710 },
    { surahId: 90, ayahNumber: 4, startMs: 26710, endMs: 33750 },
    { surahId: 90, ayahNumber: 5, startMs: 33750, endMs: 41440 },
    { surahId: 90, ayahNumber: 6, startMs: 41440, endMs: 47600 },
    { surahId: 90, ayahNumber: 7, startMs: 47600, endMs: 54440 },
    { surahId: 90, ayahNumber: 8, startMs: 54440, endMs: 61060 },
    { surahId: 90, ayahNumber: 9, startMs: 61060, endMs: 68030 },
    { surahId: 90, ayahNumber: 10, startMs: 68030, endMs: 74890 },
    { surahId: 90, ayahNumber: 11, startMs: 74890, endMs: 80200 },
    { surahId: 90, ayahNumber: 12, startMs: 80200, endMs: 86160 },
    { surahId: 90, ayahNumber: 13, startMs: 86160, endMs: 89760 },
    { surahId: 90, ayahNumber: 14, startMs: 89760, endMs: 97520 },
    { surahId: 90, ayahNumber: 15, startMs: 97520, endMs: 103200 },
    { surahId: 90, ayahNumber: 16, startMs: 103200, endMs: 109600 },
    { surahId: 90, ayahNumber: 17, startMs: 109600, endMs: 125010 },
    { surahId: 90, ayahNumber: 18, startMs: 125010, endMs: 132060 },
    { surahId: 90, ayahNumber: 19, startMs: 132060, endMs: 141600 },
    { surahId: 90, ayahNumber: 20, startMs: 141600, endMs: 147320 },
  ]],
  [91, [
    { surahId: 91, ayahNumber: 1, startMs: 0, endMs: 12150 },
    { surahId: 91, ayahNumber: 2, startMs: 12150, endMs: 14900 },
    { surahId: 91, ayahNumber: 3, startMs: 14900, endMs: 23580 },
    { surahId: 91, ayahNumber: 4, startMs: 23580, endMs: 29850 },
    { surahId: 91, ayahNumber: 5, startMs: 29850, endMs: 36220 },
    { surahId: 91, ayahNumber: 6, startMs: 36220, endMs: 41120 },
    { surahId: 91, ayahNumber: 7, startMs: 41120, endMs: 48380 },
    { surahId: 91, ayahNumber: 8, startMs: 48380, endMs: 54040 },
    { surahId: 91, ayahNumber: 9, startMs: 54040, endMs: 60760 },
    { surahId: 91, ayahNumber: 10, startMs: 60760, endMs: 66260 },
    { surahId: 91, ayahNumber: 11, startMs: 66260, endMs: 73340 },
    { surahId: 91, ayahNumber: 12, startMs: 73340, endMs: 78860 },
    { surahId: 91, ayahNumber: 13, startMs: 78860, endMs: 85340 },
    { surahId: 91, ayahNumber: 14, startMs: 85340, endMs: 102160 },
    { surahId: 91, ayahNumber: 15, startMs: 102160, endMs: 106540 },
  ]],
  [92, [
    { surahId: 92, ayahNumber: 1, startMs: 0, endMs: 12820 },
    { surahId: 92, ayahNumber: 2, startMs: 12820, endMs: 18660 },
    { surahId: 92, ayahNumber: 3, startMs: 18660, endMs: 25450 },
    { surahId: 92, ayahNumber: 4, startMs: 25450, endMs: 30700 },
    { surahId: 92, ayahNumber: 5, startMs: 30700, endMs: 38160 },
    { surahId: 92, ayahNumber: 6, startMs: 38160, endMs: 42780 },
    { surahId: 92, ayahNumber: 7, startMs: 42780, endMs: 48910 },
    { surahId: 92, ayahNumber: 8, startMs: 48910, endMs: 56380 },
    { surahId: 92, ayahNumber: 9, startMs: 56380, endMs: 61200 },
    { surahId: 92, ayahNumber: 10, startMs: 61200, endMs: 65700 },
    { surahId: 92, ayahNumber: 11, startMs: 65700, endMs: 76290 },
    { surahId: 92, ayahNumber: 12, startMs: 76290, endMs: 81620 },
    { surahId: 92, ayahNumber: 13, startMs: 81620, endMs: 90320 },
    { surahId: 92, ayahNumber: 14, startMs: 90320, endMs: 96900 },
    { surahId: 92, ayahNumber: 15, startMs: 96900, endMs: 104930 },
    { surahId: 92, ayahNumber: 16, startMs: 104930, endMs: 109840 },
    { surahId: 92, ayahNumber: 17, startMs: 109840, endMs: 115560 },
    { surahId: 92, ayahNumber: 18, startMs: 115560, endMs: 122920 },
    { surahId: 92, ayahNumber: 19, startMs: 122920, endMs: 132500 },
    { surahId: 92, ayahNumber: 20, startMs: 132500, endMs: 141960 },
    { surahId: 92, ayahNumber: 21, startMs: 141960, endMs: 146000 },
  ]],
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
  [96, [
    { surahId: 96, ayahNumber: 1, startMs: 0, endMs: 12990 },
    { surahId: 96, ayahNumber: 2, startMs: 12990, endMs: 17200 },
    { surahId: 96, ayahNumber: 3, startMs: 17200, endMs: 24950 },
    { surahId: 96, ayahNumber: 4, startMs: 24950, endMs: 29510 },
    { surahId: 96, ayahNumber: 5, startMs: 29510, endMs: 36660 },
    { surahId: 96, ayahNumber: 6, startMs: 36660, endMs: 45630 },
    { surahId: 96, ayahNumber: 7, startMs: 45630, endMs: 47720 },
    { surahId: 96, ayahNumber: 8, startMs: 47720, endMs: 56170 },
    { surahId: 96, ayahNumber: 9, startMs: 56170, endMs: 61280 },
    { surahId: 96, ayahNumber: 10, startMs: 61280, endMs: 65460 },
    { surahId: 96, ayahNumber: 11, startMs: 65460, endMs: 72280 },
    { surahId: 96, ayahNumber: 12, startMs: 72280, endMs: 76260 },
    { surahId: 96, ayahNumber: 13, startMs: 76260, endMs: 83280 },
    { surahId: 96, ayahNumber: 14, startMs: 83280, endMs: 91310 },
    { surahId: 96, ayahNumber: 15, startMs: 91310, endMs: 102080 },
    { surahId: 96, ayahNumber: 16, startMs: 102080, endMs: 109330 },
    { surahId: 96, ayahNumber: 17, startMs: 109330, endMs: 112900 },
    { surahId: 96, ayahNumber: 18, startMs: 112900, endMs: 117360 },
    { surahId: 96, ayahNumber: 19, startMs: 117360, endMs: 123740 },
  ]],
  [97, [
    { surahId: 97, ayahNumber: 1, startMs: 0, endMs: 16730 },
    { surahId: 97, ayahNumber: 2, startMs: 16730, endMs: 21220 },
    { surahId: 97, ayahNumber: 3, startMs: 21220, endMs: 31720 },
    { surahId: 97, ayahNumber: 4, startMs: 31720, endMs: 44950 },
    { surahId: 97, ayahNumber: 5, startMs: 44950, endMs: 51020 },
  ]],
  [98, [
    { surahId: 98, ayahNumber: 1, startMs: 0, endMs: 22910 },
    { surahId: 98, ayahNumber: 2, startMs: 22910, endMs: 29220 },
    { surahId: 98, ayahNumber: 3, startMs: 29220, endMs: 37410 },
    { surahId: 98, ayahNumber: 4, startMs: 37410, endMs: 52100 },
    { surahId: 98, ayahNumber: 5, startMs: 52100, endMs: 79360 },
    { surahId: 98, ayahNumber: 6, startMs: 79360, endMs: 101420 },
    { surahId: 98, ayahNumber: 7, startMs: 101420, endMs: 117270 },
    { surahId: 98, ayahNumber: 8, startMs: 117270, endMs: 145280 },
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
  [103, [
    { surahId: 103, ayahNumber: 1, startMs: 0, endMs: 8520 },
    { surahId: 103, ayahNumber: 2, startMs: 8520, endMs: 15480 },
    { surahId: 103, ayahNumber: 3, startMs: 15480, endMs: 27380 },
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
  [107, [
    { surahId: 107, ayahNumber: 1, startMs: 0, endMs: 13990 },
    { surahId: 107, ayahNumber: 2, startMs: 13990, endMs: 20850 },
    { surahId: 107, ayahNumber: 3, startMs: 20850, endMs: 28140 },
    { surahId: 107, ayahNumber: 4, startMs: 28140, endMs: 34770 },
    { surahId: 107, ayahNumber: 5, startMs: 34770, endMs: 43090 },
    { surahId: 107, ayahNumber: 6, startMs: 43090, endMs: 51480 },
    { surahId: 107, ayahNumber: 7, startMs: 51480, endMs: 55620 },
  ]],
  [108, [
    { surahId: 108, ayahNumber: 1, startMs: 0, endMs: 14860 },
    { surahId: 108, ayahNumber: 2, startMs: 14860, endMs: 19960 },
    { surahId: 108, ayahNumber: 3, startMs: 19960, endMs: 25080 },
  ]],
  [109, [
    { surahId: 109, ayahNumber: 1, startMs: 0, endMs: 13610 },
    { surahId: 109, ayahNumber: 2, startMs: 13610, endMs: 21240 },
    { surahId: 109, ayahNumber: 3, startMs: 21240, endMs: 29820 },
    { surahId: 109, ayahNumber: 4, startMs: 29820, endMs: 36140 },
    { surahId: 109, ayahNumber: 5, startMs: 36140, endMs: 47580 },
    { surahId: 109, ayahNumber: 6, startMs: 47580, endMs: 53360 },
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
  [1, 1.94],
  [62, 2.23],
  [63, 2.13],
  [75, 1.92],
  [80, 2.05],
  [81, 1.88],
  [82, 1.6],
  [84, 2.97],
  [85, 2],
  [86, 1.79],
  [87, 2],
  [88, 1.88],
  [89, 1.85],
  [90, 1.89],
  [91, 2.36],
  [92, 1.83],
  [93, 2.02],
  [95, 2.58],
  [96, 2.12],
  [97, 1.62],
  [98, 2.91],
  [99, 5.68],
  [100, 2.75],
  [101, 2.35],
  [102, 1.99],
  [103, 1.96],
  [104, 1.30],
  [105, 2.56],
  [106, 2.15],
  [107, 1.64],
  [108, 1.56],
  [109, 1.92],
  [110, 2.28],
  [111, 3.79],
  [112, 1.26],
  [113, 1.64],
  [114, 1.61],
]);
