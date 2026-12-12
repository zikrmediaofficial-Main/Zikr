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
 * Shot rhythm. A scene holds long enough to be read and not so long that it stops moving.
 * These are the numbers the renderer's own scene durations sit inside.
 */
export const SPEC_SHOT = { minSeconds: 2.5, maxSeconds: 9, defaultSeconds: 6 } as const;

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
export function checkCompositionAgainstSpec(profile: VideoCompositionProfile): SpecViolation[] {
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

/** Whether a scene duration is inside the shot rhythm the spec allows. */
export function shotDurationInSpec(seconds: number): boolean {
  return Number.isFinite(seconds) && seconds >= SPEC_SHOT.minSeconds && seconds <= SPEC_SHOT.maxSeconds;
}
