import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { parse } from "yaml";

// The invariant: a job that runs a script from the repository must check the repository out first.
//
// A job that only calls `gh` or `git ls-remote` needs no working tree, so it can legitimately have no
// checkout. The moment it runs `node scripts/...`, `tsx scripts/...` or `pnpm <something>`, it does,
// and without one the step fails with MODULE_NOT_FOUND on the runner, which is how the deploy's
// freshness gate failed on 2026-12-16 minutes after the script it calls was added to it.
//
// The same class has bitten twice now (#712 was a decision step that imported a repository file with
// no checkout), so it is asserted for every workflow rather than fixed one job at a time.

const WORKFLOWS = readdirSync(".github/workflows")
  .filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"))
  .sort();

const RUNS_A_REPO_SCRIPT = /(^|\s)(node|tsx|pnpm|npx)\s+[^\s]*scripts?\//m;

const offenders = [];
let jobsChecked = 0;

for (const name of WORKFLOWS) {
  const path = `.github/workflows/${name}`;
  let workflow;
  try {
    workflow = parse(readFileSync(path, "utf8"));
  } catch {
    continue; // a workflow that does not exist in this tree is not this check's business
  }
  for (const [jobName, job] of Object.entries(workflow.jobs ?? {})) {
    const steps = job.steps ?? [];
    jobsChecked += 1;
    const runsScript = steps.some((step) => typeof step.run === "string" && RUNS_A_REPO_SCRIPT.test(step.run));
    if (!runsScript) continue;
    const hasCheckout = steps.some((step) => typeof step.uses === "string" && step.uses.startsWith("actions/checkout"));
    if (!hasCheckout) offenders.push(`${path} :: ${jobName}`);
  }
}

assert.ok(jobsChecked > 0, "no workflow jobs were read, so this check would prove nothing");
assert.deepEqual(
  offenders,
  [],
  `jobs that run a repository script without checking the repository out:\n${offenders.join("\n")}`,
);

console.log(`Workflow checkout check passed: ${jobsChecked} jobs read, 0 run a repository script without a checkout.`);
