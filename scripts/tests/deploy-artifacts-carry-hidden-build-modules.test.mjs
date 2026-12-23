// The artifact is the tree, and a tree is not uploaded until its dot-directories are.
//
// On 2026-12-23 run 51283925255 deployed the public Worker from a complete artifact and then failed
// to deploy the admin Worker from an incomplete one:
//
//   Could not resolve "./.build/durable-objects/queue.js" imported by .open-next/worker.js
//
// .build is a dot-directory, and actions/upload-artifact skips those unless the step sets
// include-hidden-files: true. The public upload had the flag - it was carried over from the single
// upload that existed before the build moved into its own job - and the admin upload, written fresh,
// did not. Production ended up serving two different commits: the public Worker on the new one, the
// admin Worker on the old one.
//
// Two properties are asserted here, and they fail in different ways:
//
//   1. every tree artifact sets include-hidden-files, so the transfer cannot silently truncate;
//   2. the ship job checks what it downloaded before it uploads anything to production, so a
//      truncated artifact cannot half-deploy even if the first property is broken again.
//
// What "complete" means is not a list in this file. It is read from the worker's own import lines
// by scripts/assert-build-carries-its-imports.mjs, which both workflow steps run.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";

const workflow = parseYaml(readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8"));
const build = workflow.jobs?.build;
const deploy = workflow.jobs?.deploy;
assert.ok(build, "the build job must exist: it is what produces the two trees");
assert.ok(deploy, "the ship job must exist");

const steps = (job) => job.steps ?? [];
const nameOf = (step) => String(step.name ?? step.uses ?? "");
const runOf = (step) => String(step.run ?? "");

const uploads = steps(build).filter((step) => String(step.uses ?? "").includes("upload-artifact"));

// 1. both trees, both carrying their dot-directories
for (const artifact of ["open-next-build", "open-next-admin"]) {
  const step = uploads.find((candidate) => candidate.with?.name === artifact);
  assert.ok(step, `the build job must upload "${artifact}"`);
  assert.equal(
    step.with?.["include-hidden-files"],
    true,
    `"${artifact}" must set include-hidden-files: true. Without it actions/upload-artifact drops every dot-file and dot-directory, and .open-next/.build/durable-objects is one - which is how the admin Worker lost the modules it imports.`,
  );
}

// 2. the build checks its own trees before spending minutes uploading them
const buildAssertIndex = steps(build).findIndex((step) => runOf(step).includes("assert-build-carries-its-imports.mjs"));
assert.ok(buildAssertIndex >= 0, "the build job must run scripts/assert-build-carries-its-imports.mjs on both trees");
const firstUploadIndex = steps(build).findIndex((step) => step.with?.name === "open-next-build");
assert.ok(buildAssertIndex < firstUploadIndex, "the build must assert completeness before the uploads, not after");

// 3. the ship job checks what it downloaded, before the first production write
const shipSteps = steps(deploy);
const lastDownloadIndex = shipSteps.map((step) => String(step.uses ?? "").includes("download-artifact")).lastIndexOf(true);
assert.ok(lastDownloadIndex >= 0, "the ship job must take the two artifacts");
const shipAssertIndex = shipSteps.findIndex((step) => runOf(step).includes("assert-build-carries-its-imports.mjs"));
assert.ok(shipAssertIndex >= 0, "the ship job must assert that both builds arrived complete");
assert.ok(shipAssertIndex > lastDownloadIndex, "the check must run on what was downloaded, so it comes after the downloads");
const deployIndex = shipSteps.findIndex((step) => step.name === "Deploy");
assert.ok(deployIndex >= 0, "the ship job must still deploy");
assert.ok(
  shipAssertIndex < deployIndex,
  "the check must come before the first upload to production: on 2026-12-23 the public Worker shipped from a complete artifact and the admin Worker failed from an incomplete one, which left production serving two commits",
);

// 4. the checker itself is in the tree, and both steps point at the one script
assert.ok(existsSync("scripts/assert-build-carries-its-imports.mjs"), "the completeness checker must exist where both steps run it");

console.log("✅ Both build artifacts carry their dot-directories, and the ship job checks what it downloaded before it ships anything");
