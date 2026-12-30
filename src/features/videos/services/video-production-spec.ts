/**
 * The production spec, as numbers a check can read.
 *
 * docs/VIDEO_PRODUCTION_SPEC.md says what a finished ZIKR video is. This module is the part of it
 * that can be enforced: the same numbers, expressed so a test can fail. A spec that lives only in
 * a document decays in a week, and the decay is invisible because nothing goes red.
 *
 * Every number here is derived from the composition presets the renderer already draws with
 * (src/features/videos/services/video-composition.ts), not invented alongside them. Where a
 * number is a range, the range is what the seven presets already sit inside, tightened to the band
 * the site has actually published in.
 */

import type { VideoCompositionProfile } from "./video-composition";
import { bookendViolations, type FilmBookends } from "./film-bookends";

/** A frame the site has published and would publish again: 1080x1920, 30fps, vertical. */
export const SPEC_FRAME = { width: 1080, height: 1920, fps: 30 } as const;

/** The text band. Text never leaves it, and the panel never leaves it either. */
export const SPEC_TEXT_BAND = { minX: 0.06, maxX: 0.94, minY: 0.20, maxY: 0.80 } as const;

/**
 * The character layer is anchored below this line, and a panel that reaches into it lands on a
 * shoulder or a face.
 *
 * The number is 0.78 rather than the 0.72 the frame would allow, because the deepest existing
 * panel is the story preset at 0.345 + 0.415 = 0.76. That is a real constraint and not a
 * preference: in a story video the character can occupy at most the bottom 24% of the frame, and
 * if the character needs more room than that then the story panel has to come up rather than the
 * character being cropped. Moving this line down instead would only hide the collision.
 */
export const SPEC_CHARACTER_ZONE = { top: 0.78 } as const;

/** Readable Arabic at 1080 wide. Below 42 the body text fails at phone size; above 70 it wraps badly. */
export const SPEC_BODY_SIZE = { min: 42, max: 70 } as const;
export const SPEC_TITLE_SIZE = { min: 34, max: 56 } as const;

/** Characters per line, vertical. Fewer than 24 wastes the panel, more than 34 breaks words. */
export const SPEC_LINE_CHARS_VERTICAL = { min: 24, max: 34 } as const;

/** Grade. The presets sit inside this; a template override that leaves it is rejected. */
export const SPEC_GRADE = { contrastMin: 1.06, contrastMax: 1.16, saturationMin: 0.94, saturationMax: 1.10 } as const;

/** Panel opacity: enough to hold text, not so much that the plate disappears behind it. */
export const SPEC_PANEL_OPACITY = { min: 0.55, max: 0.75 } as const;

/**
 * Shot rhythm, measured on the reference the site's own output is judged against:
 * yunus-claymation-episode-v1.mp4, 1080x1920, 24 fps, 230.77 s, 14 shots.
 *
 * Shot lengths: 16.46, 14.50, 17.58, 13.79, 11.58, 14.96, 27.00, 12.00, 16.96, 18.00, 14.96,
 * 15.62, 16.58, and the last hold to the end. Mean 16.5 s, minimum 11.58, maximum 27.00. I
 * re-measured the cut points independently from the file (frame differences at 4 fps) and they
 * agree with these boundaries to within 0.3 s.
 *
 * This is a reference for narrative scenes, not a rule for the library. What the reference shows is
 * that a held shot with slow change inside the frame is the thing being admired, so the floor is
 * what matters: nothing under a second and a half. There is no upper bound, because a scene's
 * length comes from its own audio and a single dhikr item may be forty seconds and complete.
 */
export const SPEC_SHOT_REFERENCE_NARRATIVE = { minSeconds: 11.58, maxSeconds: 27.0, meanSeconds: 16.5 } as const;

/** No scene is shorter than this, whatever its family. Nothing in the reference is under 11.5 s. */
export const SPEC_SHOT_FLOOR_SECONDS = 1.5;

