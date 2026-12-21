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
  /**
   * Clip mode: the same plate, the same ASS, the same line breaks and the same font size, with the
   * caption anchored above the bottom of the frame that Reels and the Shorts player cover.
   *
   * It is a look rather than a layout on purpose. A clip is a window of a film that is already
   * 1080x1920 and already approved, so a second composition would be a second thing to keep in step
   * with the first: the one number that changes is where the block is anchored, and that number is
   * `captionBottomFraction` below.
   */
  clip: boolean;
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
  clip: false,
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

/**
 * Where the caption's bottom edge lands in clip mode: on the safe line, not near it.
 *
 * Reels keeps the bottom 35% of the frame clear and the Shorts player covers roughly the bottom fifth, so
 * the band the words may occupy ends at 1248 of 1920. `round(1920 * 0.35)` is 672, which is exactly the
 * margin that puts the block's bottom edge on 1248 - the measurement and the constant agree, which is why
 * the fix is a constant and not a layout.
 */
export const CLIP_CAPTION_BOTTOM_FRACTION = 0.35;

/** The top of the band, at 14% of the height: 269 on a 1920 frame. */
export const CLIP_SAFE_TOP_FRACTION = 0.14;

/**
 * The rows a clip's text may occupy, in pixels, for a frame of this height.
 *
 * The bottom is the frame height less the caption margin, which is the same number the ASS anchors the block to:
 * `fullFrameCaptionMargin` and this band cannot disagree about where the safe line is, because they are the same
 * arithmetic read in two directions.
 */
export function clipSafeBand(height: number): { top: number; bottom: number } {
  return {
    top: Math.round(height * CLIP_SAFE_TOP_FRACTION),
    bottom: height - Math.round(height * CLIP_CAPTION_BOTTOM_FRACTION),
  };
}

/** The film's look with the caption moved into the clip band, and the scrim following it. */
export function clipFrameLook(base: FullFrameLook = DEFAULTS): FullFrameLook {
  return { ...base, clip: true, captionBottomFraction: CLIP_CAPTION_BOTTOM_FRACTION };
}

/**
 * The longest film that is watched in the Shorts feed rather than on a watch page.
 *
 * YouTube classifies a video by its own format: square or vertical, three minutes or less, uploaded on or
 * after 15 October 2024, is a Short - there is no separate upload and no way to opt out. A film at or under
 * a minute is therefore consumed in a feed whose own interface covers the bottom of the frame, and its
 * caption belongs in the band that interface leaves clear.
 */
export const SHORT_FORM_MAX_SECONDS = 60;

/**
 * The look a film draws with, chosen from the film's own shape.
 *
 * A vertical film at or under a minute is drawn with the clip band, because the version most people see is
 * the one in the Shorts feed. Everything else - a horizontal film, a film over a minute, an episode - keeps
 * the film band. This is decided at render time, not at publish time, so the file is right on whichever
 * surface it lands on and needs no second upload to be readable in the feed.
 *
 * A clip is always the clip band, whatever its length, because a clip exists only to be published there.
 */
export function lookForFilmShape(input: {
  width: number;
  height: number;
  durationSeconds: number;
  clip?: boolean;
  base?: FullFrameLook;
}): FullFrameLook {
  // The film band is the look the process is configured with, read the same way the rest of the render
  // path reads it (`fullFrameLook()`), not `DEFAULTS`: resolving it here from the constants would silently
  // ignore VIDEO_FULL_FRAME_LOOK and draw the look on a build that switched it off.
  const base = input.base ?? fullFrameLook();
  const vertical = input.height >= input.width;
  const seconds = input.durationSeconds;
  const shortForm =
    vertical && Number.isFinite(seconds) && seconds > 0 && seconds <= SHORT_FORM_MAX_SECONDS;
  return input.clip || shortForm ? clipFrameLook(base) : base;
}

/** Thirty-two slices, so the alpha is interpolated rather than stepped. */
const SCRIM_SLICES = 32;

