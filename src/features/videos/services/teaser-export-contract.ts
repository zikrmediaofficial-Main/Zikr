/**
 * Teaser export contract for تيار video cards.
 *
 * Every published video also ships a short muted teaser that plays inside a feed card.
 * The card is 390 CSS px wide, so the burn-in is seen at 0.36x on a 1x display and at
 * 0.72x / 1.08x on a DPR 2 / DPR 3 phone. The failure this file exists to stop is a
 * caption that is legible in the 1080 master and smears in the card, because a stroke
 * below one device pixel is not drawn, it is guessed at by the resampler.
 *
 * Measured on the live file
 *   auto-friday-dua-2026-12-11 (dua preset, bodySizeVertical 59, 1080x1920):
 *     body glyph height 32-38px, median stroke 2px at 1080
 *     at 390 CSS px: 21.3px text, 0.72 device px stroke on 1x, 1.44 on DPR 2
 *   So the platform size fails at 1x and passes on a phone. The number that separates
 *   the two is stroke width, not font size.
 */

/** Frame width the stroke threshold is quoted at. */
export const TEASER_REFERENCE_WIDTH = 1080;

/** Card width the teaser is shown at, in CSS px. */
export const TEASER_DISPLAY_WIDTH_CSS_PX = 390;

/**
 * Minimum median caption stroke, measured on a rendered frame at TEASER_REFERENCE_WIDTH.
 * 3px at 1080 is 1.08px at 390 on a 1x display, the first thickness that survives
 * resampling with an edge left. Measure it as the median horizontal run length of
 * caption pixels across a frame that is showing text.
 */
export const TEASER_MIN_CAPTION_STROKE_PX = 3;

/**
 * Pre-render fallback, for when no frame can be measured: body font as a fraction of
 * frame width. 8.15%, which resolves to 89px at 1080 (the measured floor rounded up to
 * the next whole pixel from 88). A heavier weight reaches the stroke threshold at a
 * smaller size, so the stroke check gates and this is the fallback, not the primary rule.
 */
export const TEASER_MIN_BODY_FONT_RATIO = 0.0815;

/** A teaser is a hook, not an excerpt. Longer than this is a clip. */
export const TEASER_MAX_SECONDS = 15;

/**
 * The eyebrow line above the panel is dropped in teasers. At the dua preset it is
 * titleSizeVertical 47, which measures 25px tall at 1080: 9px at 390, below any floor,
 * and scaling it up with the body font crowds the panel. The card's own text layer
 * carries the title at full resolution, so nothing is lost.
 */
export const TEASER_DROPPED_LAYERS = ["eyebrow"] as const;
export type TeaserDroppedLayer = (typeof TEASER_DROPPED_LAYERS)[number];

export type TeaserCaptionPlan = {
  /** Body font size in px for the teaser's own frame width. */
  bodyFontSize: number;
  /** Characters per caption line after re-pagination at that size. */
  lineChars: number;
  /** Lines per page. */
  linesPerPage: number;
  /** Pages the hook text needs. */
  pages: number;
  /** Layers the teaser must not draw. */
  droppedLayers: readonly TeaserDroppedLayer[];
};

/**
 * Re-paginates a platform caption block for the teaser frame.
 *
 * The platform pagination is authored for bodySizeVertical at 1080 and a panel that is a
 * fixed fraction of frame width, so a bigger font with the same page breaks overflows the
 * panel. Characters per line scale inversely with the font ratio.
 */
