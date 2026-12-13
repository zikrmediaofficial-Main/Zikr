/**
 * When the contrast sweep's two instruments disagree, neither of them is a verdict.
 *
 * The sweep measures every element twice: from the computed colour pair ("computed ink") and
 * from the rendered pixels. On identical text they do not return the same number, and the
 * spread is systematic rather than random — the same grey on the same white:
 *
 *   "Quran chapter 6"      computed 4.75:1, pixels 4.36:1   (ink rgb(108,117,114) on rgb(255,255,255))
 *   "Surahs and verses…"   computed 4.80:1, pixels 4.45:1   (ink rgb(94,118,114) on rgb(255,253,250))
 *
 * 0.39 and 0.35 of a ratio point. Anything within that of the 4.5 floor therefore flips on
 * subpixel rendering alone, and a page whose count moves by one or two is reporting the
 * instrument, not the page. On 2026-12-12 a titles-only branch moved "/" from 7 to 9 and was
 * failed for it; one commit later, changing nothing that can move a pixel, the same branch
 * passed.
 *
 * So the gate uses three verdicts instead of a comparison:
 *   - "regression"       the page gained more failures than the instrument can account for;
 *   - "within-tolerance" the gain is no larger than the number of contested elements;
 *   - "contested"        so much of the page is contested that its count cannot be judged.
 *
 * TOLERANCE is set from the two measurements above, not from taste: it sits below the 0.35 and
 * 0.39 spreads the sweep has actually recorded on identical text, so both of those are called
 * contested, and above the sub-0.1 differences that are ordinary rendering. Widening it past
 * 0.35 would make the sweep call its own worst disagreement agreement. The number is per
 * element and in ratio points; the contested COUNT is what the page verdict uses, because
 * counts are what the gate compares.
 */

/** Ratio points by which the two instruments may disagree on one element before it is contested. */
export const TOLERANCE = 0.25;

/** A page is unjudgeable when more than this share of its elements is contested. */
export const CONTESTED_SHARE_LIMIT = 0.25;

/**
 * One element, measured twice.
 * @returns {"agrees"|"contested"} — contested when the readings are further apart than TOLERANCE.
 */
export function judgeElement({ computed, pixels }) {
  if (typeof computed !== "number" || typeof pixels !== "number") return "contested";
  return Math.abs(computed - pixels) > TOLERANCE ? "contested" : "agrees";
}

/**
 * One page, against its baseline.
 * @param {{beforeBelow:number, below:number, contested?:number, elements?:number}} page
 * @returns {{verdict:"same"|"better"|"within-tolerance"|"contested"|"regression", delta:number, contested:number}}
 */
export function judgePageDelta({ beforeBelow, below, contested = 0, elements = 0 }) {
  const delta = below - beforeBelow;
  const contestedCount = Number.isFinite(contested) && contested > 0 ? contested : 0;
  if (delta <= 0) return { verdict: delta < 0 ? "better" : "same", delta, contested: contestedCount };
  if (elements > 0 && contestedCount / elements > CONTESTED_SHARE_LIMIT) {
    return { verdict: "contested", delta, contested: contestedCount };
  }
  if (delta <= contestedCount) return { verdict: "within-tolerance", delta, contested: contestedCount };
  return { verdict: "regression", delta, contested: contestedCount };
}
