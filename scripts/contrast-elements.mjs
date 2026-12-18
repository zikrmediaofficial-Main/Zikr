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
  // A key is not unique. It is the section heading plus the element's own text, and a page can
  // carry the same text many times under one heading: /videos has one "داخل ذِكر" badge per card,
  // all under the section title, so five elements share one key. The first version kept the last
  // prior element per key, which paired a badge with whichever badge happened to be last and
  // produced a delta nobody could explain (6.87 -> 3.06 on the same key, five times over).
  //
  // So occurrences are kept in document order on both sides and paired positionally: the first
  // badge with the first badge. It is still a pairing by position rather than by identity, and a
  // page that reorders will pair the wrong ones, which is why the count of collided keys is
  // returned and printed: a positional comparison must say that it is positional.
  const beforeByKey = new Map();
  for (const item of before) {
    if (typeof item?.key !== "string" || item.key === "" || ratioOf(item) === null) return { mode: "count" };
    if (!beforeByKey.has(item.key)) beforeByKey.set(item.key, []);
    beforeByKey.get(item.key).push(item);
  }
  const afterByKey = new Map();
  for (const item of after) {
    if (typeof item?.key !== "string" || item.key === "" || ratioOf(item) === null) return { mode: "count" };
    if (!afterByKey.has(item.key)) afterByKey.set(item.key, []);
    afterByKey.get(item.key).push(item);
  }
  const collided = new Set();
  for (const [key, list] of beforeByKey) if (list.length > 1) collided.add(key);
  for (const [key, list] of afterByKey) if (list.length > 1) collided.add(key);

  const regressions = [];
  const contested = [];
  const settled = [];
  const added = [];
  const addedFailing = [];
  for (const [key, afterList] of afterByKey) {
    const beforeList = beforeByKey.get(key) ?? [];
    const pairs = Math.min(beforeList.length, afterList.length);
    for (let index = 0; index < afterList.length; index += 1) {
      const item = afterList[index];
      const prior = index < pairs ? beforeList[index] : null;
      if (!prior) {
        added.push(key);
        if (item.ratio < thresholdOf(item, floor)) addedFailing.push(key);
        continue;
      }
      const threshold = thresholdOf(item, thresholdOf(prior, floor));
      const wasBelow = prior.ratio < thresholdOf(prior, floor);
      const isBelow = item.ratio < threshold;
      if (!isBelow) continue;
      if (!wasBelow) {
        const crossing = prior.ratio - item.ratio;
        const element = {
          key,
          occurrence: index,
          before: Number(prior.ratio.toFixed(2)),
          after: Number(item.ratio.toFixed(2)),
          threshold,
          backdrop: backdropOf(item),
          backdropBefore: backdropOf(prior),
          // What the element is, and the picture of the box that was measured. A verdict that
          // names only a label and a colour pair cannot be told apart from a bad measurement.
          tag: item.tag ?? null,
          classes: item.classes ?? null,
          crop: item.crop ?? null,
        };
        if (crossing <= tolerance) contested.push(element);
        else regressions.push(element);
        continue;
      }
      if (prior.ratio - item.ratio > tolerance) {
        regressions.push({
          key,
          occurrence: index,
          before: Number(prior.ratio.toFixed(2)),
          after: Number(item.ratio.toFixed(2)),
          threshold,
          backdrop: backdropOf(item),
          backdropBefore: backdropOf(prior),
        });
      }
    }
    if (afterList.length > beforeList.length) continue;
  }
  for (const [key, beforeList] of beforeByKey) {
    const afterCount = afterByKey.get(key)?.length ?? 0;
    for (let index = afterCount; index < beforeList.length; index += 1) settled.push(key);
  }
  return {
    mode: "elements",
    regressions,
    contested,
    settled,
    added,
    addedFailing,
    collided: [...collided],
    common: after.length - added.length,
  };
}
