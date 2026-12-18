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
 * How far into its cycle the camera is at a given frame, as 0..1..0.
 *
 * A fixed step per frame is a speed, not a total: at 0.006 a frame the zoom reached its 1.3 ceiling
 * after 1.7 seconds, so a 285-second film moved for two of them and sat still for the rest. A triangle
 * wave over the film's own length keeps the camera moving for the whole film and never pins at either
 * end, which is the property that matters rather than any particular speed.
 */
export function lookMotionCycle(frame: number, totalFrames: number): number {
  const span = Math.max(1, Math.floor(totalFrames));
  const phase = Math.abs(((frame % (span * 2)) + span * 2) % (span * 2)) / span;
  return phase <= 1 ? phase : 2 - phase;
}

/** The same cycle as an ffmpeg expression, so the filter graph and the tests cannot drift apart. */
export function lookMotionCycleExpression(totalFrames: number): string {
  const span = Math.max(1, Math.floor(totalFrames));
  return "(1-abs(mod(on/" + span + ",2)-1))";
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
