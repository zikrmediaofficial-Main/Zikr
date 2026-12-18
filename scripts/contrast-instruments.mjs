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

/**
 * Whether the camera may go off yet.
 *
 * On 2026-12-13 the same header on /videos measured 6.87:1 in one capture, 3.06:1 in the next
 * and 2.8:1 on rgb(19,14,7) in a third, on a page no diff of the branch touched: a header over
 * a grid of thumbnails that load asynchronously. A value that moves by a factor of two between
 * captures is not measuring the page; it is measuring what had loaded when the shot was taken.
 *
 * So a capture waits for the page to be settled - fonts finished, the images in the viewport
 * complete - and if it is not settled within the budget the capture FAILS rather than being
 * recorded. A half-loaded page has no numbers to report, and reporting them anyway is how a
 * random delta gets chased for a day.
 *
 * A broken image is complete with no pixels; it will never settle and it cannot change again,
 * so it does not hold the camera. Only an image that is still loading does.
 *
 * @param {{fontsLoaded:boolean, pendingImages:number, brokenImages?:number, waitedMs:number, timeoutMs:number}} input
 * @returns {{settled:boolean, reason:string}}
 */
export function settleVerdict({ fontsLoaded, pendingImages, brokenImages = 0, waitedMs = 0, timeoutMs = 0 }) {
  const broken = Number.isFinite(brokenImages) && brokenImages > 0 ? ` (${brokenImages} broken image(s) ignored)` : "";
  if (!fontsLoaded) {
    return { settled: false, reason: `fonts had not finished loading after ${waitedMs}ms of ${timeoutMs}ms${broken}` };
  }
  if (Number.isFinite(pendingImages) && pendingImages > 0) {
    return { settled: false, reason: `${pendingImages} image(s) in the viewport were still loading after ${waitedMs}ms of ${timeoutMs}ms${broken}` };
  }
  return { settled: true, reason: `settled after ${waitedMs}ms${broken}` };
}

/**
 * One line for a delta, naming the backdrop it was measured against.
 *
 * "6.87 -> 3.06" is a number a person can only guess at. "6.87 on rgb(19,14,7) -> 3.06 on
 * rgb(40,40,40)" says the backdrop moved, which is a different finding from the text getting
 * darker. When a side has no backdrop recorded, it says so rather than printing the number
 * alone: an unnamed backdrop is missing data, not agreement.
 *
 * @param {{key:string, before:number, after:number, backdrop?:number[]|null, backdropBefore?:number[]|null}} element
 */
export function describeDelta(element) {
  const rgb = (value) =>
    Array.isArray(value) && value.length === 3 && value.every((channel) => Number.isFinite(channel))
      ? `rgb(${value.map((channel) => Math.round(channel)).join(",")})`
      : null;
  const now = rgb(element?.backdrop);
  const was = rgb(element?.backdropBefore);
  const after = now ? `${element.after} on ${now}` : `${element.after} (backdrop not recorded)`;
  const before = was ? `${element.before} on ${was}` : `${element.before}`;
  // A key that matches more than one element is paired by occurrence, so the line has to say
  // which occurrence it is: five badges under one heading are five lines, not one repeated.
  const occurrence = Number.isInteger(element?.occurrence) ? `#${element.occurrence}` : "";
  // What the element is and where its picture is, so the next reader does not have to hunt a
  // colour that may exist nowhere in the source. A label and a colour pair is a verdict; a tag,
  // a class list and a crop is a fact.
  const what = element?.tag
    ? ` <${element.tag}${element.classes ? ` class="${String(element.classes).slice(0, 120)}"` : ""}>`
    : "";
  const crop = element?.crop ? ` [crop ${element.crop}]` : "";
  return `"${element?.key}${occurrence}"${what} ${before} -> ${after}${crop}`;
}

/**
 * Whether a page's CONTENT has finished arriving, as distinct from its fonts and images.
 *
 * On 2026-12-17 two admin pages - the dashboard and the video request queue - were measured at 34
 * and 50 elements on one build and 196 and 1156 on the previous one, on bytes that changed neither
 * page. Both render their rows from a data read that resolves after the shell paints. The settle
 * check above waits for fonts and viewport images, and a skeleton table has neither pending, so
 * the page looked settled at four percent of its content and was judged clean.
 *
 * So content readiness needs its own verdict, and its own way of failing: a page that never stops
 * growing, or that keeps a `[data-contrast-pending]` marker, is UNMEASURED. It is never a pass.
 * An unmeasured page that reads as clean is the same defect wearing a different hat.
 */
export const contentVerdict = ({ quietSamples = 0, pendingMarker = false, waitedMs = 0, timeoutMs = 6000 }) => {
  if (pendingMarker) return { settled: false, reason: "the page still declares data pending ([data-contrast-pending])" };
  if (quietSamples >= 3) return { settled: true, reason: "three consecutive samples with the same element count" };
  if (waitedMs >= timeoutMs) return { settled: false, reason: `the element count was still moving after ${Math.round(waitedMs / 100) / 10}s` };
  return { settled: false, reason: "still sampling" };
};
