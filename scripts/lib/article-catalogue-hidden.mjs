/**
 * A row that says published while its file keeps it unpublished is a page a publish cannot reach:
 * the publisher writes the row, the file catalogue decides the listing, and the article never
 * appears. The bake reported this on every build and nobody read the report, so the disagreement
 * now fails the build instead.
 *
 * The list is a ratchet, not a waiver. The slugs known when this was written are in
 * scripts/article-catalogue-hidden-baseline.json and the build passes on exactly those; any new
 * one fails, and a listed slug that stops being hidden fails too, so the baseline can only shrink.
 * Whether the known ones should be published is an editorial decision, and is not taken here.
 */
import { readFileSync } from "node:fs";

export const HIDDEN_BASELINE = "scripts/article-catalogue-hidden-baseline.json";

export function hiddenRowsVerdict({ hidden = [], baseline = [] } = {}) {
  const hiddenSet = new Set((hidden ?? []).map(String));
  const baselineSet = new Set((baseline ?? []).map(String));
  const newOnes = [...hiddenSet].filter((slug) => !baselineSet.has(slug)).sort();
  const healed = [...baselineSet].filter((slug) => !hiddenSet.has(slug)).sort();
  return { ok: newOnes.length === 0 && healed.length === 0, hidden: [...hiddenSet].sort(), newOnes, healed };
}

/** The baseline, or null when it cannot be read: a check with no baseline cannot tell new from known. */
export function readHiddenBaseline(path = HIDDEN_BASELINE) {
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    return Array.isArray(parsed.hidden) ? parsed.hidden.map(String) : null;
  } catch {
    return null;
  }
}
