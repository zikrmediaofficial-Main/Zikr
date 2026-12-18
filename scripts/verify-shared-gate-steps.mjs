#!/usr/bin/env node
/**
 * The steps both gates must run, asserted against both workflow files.
 *
 * On 2026-12-18 the deploy gate failed with ENOENT on public/content-bundles/article-files.json.
 * The Quality Gate generated that file and the deploy gate did not, so the same suite passed on a
 * pull request and failed on the commit it had already approved. Nothing noticed, because
 * scripts/verify-deploy-step-presence.mjs asks a different question - whether the steps that EXIST
 * actually executed - and a step that was never added cannot fail it.
 *
 * This asks the other question: is every load-bearing step present in BOTH gates. The list is
 * declared here with the reason each entry exists, and a step is matched by its exact name, so a
 * rename is a failure and not a fresh start. A renamed step is the same drift wearing a different
 * name, and it is the version that survives a well-meaning refactor.
 *
 * Cheap on purpose: two files read, no network, no database, no build. It runs inside `pnpm verify`,
 * which means it runs in the Quality Gate and in the deploy gate - the two things it compares.
 */
import { readFileSync } from "node:fs";
import { parse } from "yaml";

/**
 * Every entry needs a reason. "It is load-bearing" is not a reason; what breaks without it is.
 */
const SHARED_STEPS = [
  {
    name: "Install dependencies",
    why: "every step after it needs the dependency tree; without it the gate reports a missing module as a content failure",
  },
  {
    name: "Generate the content bundles",
    why: "the suite reads public/content-bundles/article-files.json, which is generated rather than committed since the bundle stopped being in git",
  },
  {
    name: "Validate all GitHub Actions workflows",
    why: "a workflow that does not parse cannot run at all, and a broken workflow is invisible until something needs it",
  },
];

const GATES = [
  { file: ".github/workflows/quality-gate.yml", job: "verify", label: "the Quality Gate" },
  { file: ".github/workflows/deploy-cloudflare.yml", job: "gate", label: "the deploy gate" },
];

function stepNames(file, jobName) {
  let doc;
  try {
    doc = parse(readFileSync(file, "utf8"));
  } catch (error) {
    console.error(`[gate-steps] ${file} could not be read or parsed: ${error.message}`);
    process.exit(1);
  }
  const job = doc?.jobs?.[jobName];
  if (!job) {
    console.error(`[gate-steps] ${file} has no job "${jobName}"; the gate this check compares is gone or was renamed.`);
    process.exit(1);
  }
  const names = new Set();
  for (const step of job.steps ?? []) {
    if (typeof step?.name === "string" && step.name.trim()) names.add(step.name.trim());
  }
  return names;
}

const failures = [];
for (const gate of GATES) {
  const names = stepNames(gate.file, gate.job);
  for (const step of SHARED_STEPS) {
    if (!names.has(step.name)) {
      failures.push(
        `${gate.label} (${gate.file}, job "${gate.job}") has no step named "${step.name}". ` +
          `A rename fails this check as well as a deletion, on purpose. Why the step is required: ${step.why}.`,
      );
    }
  }
}

if (failures.length > 0) {
  for (const failure of failures) console.error(`[gate-steps] ${failure}`);
  console.error(
    `[gate-steps] ${failures.length} declared step(s) missing. Add the step to the gate that lacks it, ` +
      `or remove the entry here and say in the same commit why it is no longer load-bearing.`,
  );
  process.exit(1);
}

console.log(`[gate-steps] ${SHARED_STEPS.length} declared steps are present in both gates (${GATES.map((g) => g.job).join(", ")}).`);
