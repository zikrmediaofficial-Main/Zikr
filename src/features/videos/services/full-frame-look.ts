/**
 * The look that the films that got watched actually have, written down as numbers.
 *
 * Measured against our own output on the posters and per-second strips: the winners' picture fills the
 * frame where our card is 41% of the height with the rest empty, three frames in four change between
 * frames where one in forty changes in ours, and their text is *smaller* than ours - a single caption
 * line at 1-2% of the frame height against our 7.6%. So the change is not a bigger card and not bigger
 * text. It is the opposite of both: the picture goes full frame, and the words get smaller and move to
 * the bottom.
 *
 * The numbers below are the ones a rendered film was measured at: 85% of consecutive frame pairs differ by
 * more than 3/255, against 10% for the shipped card film and 78% for the winners. The plate matters as
 * much as the movement - a flat night sky barely changes when it drifts, a street does - so the drift and
 * the zoom are set to move several pixels a frame, which is what registers on any plate.
 *
 * The motion number is the one that is easy to get wrong. Our camera already zooms, at a rate slow enough
 * that consecutive frames are the same pixels: a 1.06 zoom spread across a whole film moves the frame by
 * a fifth of a pixel per frame, which measures as a still. So the step here is per frame, chosen to move
 * about a pixel at the frame edge, which is what turns a still scene into a moving picture at 30fps.
 */
export type FullFrameLook = {
  enabled: boolean;
  /** Zoom added per frame: about a pixel of movement at the frame edge, which is what registers. */
  zoomStepPerFrame: number;
  /** Where the zoom stops, so a 30-second film does not end up inside the picture. */
  zoomMax: number;
  /** Caption text height as a fraction of the frame height: 1-2% is what the winners use. */
  captionHeightFraction: number;
  /** Distance from the bottom edge to the caption block, as a fraction of the height. */
  captionBottomFraction: number;
  /** The scrim behind the caption, so small light text stays legible over a bright scene. */
  scrimHeightFraction: number;
  scrimOpacity: number;
  /** The drift across the plate, as fractions of the frame, reached over `panFrames` frames. */
  panFromX: number;
  panToX: number;
  panFromY: number;
  panToY: number;
  panFrames: number;
};

const DEFAULTS: FullFrameLook = {
  enabled: true,
  zoomStepPerFrame: 0.006,
  zoomMax: 1.3,
  captionHeightFraction: 0.018,
  captionBottomFraction: 0.085,
  scrimHeightFraction: 0.3,
  scrimOpacity: 0.5,
  panFromX: 0.3,
  panToX: 0.7,
  panFromY: 0.45,
  panToY: 0.55,
  panFrames: 300,
};

/**
 * The camera's cycle, in seconds of film - and the reason it is a fixed length.
 *
 * Two wrong answers came before this one. A fixed step per frame is a SPEED, not a TOTAL: at 0.006 a frame
 * the zoom reached its 1.3 ceiling after 1.7 seconds and a 285-second film sat still for the remaining
 * 283. Then one total spread across the film's whole length was the same error at the other end: 0.3 of
 * zoom over 142 seconds moves the frame edge by about two pixels a second, which on a smooth plate
 * measures as a still - exactly what the note above this file warned about («a 1.06 zoom spread across a
 * whole film moves the frame by a fifth of a pixel per frame»), written before the code that did it.
 *
 * A range is a distance. A rate is a speed. A film needs a speed that does not depend on its length, so
 * the cycle is a fixed twenty seconds repeated as many times as the film allows: a thirty-second film
 * gets one and a half cycles, a five-minute film gets fourteen, and both move at the rate that measured
 * 58% of pixels changing per second.
 *
 * The cycle count is capped so that a shorter cycle, chosen later, cannot turn a long film into a strobe:
 * past twenty cycles the cycle is lengthened instead, which keeps the motion continuous rather than
 * pulsing.
 */
export const LOOK_MOTION_CYCLE_SECONDS = 20;
export const LOOK_MOTION_MAX_CYCLES = 20;

/** How many frames one cycle of the camera lasts for a film of this length. */
export function lookMotionCycleFrames(totalFrames: number): number {
  const film = Math.max(30, Math.floor(totalFrames));
  const wanted = LOOK_MOTION_CYCLE_SECONDS * 30;
  const longestForCap = Math.ceil(film / LOOK_MOTION_MAX_CYCLES);
  return Math.max(30, Math.min(Math.max(wanted, longestForCap), film));
}

/** How far into its cycle the camera is at a given frame, as 0..1..0. */
export function lookMotionCycle(frame: number, totalFrames: number): number {
  const span = lookMotionCycleFrames(totalFrames);
  const phase = Math.abs(((frame % (span * 2)) + span * 2) % (span * 2)) / span;
  return phase <= 1 ? phase : 2 - phase;
}

/** The same cycle as an ffmpeg expression, so the filter graph and the tests cannot drift apart. */
export function lookMotionCycleExpression(totalFrames: number): string {
  return "(1-abs(mod(on/" + lookMotionCycleFrames(totalFrames) + ",2)-1))";
}

const OFF_VALUES = new Set(["0", "false", "off", "no", "disabled"]);

/** One switch, like the quran window switch: `VIDEO_FULL_FRAME_LOOK=off` restores the card look. */
export function fullFrameLook(env: Record<string, string | undefined> = process.env): FullFrameLook {
  const raw = env.VIDEO_FULL_FRAME_LOOK;
  const enabled = raw === undefined ? DEFAULTS.enabled : !OFF_VALUES.has(raw.trim().toLowerCase());
  return { ...DEFAULTS, enabled };
}

/** The caption size in pixels for a frame of this height. */
export function fullFrameCaptionSize(height: number, look: FullFrameLook = DEFAULTS): number {
  return Math.max(18, Math.round(height * look.captionHeightFraction));
}

/** Where the caption block sits, in pixels from the bottom edge. */
export function fullFrameCaptionMargin(height: number, look: FullFrameLook = DEFAULTS): number {
  return Math.round(height * look.captionBottomFraction);
}
