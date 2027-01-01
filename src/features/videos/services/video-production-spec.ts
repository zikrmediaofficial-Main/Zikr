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
 * The channel's mark, as one spec: the star in the corner of every frame, and the lockup large over the
 * closing card.
 *
 * They are one value because they are one identity. A film that carries the corner and closes on nothing
 * is the film the owner asked about on 12 December: a mark in a corner, no logo at the end. So neither
 * placement can be set without the other - `brandMarkSpecProblems` names what is missing, the renderer
 * refuses a film on it, and the test flips each field in turn to prove the refusal fires.
 *
 * The corner asset is the star alone, because that is the channel's avatar: the YouTube avatar on
 * @ZikrMediaOfficial is this eight-point star with the ring, the same geometry as
 * public/branding/zikr-mark-reversed.svg in this repository. The end card carries the lockup, because a
 * closing card has room to spell the name and the corner does not. Reversed, because every field they sit
 * on is dark and the standard mark's deep teal disappears into the night scenes. PNGs, because ffmpeg has
 * no SVG decoder: both rasters are committed beside their SVGs so the render draws what the brand draws.
 */
export const SPEC_BRAND_MARK = {
  corner: {
    asset: "public/branding/zikr-mark-reversed.png",
    /** 7% of the frame width: a corner mark, not a second subject. */
    widthFraction: 0.07,
    /** The same margin from the left edge and from the top, on every frame of every film. */
    marginFraction: 0.045,
    corner: "top-left" as const,
  },
  endCard: {
    asset: "public/branding/zikr-logo-lockup-reversed.png",
    /** Half the frame width: the closing card is where the logo is the subject. */
    widthFraction: 0.52,
    /** Where the lockup's centre sits, as a fraction of the frame height. The closing words sit at 0.84. */
    centerYFraction: 0.42,
  },
} as const;

/** The two placements, kept as names so a caller can say which one it means. */
export const SPEC_CORNER_MARK = SPEC_BRAND_MARK.corner;
export const SPEC_END_CARD_MARK = SPEC_BRAND_MARK.endCard;

/** The lockup's own aspect ratio, from the committed raster: 640x170. */
export const SPEC_LOCKUP_ASPECT = 170 / 640;

export type BrandMarkPlacement = {
  kind: "corner" | "end-card";
  asset: string;
  widthFraction: number;
};

/** Both placements, in the order the renderer draws them. */
export function brandMarkPlacements(): BrandMarkPlacement[] {
  return [
    { kind: "corner", asset: SPEC_BRAND_MARK.corner.asset, widthFraction: SPEC_BRAND_MARK.corner.widthFraction },
    { kind: "end-card", asset: SPEC_BRAND_MARK.endCard.asset, widthFraction: SPEC_BRAND_MARK.endCard.widthFraction },
  ];
}

/**
 * What is wrong with the mark spec, in sentences a person can act on. Empty means both placements are set
 * and neither can run without the other.
 */
export function brandMarkSpecProblems(): string[] {
  const problems: string[] = [];
  const corner = SPEC_BRAND_MARK.corner;
  const endCard = SPEC_BRAND_MARK.endCard;
  const check = (kind: "corner" | "end-card", asset: string, widthFraction: number) => {
    if (!String(asset ?? "").trim()) problems.push(`${kind}: no asset`);
    else if (!String(asset).endsWith(".png")) {
      problems.push(`${kind}: ${asset} is not a PNG, and ffmpeg cannot decode an SVG`);
    }
    if (!(widthFraction > 0)) problems.push(`${kind}: no width, so nothing would be drawn`);
    if (widthFraction > 0.6) problems.push(`${kind}: ${widthFraction} of the frame width is the whole picture, not a mark`);
  };
  check("corner", corner.asset, corner.widthFraction);
  check("end-card", endCard.asset, endCard.widthFraction);
  if (!(corner.marginFraction > 0)) problems.push("corner: no margin, so the mark would touch the edge");
  if (!(corner.marginFraction < 0.25)) problems.push("corner: a quarter of the frame is a margin, not a corner");
  if (!(endCard.centerYFraction > 0.1 && endCard.centerYFraction < 0.8)) {
    problems.push("end-card: the lockup would land off the card or on the closing words");
  }
  return problems;
}

/** The lockup's box on the closing card, in frame fractions, for the collision check. */
export function endCardMarkBox(): FrameBox {
  const width = SPEC_BRAND_MARK.endCard.widthFraction;
  const height = width * SPEC_LOCKUP_ASPECT;
  return { x: (1 - width) / 2, y: SPEC_BRAND_MARK.endCard.centerYFraction - height / 2, width, height };
}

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