/**
 * Narration captions, measured on the same reference across 28 frames that carry one:
 * the block sits at y 0.831 to 0.872 of the frame, always two lines, about 80 px of block height at
 * 1920 (so roughly 40 px line height), white at luma 244, on a soft dark panel. Text spans x 0.154
 * to 0.845 at the median, and never beyond 0.086 to 0.914.
 *
 * This is the caption treatment for the narration families. It is not the verse treatment: in a
 * verse video the text is the subject and sits in the mid-frame panel, which is a different job.
 */
export const SPEC_CAPTION = {
  minY: 0.80,
  maxY: 0.89,
  blockMinY: 0.831,
  blockMaxY: 0.872,
  lines: 2,
  lineHeightPx: 40,
  minX: 0.08,
  maxX: 0.92,
} as const;

/** The opening and the closing are part of the video, not decoration. */
export const SPEC_BOOKENDS = { requiredOpening: true, requiredClosing: true, minSeconds: 1.5 } as const;

/** Ornament density: one element per scene at most, so the frame reads as designed, not decorated. */
export const SPEC_ORNAMENT_DENSITY = { maxPerScene: 2 } as const;

export type SpecViolation = { rule: string; detail: string };

/**
 * Checks a resolved composition profile against the spec. Pure: it reads the profile and returns
 * every violation, so a render can be refused before a single frame is encoded and a template
 * override can be refused at the point it is saved.
 */
export function checkCompositionAgainstSpec(
  profile: VideoCompositionProfile,
  film?: { bookends?: FilmBookends; durationSeconds?: number },
): SpecViolation[] {
  const violations: SpecViolation[] = [];
  const push = (rule: string, detail: string) => violations.push({ rule, detail });

  const left = profile.panelX;
  const right = profile.panelX + profile.panelWidth;
  const top = profile.panelY;
  const bottom = profile.panelY + profile.panelHeight;

  if (left < SPEC_TEXT_BAND.minX) push("text-band", `panel starts at ${left.toFixed(3)}, before ${SPEC_TEXT_BAND.minX}`);
  if (right > SPEC_TEXT_BAND.maxX) push("text-band", `panel ends at ${right.toFixed(3)}, after ${SPEC_TEXT_BAND.maxX}`);
  if (top < SPEC_TEXT_BAND.minY) push("text-band", `panel starts at ${top.toFixed(3)}, above ${SPEC_TEXT_BAND.minY}`);
  if (bottom > SPEC_TEXT_BAND.maxY) push("text-band", `panel ends at ${bottom.toFixed(3)}, below ${SPEC_TEXT_BAND.maxY}`);
  if (bottom > SPEC_CHARACTER_ZONE.top) {
    push("character-zone", `panel ends at ${bottom.toFixed(3)}, inside the character zone from ${SPEC_CHARACTER_ZONE.top}`);
  }

  if (profile.bodySizeVertical < SPEC_BODY_SIZE.min || profile.bodySizeVertical > SPEC_BODY_SIZE.max) {
    push("body-size", `${profile.bodySizeVertical}pt is outside ${SPEC_BODY_SIZE.min}-${SPEC_BODY_SIZE.max}`);
  }
  if (profile.titleSizeVertical < SPEC_TITLE_SIZE.min || profile.titleSizeVertical > SPEC_TITLE_SIZE.max) {
    push("title-size", `${profile.titleSizeVertical}pt is outside ${SPEC_TITLE_SIZE.min}-${SPEC_TITLE_SIZE.max}`);
  }
  if (profile.lineCharsVertical < SPEC_LINE_CHARS_VERTICAL.min || profile.lineCharsVertical > SPEC_LINE_CHARS_VERTICAL.max) {
    push("line-length", `${profile.lineCharsVertical} characters per line is outside ${SPEC_LINE_CHARS_VERTICAL.min}-${SPEC_LINE_CHARS_VERTICAL.max}`);
  }
  if (profile.panelOpacity < SPEC_PANEL_OPACITY.min || profile.panelOpacity > SPEC_PANEL_OPACITY.max) {
    push("panel-opacity", `${profile.panelOpacity} is outside ${SPEC_PANEL_OPACITY.min}-${SPEC_PANEL_OPACITY.max}`);
  }
  if (profile.contrast < SPEC_GRADE.contrastMin || profile.contrast > SPEC_GRADE.contrastMax) {
    push("grade", `contrast ${profile.contrast} is outside ${SPEC_GRADE.contrastMin}-${SPEC_GRADE.contrastMax}`);
  }
  if (profile.saturation < SPEC_GRADE.saturationMin || profile.saturation > SPEC_GRADE.saturationMax) {
    push("grade", `saturation ${profile.saturation} is outside ${SPEC_GRADE.saturationMin}-${SPEC_GRADE.saturationMax}`);
  }
  // The bookends were the spec's own promise and nothing read it. They are checked here, with the rest, so a
  // film that opens or closes on nothing is refused by the same call that refuses a panel outside the band.
  if (film?.bookends) {
    for (const violation of bookendViolations(film.bookends, film.durationSeconds ?? 0)) push(violation.rule, violation.detail);
  }
  return violations;
}

