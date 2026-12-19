import { execFileSync } from "node:child_process";

/**
 * How long a film may hold still before a viewer thinks it has frozen.
 *
 * This used to be a different rule, and the rule was wrong. It required every
 * sampled second to change at least 15% of its pixels, on the reasoning that the
 * full-frame look promises motion and a film that stops moving is a still with a
 * moving title. The reasoning was sound and the instrument measured the wrong
 * thing, which the published films show:
 *
 *   b9f53090  library      13.6s   every second moves 35-82%
 *   9cd628ae  dawn        285.9s   274 of 285 seconds move
 *   036baaef  minimal-cream 56.1s  longest still stretch 6s, page turns of 43-67%
 *   71de7e1f  botanical    48.7s  longest still stretch 7s
 *   69aaa560  olive-grove  40.6s  longest still stretch 8s
 *   6a588c95  olive-branch 56.1s  longest still stretch 9s
 *   769e5d92  coastal-blue 58.1s  longest still stretch 9s
 *
 * A verse card holds its page while the recitation plays and then turns it. On a
 * smooth background the slow camera move changes too few pixels to clear a 15%
 * floor, so the seconds between two page turns measure 0-9% and the film reads as
 * frozen. Five of those six films would be refused today; only the two whose
 * background is detailed enough to register the camera move pass. The rule was
 * therefore refusing the form, and it refused 772dee31 (سورة النصر ١-٢) on one
 * unlucky sample at 20.12s, where the film was holding a page.
 *
 * So the question is no longer "did every second change" but "is there a change
 * within N seconds", which is the thing a viewer actually notices. N is measured,
 * not chosen: the longest still stretch among the films the owner kept is 9
 * seconds, and the bound sits at 15 - a full 6 seconds above anything he has
 * published, and far below the 283-second still stretch this gate was built for.
 *
 * What this cannot see: it measures brightness changing, not whether the picture
 * is right. A film can clear every bound here and still be ugly.
 */
export const MOTION_FRAME_CHANGE_FLOOR = 0.15;

/** A pixel differs when its grey level moves by more than this; below it is codec noise, not movement. */
export const MOTION_PIXEL_DELTA = 6;

/**
 * The longest a card film may hold one page: 15 seconds.
 *
 * Measured on the seven kept films above: the longest still stretch is 9 seconds
 * (two films), and a two-ayah film holds each page for about 12. A bound at 15
 * passes both and still refuses a film that freezes: the defect this gate was
 * written for held still for 283 seconds.
 */
export const MOTION_STILL_RUN_LIMIT_SECONDS = 15;

/** A long-form film holds one page across a whole long ayah, so its bound is wider. */
export const MOTION_LONG_FORM_STILL_RUN_LIMIT_SECONDS = 30;

/**
 * The frame pairs to report on: evenly spaced across the film, always including the last thirty seconds.
 * The decision is made on every second (see `stillRuns`); these are the ten the log line prints.
 */
export function motionSampleTimes(
  durationSeconds: number,
  pairs = 10
): number[] {
  const duration =
    Number.isFinite(durationSeconds) && durationSeconds > 2
      ? durationSeconds
      : 2;
  const times: number[] = [];
  // Spread to two seconds before the end rather than to thirty seconds before it: the last sample then
  // lands inside the final thirty seconds of any film longer than thirty-two, and a SHORT film is
  // sampled across its whole length instead of ten times at the same second.
  const last = Math.max(1.5, duration - 2);
  for (let index = 0; index < pairs; index += 1) {
    const at = 1 + ((last - 1) * index) / Math.max(1, pairs - 1);
    times.push(Number(at.toFixed(2)));
  }
  return times;
}

/** The fraction of pixels that changed between two greyscale frames. Pure, so the rule can be tested. */
export function changedFraction(
  before: Uint8Array,
  after: Uint8Array,
  delta = MOTION_PIXEL_DELTA
): number {
  const length = Math.min(before.length, after.length);
  if (!length) return 0;
  let changed = 0;
  for (let index = 0; index < length; index += 1) {
    if (Math.abs(before[index] - after[index]) > delta) changed += 1;
  }
  return changed / length;
}

export type MotionRuns = {
  /** Seconds in the film, one entry per consecutive second-pair. */
  totalSeconds: number;
  /** Second-pairs that changed at least the floor. */
  movingSeconds: number;
  /** The longest run of consecutive second-pairs that did not. */
  longestStillSeconds: number;
  /** Where that run starts, 1-based, in seconds. */
  longestStillStartsAt: number;
};

/**
 * The runs of still seconds in a film, from its per-second change fractions.
 *
 * The decision is made on this rather than on ten samples, because the sample grid is what failed
 * 772dee31: nine of its ten samples happened to land on a page turn or a camera move, and the tenth
 * landed in a hold, so a film that holds its pages like every other card film was refused on one point.
 */
