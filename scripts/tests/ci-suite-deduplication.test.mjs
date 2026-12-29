#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "yaml";

const read = (path) => readFileSync(path, "utf8");
const mirrorSource = read(".github/workflows/ci-mirror.yml");
const gateSource = read(".github/workflows/quality-gate.yml");
const releaseSource = read(".github/workflows/release-finalization.yml");
const mirror = parse(mirrorSource);
const gate = parse(gateSource);

assert.equal(
  mirror.jobs?.["source-verify"],
  undefined,
  "CI Mirror must not start a second source-verify job that repeats the canonical test suite",
);
assert.ok(
  !mirrorSource.includes("pnpm verify:pr"),
  "CI Mirror must not own a second invocation of the canonical verification suite",
);

const verify = gate.jobs?.verify;
assert.ok(verify, "the canonical Quality Gate job must exist");
assert.equal(
  verify.permissions?.statuses,
  "write",
  "only the canonical Quality Gate job needs status-write permission to publish the source-verify release alias",
);
assert.equal(
  verify.permissions?.contents,
  "read",
  "the canonical Quality Gate must retain read-only contents access",
);

const suiteIndex = verify.steps.findIndex((step) =>
  step.name === "Run canonical source and architecture gate" &&
  step.run?.includes("pnpm verify"),
);
assert.ok(suiteIndex >= 0, "the Quality Gate must run the canonical verification command");

const statusIndex = verify.steps.findIndex((step) =>
  step.name === "Publish canonical source-verify release status",
);
assert.ok(statusIndex > suiteIndex, "source-verify status must be published after the canonical suite");
const statusStep = verify.steps[statusIndex];
assert.equal(
  statusStep.if,
  "always() && github.event_name != 'pull_request'",
  "the release alias must be published on main/manual runs, including failed gates, but not on PRs",
);
assert.equal(statusStep.env?.STATUS_CONTEXT, "ci/github: source-verify");
assert.equal(statusStep.env?.TARGET_SHA, "${{ github.sha }}");
assert.match(statusStep.run ?? "", /gh api --method POST/);
assert.match(statusStep.run ?? "", /JOB_STATUS/);

assert.ok(
  releaseSource.includes('"ci/circleci: source-verify": "ci/github: source-verify"'),
  "release-finalization must continue accepting the canonical Quality Gate's source-verify alias",
);

for (const context of ["config-guard", "application-build-docs", "android-release-draft"]) {
  assert.ok(
    mirrorSource.includes(`STATUS_CONTEXT: "ci/github: ${context}"`),
    `CI Mirror must continue publishing the ${context} release status`,
  );
}

console.log("✅ CI suite deduplication and release-status contract passed");