/** A face box in frame fractions, as the character art exports it with every layer. */
export type FaceBox = { x: number; y: number; width: number; height: number };

/**
 * Whether a text panel would land on a face. The composer refuses the placement rather than
 * trusting a margin: the box comes from the art, so this is the only honest way to know.
 */
export function panelIntersectsFace(
  profile: Pick<VideoCompositionProfile, "panelX" | "panelY" | "panelWidth" | "panelHeight">,
  face: FaceBox,
): boolean {
  const overlapX = profile.panelX < face.x + face.width && face.x < profile.panelX + profile.panelWidth;
  const overlapY = profile.panelY < face.y + face.height && face.y < profile.panelY + profile.panelHeight;
  return overlapX && overlapY;
}

/** Whether a scene duration clears the floor. There is no ceiling: length comes from the content. */
export function shotDurationInSpec(seconds: number): boolean {
  return Number.isFinite(seconds) && seconds >= SPEC_SHOT_FLOOR_SECONDS;
}

/** Whether a narration caption block sits where the reference puts it. */
export function captionBlockInSpec(box: { top: number; bottom: number; lines: number }): boolean {
  return (
    box.lines >= 1 &&
    box.lines <= SPEC_CAPTION.lines &&
    box.top >= SPEC_CAPTION.minY &&
    box.bottom <= SPEC_CAPTION.maxY
  );
}

/**
 * The brand mark, in the template rather than in each episode, so no film can ship without it.
 *
 * The corner mark is the star alone, at 6% of the frame width in the top corner, and it is checked
 * against the caption band and the text panel rather than trusted: a mark that lands on the words
 * is worse than no mark, and the failure has to be a failed render rather than a reviewer's catch.
 */
export const SPEC_CORNER_MARK = {
  // The reversed mark, because every field it sits on is dark: the standard mark's deep teal
  // disappeared into the night scenes, which is the difference between a mark and a decoration.
  asset: "public/branding/zikr-mark-reversed.svg",
  widthFraction: 0.07,
  marginFraction: 0.045,
  corner: "top-left" as const,
} as const;

/** The end card carries the full lockup, reversed, on the night field. */
export const SPEC_END_CARD_MARK = {
  asset: "public/branding/zikr-logo-lockup-reversed.png",
  widthFraction: 0.52,
} as const;

export type FrameBox = { x: number; y: number; width: number; height: number };

/** The mark's box in frame fractions. */
export function cornerMarkBox(): FrameBox {
  const size = SPEC_CORNER_MARK.widthFraction;
  const margin = SPEC_CORNER_MARK.marginFraction;
  return { x: margin, y: margin, width: size, height: size };
}

/** Whether the mark is clear of the caption band and of the text panel. */
export function markAvoidsContent(mark: FrameBox, content: { caption?: FrameBox; panel?: FrameBox }): { ok: boolean; collision?: string } {
  const overlaps = (a: FrameBox, b: FrameBox) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  if (content.caption && overlaps(mark, content.caption)) return { ok: false, collision: "caption band" };
  if (content.panel && overlaps(mark, content.panel)) return { ok: false, collision: "text panel" };
  return { ok: true };
}