export function stillRuns(
  changes: readonly number[],
  floor = MOTION_FRAME_CHANGE_FLOOR
): MotionRuns {
  let longest = 0;
  let longestStart = 0;
  let run = 0;
  let runStart = 0;
  let moving = 0;
  changes.forEach((changed, index) => {
    if (changed >= floor) {
      moving += 1;
      run = 0;
      return;
    }
    if (run === 0) runStart = index;
    run += 1;
    if (run > longest) {
      longest = run;
      longestStart = runStart;
    }
  });
  return {
    totalSeconds: changes.length,
    movingSeconds: moving,
    longestStillSeconds: longest,
    longestStillStartsAt: longestStart + 1,
  };
}

export type FilmMotionVerdict =
  | {
      ok: true;
      minimum: number;
      runs: MotionRuns;
      samples: Array<{ at: number; changed: number }>;
    }
  | {
      ok: false;
      minimum: number;
      runs: MotionRuns;
      reason: string;
      samples: Array<{ at: number; changed: number }>;
    };

/** The ten evenly spaced samples the log line reports, from the per-second fractions. */
function sampled(
  changes: readonly number[],
  durationSeconds: number
): Array<{ at: number; changed: number }> {
  return motionSampleTimes(durationSeconds).map(at => ({
    at,
    changed: Number(
      (
        changes[
          Math.min(changes.length - 1, Math.max(0, Math.round(at) - 1))
        ] ?? 0
      ).toFixed(4)
    ),
  }));
}

/**
 * The verdict for a film's per-second change fractions. Pure, so the rule is tested without ffmpeg.
 *
 * A film is refused when it holds still for longer than `limitSeconds`, and when it never changes at all.
 * The refusal names the stretch and where it starts, because "too static" sends the next person nowhere.
 */
export function motionVerdict(
  changes: readonly number[],
  options: { durationSeconds?: number; limitSeconds?: number } = {}
): FilmMotionVerdict {
  const limit = Number.isFinite(options.limitSeconds)
    ? Number(options.limitSeconds)
    : MOTION_STILL_RUN_LIMIT_SECONDS;
  const duration = Number.isFinite(options.durationSeconds)
    ? Number(options.durationSeconds)
    : changes.length;
  const runs = stillRuns(changes);
  const samples = sampled(changes, duration);
  const minimum = samples.reduce(
    (lowest, sample) => Math.min(lowest, sample.changed),
    1
  );
  if (!changes.length) {
    return {
      ok: false,
      minimum: 0,
      runs,
      reason:
        "the film has no measurable motion: it decoded to fewer than two seconds of frames",
      samples,
    };
  }
  if (!runs.movingSeconds) {
    return {
      ok: false,
      minimum,
      runs,
      reason:
        `the film never changes: none of its ${runs.totalSeconds} seconds moves ${(MOTION_FRAME_CHANGE_FLOOR * 100).toFixed(0)}% of pixels. ` +
        `A card that is drawn once and held is a still image with audio.`,
      samples,
    };
  }
  if (runs.longestStillSeconds > limit) {
    return {
      ok: false,
      minimum,
      runs,
      reason:
        `the film holds still for ${runs.longestStillSeconds} seconds from ${runs.longestStillStartsAt}s, and the limit for this shape is ${limit}. ` +
        `A hold while a verse is recited is the form; a stretch this long reads as a frozen film.`,
      samples,
    };
  }
  return { ok: true, minimum, runs, samples };
}

/**
 * The whole film as one greyscale frame per second, in a single decode pass.
 *
 * Twenty seeks into a 38 MB file took over a hundred seconds and would have put two minutes on every
 * render; one pass at one frame a second is a few seconds and gives every second of the film, so the
 * gate can look at the whole length rather than ten windows of it.
 */
function greyFramesPerSecond(
  videoPath: string,
  width = 120,
  height = 214
): Uint8Array[] {
  const raw = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      videoPath,
      "-vf",
      `fps=1,scale=${width}:${height},format=gray`,
      "-f",
      "rawvideo",
      "-",
    ],
    { maxBuffer: 512 * 1024 * 1024 }
  );
  const frameSize = width * height;
  const frames: Uint8Array[] = [];
  for (let offset = 0; offset + frameSize <= raw.length; offset += frameSize) {
    frames.push(new Uint8Array(raw.subarray(offset, offset + frameSize)));
  }
  return frames;
}

/**
 * Measure a rendered film's motion across its length and refuse it when it holds still too long.
 *
 * The refusal names the stretch, where it starts and the limit it broke, rather than saying "too static".
 */
export function measureFilmMotion(
  videoPath: string,
  durationSeconds: number,
  options: { limitSeconds?: number } = {}
): FilmMotionVerdict {
  let frames: Uint8Array[];
  try {
    frames = greyFramesPerSecond(videoPath);
  } catch (error) {
    return {
      ok: false,
      minimum: 0,
      runs: {
        totalSeconds: 0,
        movingSeconds: 0,
        longestStillSeconds: 0,
        longestStillStartsAt: 0,
      },
      reason: `the film's motion could not be measured at all (${error instanceof Error ? error.message : String(error)}); a film whose motion is unknown does not ship`,
      samples: [],
    };
  }
  const changes: number[] = [];
  for (let index = 0; index + 1 < frames.length; index += 1) {
    changes.push(changedFraction(frames[index], frames[index + 1]));
  }
  return motionVerdict(changes, {
    durationSeconds,
    limitSeconds: options.limitSeconds,
  });
}
