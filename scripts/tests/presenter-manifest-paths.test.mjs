/**
 * A presenter manifest may not name a path from anybody's machine.
 *
 * The six manifests under the rig used to carry 25 distinct absolute paths - /downloads/plate-wide-4k.png,
 * /downloads/tracks6/z3-1.json, /downloads/z3-1-f8d198b3.wav and the rest - because the rig was built on
 * one machine and its manifests were written there. A manifest like that compiles the builder's home
 * directory into the repository, and a rig whose inputs live outside the tree renders in exactly one
 * place. That is the same defect as a gate that describes the tree it assembled rather than the tree
 * it ships.
 *
 * So: every reference is repo-relative, every referenced file exists, and a product is named relative
 * to the rig. This reads the manifests the way build_presenter.py reads them - as JSON, from the files
 * on disk - rather than matching strings in source.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const RIG = "public/video/shows/characters/layl/rig";
const ASSETS = "assets/characters/layl/rig";
const manifests = readdirSync(join(RIG, "manifests")).filter((name) => name.endsWith(".json"));
assert.ok(manifests.length >= 6, `expected the six presenter manifests, found ${manifests.length}`);

const ABSOLUTE = /^(?:\/|~|[A-Za-z]:[\\/])/;
const MACHINE = /\/(?:home|Users|downloads|Downloads|tmp)\//;

function walk(node, visit) {
  if (Array.isArray(node)) return node.forEach((item) => walk(item, visit));
  if (node && typeof node === "object") return Object.entries(node).forEach(([key, value]) => walk(value, visit, key));
  return visit(node, arguments[2]);
}

const referenced = [];

for (const name of manifests) {
  const path = join(RIG, "manifests", name);
  const manifest = JSON.parse(readFileSync(path, "utf8"));

  const visit = (value, key) => {
    if (typeof value !== "string") return;
    assert.doesNotMatch(value, ABSOLUTE, `${name}: "${key}" is an absolute path: ${value}`);
    assert.doesNotMatch(value, MACHINE, `${name}: "${key}" names a directory on somebody's machine: ${value}`);
    if (key === "out") {
      assert.match(value, /^outputs\/[^/]+$/, `${name}: out must be a name under outputs/, got ${value}`);
      return;
    }
    if (/\.(?:png|wav|json|mp4)$/.test(value)) referenced.push({ name, value });
  };

  (function walkAll(node, key) {
    if (Array.isArray(node)) return node.forEach((item) => walkAll(item, key));
    if (node && typeof node === "object") return Object.entries(node).forEach(([k, v]) => walkAll(v, k));
    return visit(node, key);
  })(manifest, null);
}

assert.ok(referenced.length > 0, "the manifests must reference their inputs");

for (const { name, value } of referenced) {
  assert.ok(existsSync(value), `${name} references ${value}, which is not in the repository`);
}

// The inputs themselves are in the tree, so a checkout has everything the rig reads.
for (const dir of ["inputs/plates", "inputs/narration", "inputs/tracks"]) {
  const full = join(ASSETS, dir);
  assert.ok(existsSync(full), `${dir} must be in the repository`);
  assert.ok(readdirSync(full).length > 0, `${dir} must not be empty`);
}

console.log(`presenter-manifest-paths: ok (${manifests.length} manifests, ${referenced.length} references, none absolute)`);
