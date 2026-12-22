#!/usr/bin/env node
/**
 * Merge a scanned variant manifest into the committed one, instead of replacing it.
 *
 * build-image-variants.mjs used to write the manifest from whatever sources it found in the working
 * tree. In a sparse checkout that is a subset, so a run that was only asked to size a new character's
 * sheets rewrote the manifest without tiyar, kids, promos and work - 67 entries gone - and the
 * contract test stayed green, because it only checks that images HAVE entries, never that the entries
 * are still all there. A silent deletion under a green check is worse than a red one.
 *
 * The rule now: an entry the builder did not scan for is never dropped. It is retained and reported.
 * A source that genuinely stops existing is removed deliberately, by hand or with --prune, not as a
 * side effect of where the checkout happened to be pointed.
 */

/**
 * @param {Record<string, unknown>} previous the committed manifest
 * @param {Record<string, unknown>} scanned entries the builder produced this run
 * @returns {{merged: Record<string, unknown>, added: string[], updated: string[], retained: string[]}}
 */
export function mergeVariantManifest(previous, scanned) {
  const before = previous && typeof previous === "object" && !Array.isArray(previous) ? previous : {};
  const now = scanned && typeof scanned === "object" && !Array.isArray(scanned) ? scanned : {};
  const merged = { ...before };
  const added = [];
  const updated = [];
  for (const [key, value] of Object.entries(now)) {
    if (!(key in before)) added.push(key);
    else if (JSON.stringify(before[key]) !== JSON.stringify(value)) updated.push(key);
    merged[key] = value;
  }
  // Sorted, so a merge that changes nothing produces a byte-identical file and the diff stays honest.
  const ordered = {};
  for (const key of Object.keys(merged).sort()) ordered[key] = merged[key];
  const retained = Object.keys(before).filter((key) => !(key in now)).sort();
  return { merged: ordered, added: added.sort(), updated: updated.sort(), retained };
}

/** Drop the retained entries, for the one case that is meant to: a source that really is gone. */
export function pruneVariantManifest(merged, retained) {
  const out = { ...merged };
  for (const key of retained) delete out[key];
  return out;
}
