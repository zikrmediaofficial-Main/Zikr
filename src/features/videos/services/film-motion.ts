import { execFileSync } from "node:child_process";

/**
 * How much a film has to move, measured across its whole length.
 *
 * The full-frame look's motion was proved on the opening seconds of a short film - 85% of consecutive
 * frame pairs changing - and the first long film made under it measured 8.8% at 0:30 and 0.0% at 3:20,
 * because a fixed step per frame is a SPEED, not a TOTAL: at 0.006 a frame the zoom reached its 1.3
 * ceiling after 1.7 seconds and the film sat still for the remaining 283.
 *
 * A mean across the film would have hidden it. So the number that matters is the MINIMUM across evenly
 * spaced pairs, including the last thirty seconds, and a film under the floor does not ship. One
 * constant, one sampling rule, one place - the same floor the plate picker is judged against, so a film
 * cannot pass on motion the store would have refused.
 */
export const MOTION_FRAME_CHANGE_FLOOR = 0.15;

/** A pixel differs when its grey level moves by more than this; below it is codec noise, not movement. */
export const MOTION_PIXEL_DELTA = 6;

/**
 * The frame pairs to measure: evenly spaced across the film, always including the last thirty seconds,
 * because that is where a saturating motion fails first.
 */
export function motionSampleTimes(durationSeconds: number, pairs = 10): number[] {
  const duration = Number.isFinite(durationSeconds) && durationSeconds > 2 ? durationSeconds : 2;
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
export function changedFraction(before: Uint8Array, after: Uint8Array, delta = MOTION_PIXEL_DELTA): number {
  const length = Math.min(before.length, after.length);
  if (!length) return 0;
  let changed = 0;
  for (let index = 0; index < length; index += 1) {
    if (Math.abs(before[index] - after[index]) > delta) changed += 1;
  }
  return changed / length;
}

export type FilmMotionVerdict =
  | { ok: true; minimum: number; samples: Array<{ at: number; changed: number }> }
  | { ok: false; minimum: number; reason: string; samples: Array<{ at: number; changed: number }> };

/**
 * The whole film as one greyscale frame per second, in a single decode pass.
 *
 * Twenty seeks into a 38 MB file took over a hundred seconds and would have put two minutes on every
 * render; one pass at one frame a second is a few seconds and gives every second of the film, so the
 * gate can look at the whole length rather than ten windows of it.
 */
function greyFramesPerSecond(videoPath: string, width = 120, height = 214): Uint8Array[] {
  const raw = execFileSync("ffmpeg", [
    "-v", "error",
    "-i", videoPath,
    "-vf", `fps=1,scale=${width}:${height},format=gray`,
    "-f", "rawvideo", "-",
  ], { maxBuffer: 512 * 1024 * 1024 });
  const frameSize = width * height;
  const frames: Uint8Array[] = [];
  for (let offset = 0; offset + frameSize <= raw.length; offset += frameSize) {
    frames.push(new Uint8Array(raw.subarray(offset, offset + frameSize)));
  }
  return frames;
}

/**
 * Measure a rendered film's motion across its length and refuse it when any sampled pair is still.
 *
 * The refusal names the times and the numbers rather than saying "too static": the next person needs to
 * know it was 0.0% at 3:20 and not that the film felt slow.
 */
export function measureFilmMotion(videoPath: string, durationSeconds: number): FilmMotionVerdict {
  const times = motionSampleTimes(durationSeconds);
  let frames: Uint8Array[];
  try {
    frames = greyFramesPerSecond(videoPath);
  } catch (error) {
    return {
      ok: false,
      minimum: 0,
      reason: `the film's motion could not be measured at all (${error instanceof Error ? error.message : String(error)}); a film whose motion is unknown does not ship`,
      samples: [],
    };
  }
  if (frames.length < 2) {
    return { ok: false, minimum: 0, reason: "the film decoded to fewer than two frames, so it has no measurable motion", samples: [] };
  }
  const samples = times
    .filter((at) => Number.isFinite(at))
    .map((at) => {
      const index = Math.min(frames.length - 2, Math.max(0, Math.round(at) - 1));
      return { at, changed: Number(changedFraction(frames[index], frames[index + 1]).toFixed(4)) };
    });
  const minimum = samples.reduce((lowest, sample) => Math.min(lowest, sample.changed), 1);
  if (minimum >= MOTION_FRAME_CHANGE_FLOOR) return { ok: true, minimum, samples };
  const worst = samples.filter((sample) => sample.changed < MOTION_FRAME_CHANGE_FLOOR);
  return {
    ok: false,
    minimum,
    reason:
      `the film is still for part of its length: ${worst.length} of ${samples.length} sampled second-pairs change less than ` +
      `${(MOTION_FRAME_CHANGE_FLOOR * 100).toFixed(0)}% of pixels (lowest ${(minimum * 100).toFixed(1)}% at ${worst[0]?.at ?? "?"}s). ` +
      `A frozen stretch under a look that promises motion is a still film with a moving title.`,
    samples,
  };
}
