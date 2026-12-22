import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { mergeVariantManifest, pruneVariantManifest } from "../ci/merge-variant-manifest.mjs";
import { stripComments } from "../lib/source-code.mjs";

// The defect this pins, in the words of the run that produced it: build-image-variants.mjs scanned
// whatever was checked out and rewrote the manifest from what it found, so a run in a sparse checkout
// dropped every entry outside that set - 67 of them, for tiyar, kids, promos and work - and
// image-loader-contract stayed green, because it only checks that images HAVE entries, never that the
// entries are still all there. A silent deletion under a green check.

const entry = (widths = [320]) => ({ widths, width: 800, height: 800 });

// THE CASE THAT HAPPENED: a scan of one directory against a manifest that knows three.
const full = { "/video/a.png": entry(), "/tiyar/b.png": entry(), "/kids/c.png": entry() };
const partialScan = { "/video/a.png": entry() };
const merged = mergeVariantManifest(full, partialScan);
assert.deepEqual(Object.keys(merged.merged).sort(), ["/kids/c.png", "/tiyar/b.png", "/video/a.png"], "no entry the builder did not scan for is dropped");
assert.deepEqual(merged.retained, ["/kids/c.png", "/tiyar/b.png"], "and the ones it could not see are named, not silently kept");
assert.deepEqual(merged.added, []);
assert.deepEqual(merged.updated, []);

// A new source is added, and an existing one whose sizes changed is updated - the merge is not a freeze.
const grown = mergeVariantManifest(full, { "/video/a.png": entry([320, 640]), "/promos/d.png": entry() });
assert.deepEqual(grown.added, ["/promos/d.png"]);
assert.deepEqual(grown.updated, ["/video/a.png"]);
assert.deepEqual(grown.retained, ["/kids/c.png", "/tiyar/b.png"]);
assert.equal(Object.keys(grown.merged).length, 4);

// A merge that changes nothing is byte-identical, so the diff only ever shows real work.
const same = mergeVariantManifest(full, full);
assert.deepEqual(same.merged, Object.fromEntries(Object.keys(full).sort().map((k) => [k, full[k]])));
assert.deepEqual(same.retained, []);

// Deleting is possible, and only on purpose.
assert.deepEqual(Object.keys(pruneVariantManifest(merged.merged, merged.retained)).sort(), ["/video/a.png"]);

// A manifest that does not exist yet is not an error: the first run writes what it scanned.
assert.deepEqual(Object.keys(mergeVariantManifest({}, partialScan).merged), ["/video/a.png"]);
assert.deepEqual(mergeVariantManifest(null, null).merged, {});

// The builder must go through the merge, and the contract must have a floor. Without the floor the
// merge could be removed later and nothing would notice, which is how this got in.
const builder = stripComments(readFileSync("scripts/build-image-variants.mjs", "utf8"));
assert.match(builder, /mergeVariantManifest\(previous, manifest\)/, "the builder must merge, not replace");
assert.doesNotMatch(builder, /writeFileSync\(MANIFEST, JSON\.stringify\(manifest,/, "it must not write the scanned set straight out");
assert.match(builder, /--prune/, "dropping an entry is a decision, so it is a flag");

const contract = stripComments(readFileSync("scripts/tests/image-loader-contract.test.mjs", "utf8"));
assert.match(contract, /MANIFEST_ENTRY_FLOOR/, "the contract must carry a floor, so the manifest cannot shrink under a green check");

console.log("variant manifest: a run in a partial checkout cannot delete another area's entries");
