/**
 * Movement that does not need a GPU.
 *
 * The factory's motion came from a generated clip. When the free GPU budget for the day was spent the
 * render fell back to a held card, and the motion gate refused it in the owner's own words: "none of its
 * 93 seconds moves 15% of pixels. A card that is drawn once and held is a still image with audio." He had
 * asked for films that move like the cartoons, so the requirement cannot be a clip: it has to be movement
 * the renderer can draw from a still plate on any machine.
 *
 * So the frame is built in layers, and each one moves at its own rate:
 *
 *   the plate    the camera's slow push and pan (the renderer's own zoompan, per film, from the content)
 *   the light    a warm band that sways across the picture, and a cooler one swaying against it
 *   the grain    a temporal noise, so no two frames are identical even where the light is still
 *   the words    burned after all of it, so the caption sits still while the picture moves under it
 *
 * Measured, not asserted: on a deliberately smooth plate - the case a camera move cannot register,
 * because a gradient pushed slowly changes almost no pixel by more than the gate's threshold - the two
 * bands and the grain carry 18 of 19 seconds over the 15% floor with a longest still stretch of one
 * second. `scripts/tests/film-moves-without-a-clip.test.ts` renders that film and runs the real gate on
 * it, so the claim is re-measured whenever the chain changes.
 *
 * The bands fade out before the closing card: the card is the logo on a still field, and a light sweeping
 * across it would be a moving light behind the credits.
 */

/** The two light layers, as files the renderer draws. Committed beside the plates it lights. */
export const PROCEDURAL_MOTION_ASSETS = {
  warm: "media/video-motion/light-warm.png",
  cool: "media/video-motion/light-cool.png",
} as const;

export type MotionBand = {
  /** Seconds for one full sway across the frame and back. */
  periodSeconds: number;
  /** How far the band's centre travels, as a fraction of the frame width, from the centre. */
  amplitudeFraction: number;
  /** How wide the band is drawn, as a fraction of the frame width. */
  widthFraction: number;
  /** Where in its sway the band starts, 0 to 1. */
  phaseFraction: number;
};

export type ProceduralMotionPlan = {
  warm: MotionBand;
  cool: MotionBand;
  /** Temporal grain strength, 0 to 100 in ffmpeg's own units. */
  grainStrength: number;
  /** When the bands start fading out, in seconds from the film's start. Null keeps them to the end. */
  fadeOutAtSeconds: number | null;
};

/** A small deterministic hash, so one film always gets the same motion and two films rarely do. */
function seedNumber(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function between(seed: number, low: number, high: number, salt: number): number {
  const mixed = (seed ^ Math.imul(salt + 1, 2654435761)) >>> 0;
  const unit = (mixed % 100000) / 100000;
  return low + (high - low) * unit;
}

/**
 * The plan for one film.
 *
 * Periods are chosen so the two bands never settle into step with each other (one 9-13 seconds, the
 * other 15-21), because two bands on the same period read as one band moving twice as fast.
 */
export function proceduralMotionPlan(input: {
  seed: string;
  durationSeconds: number;
  /** Where the closing card begins: the bands are faded out before it. */
  closingCardStartSeconds?: number | null;
  /** How long before the closing card the fade begins. */
  fadeSeconds?: number;
}): ProceduralMotionPlan {
  const seed = seedNumber(input.seed || "zikr");
  const fadeSeconds = Math.max(0.5, input.fadeSeconds ?? 1.5);
  const closing = Number(input.closingCardStartSeconds);
  const fadeOutAtSeconds =
    Number.isFinite(closing) && closing > fadeSeconds + 1 ? closing - fadeSeconds : null;
  return {
    warm: {
      periodSeconds: Number(between(seed, 9, 13, 1).toFixed(2)),
      amplitudeFraction: Number(between(seed, 0.55, 0.75, 2).toFixed(3)),
      widthFraction: Number(between(seed, 0.75, 0.95, 3).toFixed(3)),
      phaseFraction: Number(between(seed, 0, 1, 4).toFixed(3)),
    },
    cool: {
      periodSeconds: Number(between(seed, 15, 21, 5).toFixed(2)),
      amplitudeFraction: Number(between(seed, 0.45, 0.65, 6).toFixed(3)),
      widthFraction: Number(between(seed, 0.9, 1.15, 7).toFixed(3)),
      phaseFraction: Number(between(seed, 0, 1, 8).toFixed(3)),
    },
    grainStrength: Math.round(between(seed, 7, 11, 9)),
    fadeOutAtSeconds,
  };
}

/** The triangle wave, -1 to 1 with the given period, as an ffmpeg expression in t. */
function triangle(periodSeconds: number, phaseFraction: number): string {
  const period = Math.max(1, periodSeconds).toFixed(2);
  const shift = (phaseFraction * periodSeconds).toFixed(2);
  return `(2*abs(2*((t+${shift})/${period}-floor((t+${shift})/${period}+0.5)))-1)`;
}

/** Where a band's centre sits, as an ffmpeg expression in t, in pixels. */
function bandX(band: MotionBand, width: number): string {
  const bandWidth = Math.round(width * band.widthFraction);
  const centre = (width - bandWidth) / 2;
  const amplitude = Math.round(width * band.amplitudeFraction);
  return `${Math.round(centre)}+${amplitude}*${triangle(band.periodSeconds, band.phaseFraction)}`;
}

/**
 * The chain that draws the two bands over the camera's picture.
 *
 * Returns the segments up to and including the label `pic`, which is the picture with its light. The
 * caller then applies the grade and the captions to `[pic]`, so the words are drawn last and never move.
 */
export function proceduralMotionChain(
  plan: ProceduralMotionPlan,
  input: { firstInputIndex: number; width: number; height: number; pictureLabel: string },
): { segments: string[]; outputLabel: string } {
  const { firstInputIndex, width, height, pictureLabel } = input;
  const bandHeight = Math.round(height * 1.25);
  const fadeTail =
    plan.fadeOutAtSeconds === null ? "" : `,fade=t=out:st=${plan.fadeOutAtSeconds.toFixed(2)}:d=1.5:alpha=1`;
  const warmWidth = Math.round(width * plan.warm.widthFraction);
  const coolWidth = Math.round(width * plan.cool.widthFraction);
  return {
    segments: [
      `[${firstInputIndex}:v]scale=${warmWidth}:${bandHeight},format=rgba${fadeTail}[warm]`,
      `[${firstInputIndex + 1}:v]scale=${coolWidth}:${bandHeight},format=rgba${fadeTail}[cool]`,
      `[${pictureLabel}][warm]overlay=x='${bandX(plan.warm, width)}':y=${Math.round(-height * 0.12)}:format=auto[lit]`,
      `[lit][cool]overlay=x='${bandX(plan.cool, width)}':y=${Math.round(-height * 0.12)}:format=auto[pic]`,
    ],
    outputLabel: "pic",
  };
}

/** The grain, as its own filter so a caller can place it where it belongs in the chain. */
export function proceduralGrainFilter(plan: ProceduralMotionPlan): string {
  return `noise=alls=${plan.grainStrength}:allf=t+u`;
}
