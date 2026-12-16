#!/usr/bin/env node
/**
 * setup-node v5 asks for pnpm before anything has installed it.
 *
 * actions/setup-node v5 turns the package-manager cache on by default. It reads the manager
 * from package.json's "packageManager" field - pnpm here - and then looks for a pnpm
 * executable. In a job that has not installed pnpm yet, setup-node itself fails with
 * "Unable to locate executable file: pnpm" and every step after it is skipped. That is what
 * error-rate-nightly, static-freshness-nightly and video-master-retention have done on every
 * fire. In a list of red squares it is indistinguishable from a workflow reporting a real
 * problem, which is why it survived.
 *
 * The rule is structural, not a string match on "pnpm":
 *   - a setup-node step at major version 5 must either set package-manager-cache: false,
 *     or have pnpm/action-setup earlier in the same job;
 *   - setup-node at any other major is left alone (v7 is what the rest of the repo uses and
 *     it does not do this).
 * preview-contrast.yml already documents the same thing in a comment and sets the flag.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const WORKFLOW_DIR = ".github/workflows";
const SETUP = "pnpm/action-setup";

const files = readdirSync(WORKFLOW_DIR).filter(name => /\.ya?ml$/.test(name)).sort();
if (files.length === 0) {
  console.error("workflow setup-node guard: no workflow files found, so this check verified nothing");
  process.exit(1);
}

const failures = [];
let setupNodeSteps = 0;

const majorOf = uses => {
  const match = /^actions\/setup-node@v?(\d+)/.exec(String(uses || ""));
  return match ? Number(match[1]) : null;
};

for (const file of files) {
  const text = readFileSync(join(WORKFLOW_DIR, file), "utf8");
  let doc;
  try {
    doc = parse(text);
  } catch (error) {
    failures.push({ file, job: "(whole file)", reason: "not valid YAML: " + error.message });
    continue;
  }
  const jobs = doc && doc.jobs ? doc.jobs : {};
  for (const [jobName, job] of Object.entries(jobs)) {
    const steps = Array.isArray(job.steps) ? job.steps : [];
    steps.forEach((step, index) => {
      const major = majorOf(step && step.uses);
      if (major === null) return;
      setupNodeSteps += 1;
      if (major !== 5) return;
      const withBlock = (step && step.with) || {};
      const cacheOff =
        String(withBlock["package-manager-cache"]) === "false" ||
        String(withBlock["package-manager-cache"]) === "'false'";
      if (cacheOff) return;
      const pnpmBefore = steps
        .slice(0, index)
        .some(earlier => String(earlier && earlier.uses ? earlier.uses : "").includes(SETUP));
      if (!pnpmBefore) {
        failures.push({
          file,
          job: jobName,
          reason:
            "actions/setup-node@v5 without package-manager-cache: false and no " + SETUP +
            " before it, so setup-node looks for pnpm before anything installs it",
        });
      }
    });
  }
}

console.log(
  "workflow setup-node guard: " + files.length + " workflow files, " + setupNodeSteps +
  " setup-node steps checked for the v5 pnpm cache lookup",
);

for (const item of failures) console.error("  " + item.file + " job " + item.job + ": " + item.reason);

if (failures.length > 0) {
  console.error("workflow setup-node guard FAILED: " + failures.length + " job(s) would die in setup-node.");
  process.exit(1);
}

console.log("workflow setup-node guard passed: no job asks setup-node v5 for a pnpm it has not installed.");
