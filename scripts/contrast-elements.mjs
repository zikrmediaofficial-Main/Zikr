/**
 * The verdict for a page, judged element by element instead of by a total.
 *
 * The gate used to ask one question per page: is the count of below-floor elements higher than
 * the baseline's count? That question is answered by the sweep's two instruments, and on
 * 2026-12-13 it gave two different answers on two unrelated branches: #223 (bidi figures) and
 * #249 (titles) both reported "/" 7 -> 9 and "/en" 8 -> 9, down to the same element counts,
 * 192 -> 187 and 191 -> 186. Branches that share no file cannot cause the same change, so the
 * count was following the element set the preview happened to render, not either branch's CSS.
 * A count cannot say which element moved, and that is the only thing a colour change is
 * answerable for.
 *
 * So when the baseline carries a ratio for every element it measured, the gate compares keys.
 * An element is judged only if it is in both renders. An element that is failing now and was
 * failing before is not a regression because the page's total moved; an element that crossed
 * the floor by less than the two instruments' measured disagreement is contested, not a
 * regression. Everything else falls back to the count rule, so an old baseline or a truncated
 * artifact still fails closed rather than passing by omission.
 */

/** The disagreement measured between the computed-ink and pure-pixel readings, in ratio points. */
export const DEFAULT_TOLERANCE = 0.25;

// A ratio that is not a finite number is missing data, not a very low one: NaN compares false
// against every floor and would read as "above", so it is refused rather than trusted.
const ratioOf = (item) => (Number.isFinite(item?.ratio) ? item.ratio : null);
const thresholdOf = (item, fallback) => (Number.isFinite(item?.threshold) ? item.threshold : fallback);
// The surface the ratio was measured against. Without it a delta is a number to guess at:
// "6.87 -> 3.06" cannot say whether the text got darker or the backdrop moved under it.
const backdropOf = (item) =>
  Array.isArray(item?.bg) && item.bg.length === 3 && item.bg.every((channel) => Number.isFinite(channel))
    ? item.bg.map((channel) => Math.round(channel))
    : null;

/**
 * @param {{before?: unknown, after?: unknown, floor?: number, tolerance?: number}} input
 *   before/after are arrays of {key, ratio, threshold} — every element the sweep measured.
 * @returns {{mode: "count"} | {mode: "elements", regressions: object[], contested: object[], settled: string[], common: number, added: string[]}}
 *   mode "count" means this page cannot be judged element by element and the caller must use
 *   the count rule. It is returned for every gap, never for "nothing changed".
 */
export function compareElements({ before, after, floor = 4.5, tolerance = DEFAULT_TOLERANCE } = {}) {
  if (!Array.isArray(before) || !Array.isArray(after)) return { mode: "count" };
  // A baseline that measured no elements cannot speak for the page, and a preview that measured
  // none has nothing to compare. Both are gaps, not clean pages.
  if (before.length === 0 || after.length === 0) return { mode: "count" };
  const beforeByKey = new Map();
  for (const item of before) {
    if (typeof item?.key !== "string" || item.key === "" || ratioOf(item) === null) return { mode: "count" };
    beforeByKey.set(item.key, item);
  }
  const regressions = [];
  const contested = [];
  const settled = [];
  const added = [];
  const addedFailing = [];
  const afterKeys = new Set();
  for (const item of after) {
    if (typeof item?.key !== "string" || item.key === "" || ratioOf(item) === null) return { mode: "count" };
    afterKeys.add(item.key);
    const prior = beforeByKey.get(item.key);
    if (!prior) {
      added.push(item.key);
      // An element the baseline never measured may be new or may be the same element after a
      // copy change, which moves its text and so its key. The two are not distinguishable from
      // keys alone, so it is named here and the caller decides with the page total: a new
      // failing element that also raises the total is a regression, one that a settled failure
      // offsets is a copy change.
      if (item.ratio < thresholdOf(item, floor)) addedFailing.push(item.key);
      continue;
    }
    const threshold = thresholdOf(item, thresholdOf(prior, floor));
    const wasBelow = prior.ratio < thresholdOf(prior, floor);
    const isBelow = item.ratio < threshold;
    if (!isBelow) continue;
    if (!wasBelow) {
      // It crossed the floor during this change. A crossing smaller than the instruments'
      // disagreement is the instruments, not the change; anything larger is a regression on a
      // named element.
      const crossing = prior.ratio - item.ratio;
      const element = {
        key: item.key,
        before: Number(prior.ratio.toFixed(2)),
        after: Number(item.ratio.toFixed(2)),
        threshold,
        backdrop: backdropOf(item),
        backdropBefore: backdropOf(prior),
      };
      if (crossing <= tolerance) contested.push(element);
      else regressions.push(element);
      continue;
    }
    // Failing before and failing now: the page's total moving is not this element getting worse.
    if (prior.ratio - item.ratio > tolerance) {
      regressions.push({
        key: item.key,
        before: Number(prior.ratio.toFixed(2)),
        after: Number(item.ratio.toFixed(2)),
        threshold,
        backdrop: backdropOf(item),
        backdropBefore: backdropOf(prior),
      });
    }
  }
  for (const key of beforeByKey.keys()) if (!afterKeys.has(key)) settled.push(key);
  return {
    mode: "elements",
    regressions,
    contested,
    settled,
    added,
    addedFailing,
    common: after.length - added.length,
  };
}
