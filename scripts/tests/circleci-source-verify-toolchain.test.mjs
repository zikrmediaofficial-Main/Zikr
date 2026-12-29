import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const config = readFileSync(".circleci/config.yml", "utf8");
const sourceStart = config.indexOf("  source-verify:");
assert.notEqual(sourceStart, -1, "CircleCI source-verify job must exist");
const nextJob = config.indexOf("\n  application-build-docs:", sourceStart);
assert.notEqual(nextJob, -1, "CircleCI source-verify block must have a clear boundary");
const sourceVerify = config.slice(sourceStart, nextJob);
const install = sourceVerify.indexOf("Install ffmpeg for the caption render probe");
const verify = sourceVerify.indexOf("pnpm verify:pr");
assert.ok(install !== -1, "source-verify must install ffmpeg");
assert.ok(verify !== -1, "source-verify must run the canonical verification suite");
assert.ok(install < verify, "ffmpeg must be installed before pnpm verify:pr");
assert.ok(sourceVerify.includes("ffmpeg -version"));
assert.ok(sourceVerify.includes("sudo apt-get install -y -qq ffmpeg"));

// Only main and versioned Android release branches need CircleCI's full verification.
// GitHub Actions owns ordinary PR/feature branch validation.
const workflowStart = config.indexOf("  build-and-release:");
const auditStart = config.indexOf("\n  manual-security-audit:", workflowStart);
assert.notEqual(workflowStart, -1, "build-and-release workflow must exist");
assert.notEqual(auditStart, -1, "manual workflow boundary must exist");
const buildWorkflow = config.slice(workflowStart, auditStart);
function jobBlock(jobName, nextJobName) {
  const start = buildWorkflow.indexOf("- " + jobName + ":");
  const end = buildWorkflow.indexOf("- " + nextJobName + ":", start);
  assert.ok(start !== -1 && end !== -1, "expected CircleCI job blocks");
  return buildWorkflow.slice(start, end);
}
const sourceJob = jobBlock("source-verify", "application-build-docs");
assert.ok(sourceJob.includes("branches:\n              only:\n                - main\n                - /^android-release-v"), "source-verify must cover main and versioned Android release branches");
assert.ok(!sourceJob.includes("- /^feat/"), "source-verify must not retain broad feature branch allowlists");
assert.ok(!sourceJob.includes("- /^audit/"), "source-verify must not retain broad audit branch allowlists");
const docsJob = jobBlock("application-build-docs", "android-release-draft");
assert.ok(docsJob.includes("branches:\n              only:\n                - main"), "application-build-docs must run only on main");
assert.ok(!docsJob.includes("- /^"), "application-build-docs must not retain legacy branch allowlists");
console.log("CircleCI runs full verification on main/Android releases only and installs ffmpeg before caption rendering");
