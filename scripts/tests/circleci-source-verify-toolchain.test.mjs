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
const postgresInstall = sourceVerify.indexOf("Install PostgreSQL client for database-path contract tests");
assert.ok(postgresInstall !== -1, "source-verify must install the PostgreSQL client");
assert.ok(postgresInstall < verify, "psql must be installed before pnpm verify:pr");
assert.ok(sourceVerify.includes("postgresql-client"), "source-verify must install postgresql-client");
assert.ok(sourceVerify.includes('ZIKR_TEST_CONCURRENCY: "4"'), "source-verify must request bounded parallel test workers");

// GitHub Actions owns ordinary feature/audit PR validation. CircleCI retains the
// explicit Phase 0 safety-remediation and generated offline snapshot refs, controlled
// release-preflight refs, main, and Android release refs.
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
for (const ref of [
  "                - main",
  "- /^android-release-v",
  "/^fix\\/production-web-release-optional-aasa-20261120$/",
  "/^fix\\/android-release-signed-tag-gate-20261121$/",
  "/^codex\\/zikr-comprehensive-repair-safety-20261110$/",
  "/^automation\\/offline-content-snapshot$/",
  "/^fix\\/android-release-draft-single-owner-20261110$/",
]) {
  assert.ok(sourceJob.includes(ref), "source-verify must retain required branch filter: " + ref);
}
assert.ok(!sourceJob.includes("- /^feat"), "source-verify must not retain broad feature branch allowlists");
assert.ok(!sourceJob.includes("- /^audit"), "source-verify must not retain broad audit branch allowlists");
const docsJob = jobBlock("application-build-docs", "android-release-draft");
assert.ok(docsJob.includes("                - main"), "application-build-docs must run on main");
assert.ok(docsJob.includes("/^fix\\/production-web-release-optional-aasa-20261120$/"), "application-build-docs must validate the controlled web release branch");
assert.ok(docsJob.includes("/^fix\\/android-release-signed-tag-gate-20261121$/"), "application-build-docs must validate the controlled Android release branch");
assert.ok(docsJob.includes("/^codex\\/zikr-comprehensive-repair-safety-20261110$/"), "application-build-docs must validate the Phase 0 safety-remediation branch");
assert.ok(docsJob.includes("/^automation\\/offline-content-snapshot$/"), "application-build-docs must validate the generated offline snapshot branch");
assert.ok(docsJob.includes("/^fix\\/android-release-draft-single-owner-20261110$/"), "application-build-docs must validate the single-owner Android release preflight branch");
assert.ok(!docsJob.includes("- /^feat"), "application-build-docs must not retain broad feature branch allowlists");
assert.ok(!docsJob.includes("- /^audit"), "application-build-docs must not retain broad audit branch allowlists");
console.log("CircleCI heavy jobs keep main and controlled release refs only, and source-verify installs ffmpeg");
