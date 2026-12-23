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
import { stripComments } from "../lib/source-code.mjs";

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
const takeAdmin = indexOf("Take the admin build");
const publicBuild = indexOf("Build the public worker without the admin surface");
const publicDeploy = indexOf("Deploy");
const assetGate = indexOf("Every admin client asset reaches the public asset set");
const proof = indexOf("Prove every admin client asset is served by the public Worker");

// Order matters: the stash has to happen while the admin build is still on disk, and the
// merge has to happen before the public bundle is uploaded, or the uploaded assets are
// missing the files the merge was supposed to add.
assert.ok(keep < adminDeploy, "the admin build's client assets must be kept before the admin Worker is deployed");
assert.ok(publicBuild < merge, "the merge must run after the public build, so it lands in the public build's assets");
assert.ok(merge < publicDeploy, "the merge must run before the public Worker is uploaded");
assert.ok(merge < assetGate, "the full-asset check has to run after the merge, against the merged set");
assert.ok(assetGate < publicDeploy, "the full-asset check has to run before the public Worker is uploaded");
assert.ok(publicDeploy < proof, "the proof has to read the deployed Worker");
assert.ok(takeAdmin < proof, "the admin artifact must be downloaded before the post-deploy proof");
assert.match(
  steps[takeAdmin].body,
  /path: \$\{\{ runner\.temp \}\}\/admin-open-next/,
  "the deploy runner must download the preserved admin build into admin-open-next",
);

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
assert.match(steps[merge].body, /exit "\$missing"/, "the merge must fail when a file the admin build emitted did not arrive");

// `-n` keeps the public copy of a name both builds emitted. That is only safe because the
// name is a content hash, so the merge has to compare the bytes and fail on a difference
// rather than let the public build's file answer the admin build's URL.
assert.match(steps[merge].body, /cmp -s "\$RUNNER_TEMP\/admin-next\//, "the merge must compare a file both builds emitted instead of trusting the name");
assert.match(steps[merge].body, /different content; -n kept the public copy/, "a same-name-different-content file must fail the merge loudly");

// The check that was still missing after the stylesheet proof: a document's <link> and
// <script> tags list the framework chunks, and the chunk that breaks the page lives in the
// webpack chunk map and is fetched at runtime. On 2026-12-11 /admin named
// static/chunks/app/(ar)/layout-77c0477164c81f74.js, the public Worker answered 404, the
// client threw ChunkLoadError, and the panel rendered the global error boundary while the
// stylesheet proof passed. So both the merged set and the deployed Worker are asked for
// every file the admin build emitted, not for one file type.
assert.match(
  steps[assetGate].body,
  /verify-admin-assets-served\.mjs --admin-dir "\$RUNNER_TEMP\/admin-next" --merged \.open-next\/assets\/_next/,
  "the merged set must be checked against every admin client asset",
);
assert.match(
  steps[proof].body,
  /verify-admin-assets-served\.mjs --admin-dir "\$RUNNER_TEMP\/admin-open-next\/assets\/_next" --base/,
  "the proof must read every client asset from the downloaded admin artifact and ask the Worker, not just check stylesheets",
);
assert.match(
  steps[proof].body,
  /\[ ! -d "\$RUNNER_TEMP\/admin-open-next\/assets\/_next" \]/,
  "the post-deploy proof must fail clearly if the downloaded artifact has no client assets",
);
// workers.dev is gone: it was a second public address for the whole site with no
// cache rule and no rate limit, and it is switched off. The proof measures the
// canonical hostname instead, which challenges a runner unless the request carries
// the header the zone's custom ruleset skips on. So the requirement is inverted
// rather than dropped: never the mirror, always the canonical host, and the header
// that makes a runner's request measurable.
assert.doesNotMatch(steps[proof].body, /workers\.dev/, "the proof must not measure the workers.dev mirror, which is disabled");
assert.match(steps[proof].body, /--base https:\/\/zikrmediaofficial\.dpdns\.org/, "the proof must measure the canonical host");
// The token must come from `secrets`, not `vars`. A value supplied through Actions vars is
// not masked in run logs, which is how this token reached a public log at 12:08:56Z on
// 2026-12-13 and had to be rotated. The assertion stays on the deploy job carrying the
// token - that is the part that must not change - and it names the source so the next
// person who is tempted to move it back to vars reads the reason here.
assert.match(
  readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8"),
  /ZIKR_CI_SMOKE_TOKEN: \$\{\{ secrets\.ZIKR_CI_SMOKE_TOKEN \}\}/,
  "the deploy job must carry the CI header token the canonical host skips on, from secrets so it is masked in the logs",
);
assert.match(
  stripComments(readFileSync("scripts/verify-admin-assets-served.mjs", "utf8")),
  /import "\.\/ci-fetch-header\.mjs"/,
  "the asset proof must send the header itself, not rely on a job-level NODE_OPTIONS",
);

console.log("admin-assets-merge-contract: the admin build's assets reach the public Worker and the deploy proves it");