/** One ramp of drawboxes from `fromY` to `toY`, its alpha easing between two values. */
function scrimRamp(width: number, fromY: number, toY: number, alphaFrom: number, alphaTo: number): string[] {
  const boxes: string[] = [];
  const span = toY - fromY;
  if (span <= 0) return boxes;
  for (let slice = 0; slice < SCRIM_SLICES; slice += 1) {
    const from = fromY + Math.round((span * slice) / SCRIM_SLICES);
    const to = fromY + Math.round((span * (slice + 1)) / SCRIM_SLICES);
    if (to <= from) continue;
    const progress = (slice + 1) / SCRIM_SLICES;
    const alpha = (alphaFrom + (alphaTo - alphaFrom) * progress).toFixed(3);
    boxes.push(`drawbox=x=0:y=${from}:w=${width}:h=${to - from}:color=black@${alpha}:t=fill`);
  }
  return boxes;
}

/**
 * The scrim under the caption, as drawboxes.
 *
 * The film look anchors the scrim to the FRAME: it starts at 70% of the height, ramps in over 6%, and runs
 * solid to the bottom edge. That is right for a film, where the caption's own bottom edge sits 163 px above
 * the frame and the band under the words is the same darkness as the band behind them.
 *
 * Clip mode breaks both halves of that geometry, because the caption's bottom edge is now at 1248. Leave the
 * scrim where it is and the words sit on bare picture with a dark band below them; move it up and end it on
 * 1248 and there is a straight horizontal line across the photograph - the same defect the thirty-two-slice
 * ramp was introduced to remove at the top of the band. So in clip mode the band is anchored to the caption's
 * own bottom edge and it falls away BELOW that edge as well as rising above it: the alpha reaches zero before
 * the bottom of the frame, and there is no step anywhere on the picture for a bright plate to show.
 */
export function fullFrameScrimBoxes(input: { width: number; height: number; look: FullFrameLook }): string[] {
  const { width, height, look } = input;
  const feather = Math.round(height * 0.06);
  if (!look.clip) {
    const scrimTop = Math.round(height * (1 - look.scrimHeightFraction));
    const featherTop = Math.max(0, scrimTop - feather);
    return [
      ...scrimRamp(width, featherTop, scrimTop, look.scrimOpacity * 0.25, look.scrimOpacity),
      `drawbox=x=0:y=${scrimTop}:w=${width}:h=${height - scrimTop}:color=black@${look.scrimOpacity}:t=fill`,
    ];
  }
  const band = clipSafeBand(height);
  const scrimTop = Math.max(0, band.bottom - Math.round(height * look.scrimHeightFraction));
  const featherTop = Math.max(0, scrimTop - feather);
  // The falloff below the safe line is longer than the rise above it: it has to disappear into a bright
  // picture, and a short tail on a bright plate reads as a soft band with an edge of its own.
  const falloffBottom = Math.min(height, band.bottom + Math.round(height * 0.1));
  // A SMALL, TIGHT LIFT BEHIND THE CITATION ONLY.
  //
  // Measured on rendered frames 2026-12-21 with the citation at 0.74 of the verse size: it read 6.10:1
  // on the night plate and 4.30:1 on the shore plate - still under the 4.5 a small line needs, and the
  // shore plate is the one a viewer squints at. Size alone nearly did it, so this adds the last of it
  // over the citation's own rows rather than over the band: a tenth of the frame's height at the foot
  // of the band, not a darker picture.
  const citationTop = Math.max(scrimTop, band.bottom - Math.round(height * 0.055));
  const citationOpacity = Math.min(0.9, look.scrimOpacity + 0.22);
  return [
    ...scrimRamp(width, featherTop, scrimTop, 0, look.scrimOpacity),
    `drawbox=x=0:y=${scrimTop}:w=${width}:h=${Math.max(0, band.bottom - scrimTop)}:color=black@${look.scrimOpacity}:t=fill`,
    ...scrimRamp(width, Math.max(0, citationTop - feather), citationTop, look.scrimOpacity, citationOpacity),
    `drawbox=x=0:y=${citationTop}:w=${width}:h=${Math.max(0, band.bottom - citationTop)}:color=black@${citationOpacity}:t=fill`,
    ...scrimRamp(width, band.bottom, falloffBottom, citationOpacity, 0),
  ];
}
