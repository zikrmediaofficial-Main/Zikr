// The admin panel is served by the zikr-admin Worker, but the `/_next/static/*` URLs its
// HTML carries are answered by the public Worker: wrangler.admin.jsonc routes only /admin*
// and /api/admin*. Each build hashes its own chunks, so without the merge these two steps
// add, every stylesheet and most scripts the panel asks for answer 404.
//
// That is what /admin did on 2026-12-11: it served the admin build's
// `/_next/static/css/ce481a7f8f75ec9f.css`, the public Worker answered 404, and the owner
// got raw HTML with blue underlined links for two hours while every deploy stayed green.
// The deploy check could not see it, because /admin answers 307 whether or not the panel
// can load its stylesheet.
//
// This test keeps the pair in the workflow: the admin build's client assets are kept, the
// public build merges them no-clobber, and the deploy fetches one of them back to prove it.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");

const steps = workflow
  .split("\n      - name: ")
  .slice(1)
  .map((chunk) => ({ name: chunk.split("\n")[0].trim(), body: chunk }));

const indexOf = (name) => {
  const index = steps.findIndex((step) => step.name === name);
  assert.notEqual(index, -1, `the deploy workflow no longer has a step named "${name}"`);
  return index;
};

const keep = indexOf("Keep the admin build's client assets");
const merge = indexOf("Add the admin build's client assets to the public build");
const adminDeploy = indexOf("Deploy the admin worker");
const publicBuild = indexOf("Build the public worker without the admin surface");
const publicDeploy = indexOf("Deploy");
const proof = indexOf("Prove the admin panel's stylesheets resolve");

// Order matters: the stash has to happen while the admin build is still on disk, and the
// merge has to happen before the public bundle is uploaded, or the uploaded assets are
// missing the files the merge was supposed to add.
assert.ok(keep < adminDeploy, "the admin build's client assets must be kept before the admin Worker is deployed");
assert.ok(publicBuild < merge, "the merge must run after the public build, so it lands in the public build's assets");
assert.ok(merge < publicDeploy, "the merge must run before the public Worker is uploaded");
assert.ok(publicDeploy < proof, "the proof has to read the deployed Worker");

// The stash copies the admin build's `_next` tree out of .open-next, because the public
// build overwrites .open-next.
assert.match(
  steps[keep].body,
  /cp -a \.open-next\/assets\/_next\/\. "\$RUNNER_TEMP\/admin-next\/"/,
  "the keep step must copy .open-next/assets/_next into $RUNNER_TEMP/admin-next",
);

// No-clobber is the whole safety of the merge: a file name that both builds emitted is a
// content hash, so the public copy is byte-identical and must not be replaced.
assert.match(
  steps[merge].body,
  /cp -an "\$RUNNER_TEMP\/admin-next\/\." \.open-next\/assets\/_next\//,
  "the merge must copy into .open-next/assets/_next with -n, so the public build's own files are never replaced",
);
assert.doesNotMatch(steps[merge].body, /cp -a "/, "the merge must never overwrite a file the public build emitted");
assert.match(steps[merge].body, /exit "\$missing"/, "the merge must fail when an admin stylesheet did not arrive");

// `-n` keeps the public copy of a name both builds emitted. That is only safe because the
// name is a content hash, so the merge has to compare the bytes and fail on a difference
// rather than let the public build's file answer the admin build's URL.
assert.match(steps[merge].body, /cmp -s "\$RUNNER_TEMP\/admin-next\//, "the merge must compare a file both builds emitted instead of trusting the name");
assert.match(steps[merge].body, /different content; -n kept the public copy/, "a same-name-different-content file must fail the merge loudly");

// The deploy check that was missing: a stylesheet the panel actually asks for, fetched back
// from the deployed Worker.
assert.match(steps[proof].body, /_next\/static\/css\/\$name/, "the proof must fetch the admin stylesheet by name");
assert.match(steps[proof].body, /\[ "\$code" = "200" \] \|\| failed=1/, "the proof must fail the deploy on anything but 200");
assert.match(steps[proof].body, /workers\.dev/, "the proof must not measure the Bot Fight Mode domain, which answers a runner with a challenge");

console.log("admin-assets-merge-contract: the admin build's assets reach the public Worker and the deploy proves it");
