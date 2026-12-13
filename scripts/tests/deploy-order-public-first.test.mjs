// The admin Worker serves /admin from a build whose client chunks live in the public
// Worker's asset set. Deploying the admin Worker first leaves a window, minutes long,
// where its HTML asks for chunks the public Worker has not shipped yet: /admin answers the
// global error boundary with a ChunkLoadError. That happened twice on 2026-12-11 and once
// more on 2026-12-12, and it took the panel away from the owner each time.
//
// The public asset set is a superset (the admin build's client assets are merged into it
// and old chunks are kept), so public-first can never leave a page asking for a chunk
// nobody serves. This pins the order, because the order is the fix.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
const steps = [...workflow.matchAll(/^ {6}- name: (.+)$/gm)].map((match) => match[1].trim());
const at = (name) => {
  const index = steps.indexOf(name);
  assert.notEqual(index, -1, `the deploy job must still have a step named "${name}"`);
  return index;
};

const buildAdmin = at("OpenNext build");
const keepAssets = at("Keep the admin build's client assets");
const preserveAdmin = at("Preserve the admin build");
const restoreTree = at("Restore the full tree for the public build");
const buildPublic = at("Build the public worker without the admin surface");
const mergeAssets = at("Add the admin build's client assets to the public build");
const deployPublic = at("Deploy");
const restoreAdmin = at("Restore the admin build for its deploy");
const deployAdmin = at("Deploy the admin worker");
const provisionAdmin = at("Provision the admin Worker's service-role key");
const probeAdmin = at("Prove the admin Worker can read its data");

assert.ok(buildAdmin < keepAssets, "the admin build must exist before its client assets are kept");
assert.ok(keepAssets < preserveAdmin, "the client assets are kept out of the admin build before it is preserved");
assert.ok(preserveAdmin < restoreTree, "the admin build must be preserved before the public build overwrites .open-next");
assert.ok(restoreTree < buildPublic && buildPublic < mergeAssets, "the public build must be merged with the admin assets before it is deployed");
assert.ok(mergeAssets < deployPublic, "the admin assets must be merged into the public build before that build deploys");
assert.ok(deployPublic < restoreAdmin, "the public Worker deploys first: it carries the asset set the admin HTML references");
assert.ok(restoreAdmin < deployAdmin, "the admin build is restored immediately before its deploy");
assert.ok(deployAdmin < provisionAdmin && provisionAdmin < probeAdmin, "the admin Worker is deployed, then provisioned, then probed");

console.log("deploy-order-public-first: the public Worker ships the asset set before the admin Worker ships HTML that needs it");