export function planTeaserCaptions(input: {
  frameWidth: number;
  platformBodyFontSize: number;
  platformLineChars: number;
  platformLinesPerPage: number;
  panelWidthRatio: number;
  panelHeightRatio: number;
  text: string;
}): TeaserCaptionPlan {
  const bodyFontSize = Math.max(
    Math.ceil(input.frameWidth * TEASER_MIN_BODY_FONT_RATIO),
    input.platformBodyFontSize,
  );
  // Characters per line scale with the panel width and against the font size, so a
  // teaser rendered at a smaller frame with the same absolute font fits fewer of them.
  const frameScale = input.frameWidth / TEASER_REFERENCE_WIDTH;
  const fontScale = input.platformBodyFontSize / bodyFontSize;
  const lineChars = Math.max(8, Math.floor(input.platformLineChars * frameScale * fontScale));
  // Lines per page do not shrink with the font: the panel is a fixed fraction of frame
  // height and the platform page count leaves slack in it. Verified against capacity.
  const panelHeightPx = input.panelHeightRatio * input.frameWidth * (16 / 9);
  const capacityLines = Math.max(1, Math.floor(panelHeightPx / (bodyFontSize * 1.35)));
  const linesPerPage = Math.max(1, Math.min(input.platformLinesPerPage, capacityLines));
  const chars = input.text.replace(/\s+/g, " ").trim().length;
  const pages = Math.max(1, Math.ceil(chars / Math.max(1, lineChars * linesPerPage)));
  return { bodyFontSize, lineChars, linesPerPage, pages, droppedLayers: TEASER_DROPPED_LAYERS };
}

export type StrokeCheck = {
  ok: boolean;
  measuredPx: number;
  requiredPx: number;
  /** What the same stroke becomes at the card's display width on a 1x screen. */
  displayPxAt1x: number;
};

/**
 * The gate the export runs on a rendered teaser frame before the file is allowed out.
 * Measured at whatever width the frame actually is, so a 720 export and a 1080 export
 * are judged on the same rule.
 */
export function checkTeaserCaptionStroke(measuredMedianStrokePx: number, frameWidth: number): StrokeCheck {
  const normalised = measuredMedianStrokePx * (TEASER_REFERENCE_WIDTH / Math.max(1, frameWidth));
  const displayPxAt1x = (measuredMedianStrokePx / Math.max(1, frameWidth)) * TEASER_DISPLAY_WIDTH_CSS_PX;
  return {
    ok: normalised >= TEASER_MIN_CAPTION_STROKE_PX,
    measuredPx: normalised,
    requiredPx: TEASER_MIN_CAPTION_STROKE_PX,
    displayPxAt1x,
  };
}

/**
 * What the eyebrow line is for, on the template being exported.
 *
 * "title" means the eyebrow repeats the card's own heading, so dropping it in the teaser
 * loses nothing: the card draws the title at full resolution next to the video.
 * "attribution" means the eyebrow is where the source is named. Dropping that in a teaser
 * strips the source out of a moving image that will be watched and shared off our page, and
 * attribution is not negotiable anywhere else in this product, so the teaser must not become
 * the one place it silently goes missing.
 */
export type EyebrowRole = "title" | "attribution";

export type TeaserLayerPlan = {
  /** False means this template must not produce a teaser with these layers dropped. */
  allowed: boolean;
  droppedLayers: readonly TeaserDroppedLayer[];
  /** Why, in the words the export log will carry. */
  reason: string;
};

/**
 * Decides which layers a teaser may drop, given what the eyebrow is for.
 *
 * An attribution eyebrow is never dropped. If the export can draw it at teaser scale,
 * `canRenderEyebrow` says so and the teaser proceeds with nothing dropped; if it cannot,
 * the export refuses. Refusing a teaser costs a card its motion. Shipping one that has lost
 * the source costs the source its credit on every copy of the file, and there is no fixing
 * that afterwards.
 */
export function planTeaserLayers(
  eyebrowRole: EyebrowRole,
  options: { canRenderEyebrow?: boolean } = {},
): TeaserLayerPlan {
  if (eyebrowRole === "attribution") {
    if (options.canRenderEyebrow) {
      return {
        allowed: true,
        droppedLayers: [],
        reason: "the eyebrow names the source on this template, so the teaser draws it at teaser scale instead of dropping it",
      };
    }
    return {
      allowed: false,
      droppedLayers: [],
      reason: "the eyebrow names the source on this template and cannot be drawn at teaser scale, so this template must not produce a teaser: losing the source in a file that travels off our page is worse than having no teaser",
    };
  }
  return {
    allowed: true,
    droppedLayers: TEASER_DROPPED_LAYERS,
    reason: "the eyebrow repeats the card's own title, which the card draws at full resolution, so nothing is lost by dropping it here",
  };
}
