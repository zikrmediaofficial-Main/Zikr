// Every unconditional deploy step that is already on the base branch must have actually executed.
//
// On 2026-12-15 a merge went in with a deploy step that had never run anywhere, and the workflow
// was green because a step that does not execute cannot fail. The step name is the only thing that
// survives between the file and the run, so this compares the two.
//
// Five decisions worth knowing before changing this:
//
//   1. Only unconditional steps are enforced. A step with an `if:` is meant to be skipped on most
//      runs (a rollback, a failure notice), so its absence proves nothing. It is still listed, so a
//      rename is visible.
//   2. A step is enforced only once a sampled run's own commit contains it. Presence is read from
//      the workflow at each sampled run's head commit, not from the base branch: the base branch
//      moves ahead of the sample, so a step merged today is "on main" while every run in the
//      sample predates it, and comparing against the base branch reds every PR until a deploy
//      happens to succeed. That happened on 2026-12-16 and made this check unable to pass at all.
//      A step that no sampled commit contains is reported as "not shipped yet", which is the fact
//      someone should know before merging. A step that a sampled commit does contain and its run
//      did not execute is the failure this check exists for.
//   3. It fails OPEN. If the API cannot be read - no token, rate limit, network - it prints a loud
//      warning and exits 0. A check that cannot verify must not block a deploy it never looked at;
//      it must be visible in the run so someone notices it stopped verifying.
//   4. The sample is bounded and the bound is printed, with every run it read named. The conclusion
//      is "never executed in these N runs", never "never executed".
//   5. Names are compared with hyphens and asterisks removed. GitHub masks registered secret values
//      inside step names in the API response, and the same step comes back as "Post-deploy load
//      check", "Post***deploy load check" or "Postdeploy load check" depending on the run. A rename
//      that only adds or removes a hyphen is therefore not caught, which is the price of not
//      reporting every masked name as a rename.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parse } from "yaml";

const WORKFLOW = ".github/workflows/deploy-cloudflare.yml";
const SAMPLE = Number(process.env.DEPLOY_STEP_SAMPLE ?? 5);
const REPO = process.env.GITHUB_REPOSITORY ?? "zikrmediaofficial-Main/Zikr";
const TOKEN = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? "";
const BASE_REF = process.env.DEPLOY_STEP_BASE ?? "origin/main";

// GitHub's own steps are not part of this workflow's contract.
const BUILT_IN = [/^Set up job$/, /^Complete job$/, /^Post /, /^Run /, /^Checkout$/, /^Cache /];

const warn = (message) => console.log(`::warning::${message}`);
const note = (message) => console.log(message);
const normalise = (name) => name.replace(/[*\-]/g, "").replace(/\s+/g, " ").trim();

export function stepsOf(source) {
  const workflow = parse(source);
  const steps = [];
  for (const [jobName, job] of Object.entries(workflow.jobs ?? {})) {
    for (const step of job.steps ?? []) {
      if (typeof step.name !== "string") continue; // a `uses:` step with no name carries no identity
      // A step inside a job that carries its own `if:` cannot run on a run that skips the job, so it
      // is conditional in the same sense a step with its own `if:` is. Without this, the guard-proof
      // job - which only runs for a non-main dispatch - made its step look unconditional and failed
      // every pull request the moment a successful deploy landed in the sample (2026-12-16).
      steps.push({
        job: jobName,
        name: step.name,
        conditional: step.if !== undefined || job.if !== undefined,
      });
    }
  }
  return steps;
}

// The base file comes from git when the checkout has the branch, and from the API when it does not.
// A CI checkout is often shallow and has no origin/main, and falling back to "everything is new"
// would leave this check reporting success while enforcing nothing.
async function baseSteps() {
  try {
    return stepsOf(execFileSync("git", ["show", `${BASE_REF}:${WORKFLOW}`], { encoding: "utf8" }));
  } catch {
    // fall through to the API
  }
  try {
    const branch = BASE_REF.replace(/^origin\//, "");
    const file = await api(`/repos/${REPO}/contents/${WORKFLOW}?ref=${branch}`);
    return stepsOf(Buffer.from(file.content, "base64").toString("utf8"));
  } catch (error) {
    warn(`could not read ${WORKFLOW} at ${BASE_REF} by git or by API (${error.message}), so every declared step is treated as new and nothing is enforced`);
    return [];
  }
}

async function api(path) {
  const response = await fetch(`https://api.github.com${path}`, {
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "zikr-deploy-step-presence",
    },
  });
  if (!response.ok) throw new Error(`${path} -> HTTP ${response.status}`);
  return response.json();
}

// The workflow as it existed at one commit. A run can only have executed the steps its own commit
// declared, so presence is asked of that commit rather than of the branch, which has moved on.
async function stepsAtCommit(sha) {
  try {
    const file = await api(`/repos/${REPO}/contents/${WORKFLOW}?ref=${sha}`);
    return stepsOf(Buffer.from(file.content, "base64").toString("utf8"));
  } catch {
    // fall through to git, which only helps when the checkout happens to have the commit
  }
  try {
    return stepsOf(execFileSync("git", ["show", `${sha}:${WORKFLOW}`], { encoding: "utf8" }));
  } catch (error) {
    warn(`could not read ${WORKFLOW} at ${sha} (${error.message}), so that run cannot establish whether a step existed in its commit`);
    return null;
  }
}

async function sampledRuns() {
  const runs = await api(
    `/repos/${REPO}/actions/workflows/deploy-cloudflare.yml/runs?status=success&per_page=${SAMPLE}`,
  );
  const sample = (runs.workflow_runs ?? []).slice(0, SAMPLE);
  if (sample.length === 0) throw new Error("no successful runs of the deploy workflow were returned");

  const samples = [];
  for (const run of sample) {
    const label = `${run.id}@${run.head_sha.slice(0, 8)}`;
    const executed = new Set();
    const jobs = await api(`/repos/${REPO}/actions/runs/${run.id}/jobs?per_page=100`);
    for (const job of jobs.jobs ?? []) {
      for (const step of job.steps ?? []) {
        if (step.conclusion === "success") executed.add(normalise(step.name));
      }
    }
    const tree = await stepsAtCommit(run.head_sha);
    samples.push({
      label,
      sha: run.head_sha.slice(0, 8),
      executed,
      declared: tree === null ? null : new Set(tree.map((step) => normalise(step.name))),
    });
  }
  return samples;
}

/**
 * The decision, separated from the reading so it can be exercised without the API.
 *
 * A declared step is unexecuted in two different ways, and only one of them is a defect:
 *   - no sampled commit declares it, so no run could have executed it. Not shipped yet.
 *   - some sampled commit declares it and that run did not execute it. That is the failure.
 */
export function evaluate({ declared, baseNames, sample }) {
  const containing = (key) => sample.filter((run) => run.declared?.has(key)).map((run) => run.label);
  const executedIn = (key) => sample.filter((run) => run.executed.has(key)).map((run) => run.label);

  const rows = declared.map((step) => {
    const key = normalise(step.name);
    return {
      step,
      key,
      containing: containing(key),
      executed: executedIn(key),
    };
  });

  const neverExecuted = rows.filter((row) => row.executed.length === 0);
  const missing = neverExecuted
    .filter((row) => row.containing.length > 0 && !row.step.conditional)
    .map((row) => ({ ...row.step, containing: row.containing }));
  const conditionalMissing = neverExecuted
    .filter((row) => row.containing.length > 0 && row.step.conditional)
    .map((row) => ({ ...row.step, containing: row.containing }));
  const notShipped = neverExecuted
    .filter((row) => row.containing.length === 0)
    .map((row) => ({ ...row.step, onBase: baseNames.has(row.key) }));

  const declaredKeys = new Set(rows.map((row) => row.key));
  const executedKeys = new Set(sample.flatMap((run) => [...run.executed]));
  const gone = [...executedKeys].filter(
    (name) => !declaredKeys.has(name) && !BUILT_IN.some((pattern) => pattern.test(name)),
  );

  return { missing, conditionalMissing, notShipped, gone, executedCount: executedKeys.size, declaredCount: declaredKeys.size };
}

async function main() {
  let head;
  try {
    head = stepsOf(readFileSync(WORKFLOW, "utf8"));
  } catch (error) {
    // An unreadable or unparsable workflow is a different check's job; failing here would report it
    // twice with a misleading message.
    warn(`could not read ${WORKFLOW}: ${error.message}`);
    return;
  }

  if (!TOKEN) {
    warn("no GITHUB_TOKEN available, so the deploy step names were not compared against real runs. Nothing was verified.");
    return;
  }

  let sample;
  try {
    sample = await sampledRuns();
  } catch (error) {
    warn(`could not read recent deploy runs, so the step names were not verified: ${error.message}`);
    return;
  }

  note(`Sampled ${sample.length} successful deploy runs (bound DEPLOY_STEP_SAMPLE=${SAMPLE}): ${sample.map((run) => run.label).join(", ")}`);
  const unreadable = sample.filter((run) => run.declared === null);
  if (unreadable.length > 0) {
    warn(`the workflow could not be read at ${unreadable.map((run) => run.label).join(", ")}, so those runs cannot show whether a step existed in their commit`);
  }

  const base = await baseSteps();

  // Normalising away hyphens to beat the mask has one failure mode, and it fails towards a false
  // PASS: two distinct base-branch steps whose names differ only by a hyphen collapse to one key,
  // and a step that never ran can then be matched against a similarly named step that did. The
  // relaxation is only safe once a collision cannot happen - so if any normalised key maps to more
  // than one declared name, stop and name both. That is an ambiguity in the surface, not a rename.
  const byKey = new Map();
  for (const step of base) {
    const key = normalise(step.name);
    if (!byKey.has(key)) byKey.set(key, new Set());
    byKey.get(key).add(step.name);
  }
  const collisions = [...byKey.entries()].filter(([, names]) => names.size > 1);
  if (collisions.length > 0) {
    for (const [key, names] of collisions) {
      console.error(
        `::error::two steps on ${BASE_REF} normalise to the same key "${key}": ${[...names].map((name) => `"${name}"`).join(" and ")}. A step that never ran could be matched against the other one, so this check cannot verify anything until they are distinguishable.`,
      );
    }
    process.exit(1);
  }

  const baseNames = new Set(base.map((step) => normalise(step.name)));
  const verdict = evaluate({ declared: head, baseNames, sample });
  const { missing, conditionalMissing, notShipped, gone } = verdict;

  note(`\nDeclared in the file: ${verdict.declaredCount}. Executed in the sample: ${verdict.executedCount}.`);

  if (notShipped.length > 0) {
    note("\nNot in the tree of any sampled run, so no run could have executed it yet - it will not have run until it ships:");
    for (const step of notShipped) {
      note(`  ${step.job} :: ${step.name}${step.conditional ? " (conditional)" : ""}${step.onBase ? " (already on the base branch, newer than every sampled run)" : ""}`);
    }
  }
  if (conditionalMissing.length > 0) {
    note("\nConditional and not executed in the sample, which is what conditional means:");
    for (const step of conditionalMissing) note(`  ${step.job} :: ${step.name}`);
  }
  if (gone.length > 0) {
    note("\nExecuted in the sample, no longer in the file (renamed or removed):");
    for (const name of gone) note(`  ${name}`);
  }

  if (missing.length > 0) {
    for (const step of missing) {
      console.error(
        `::error::${step.job} :: "${step.name}" is unconditional in ${step.containing.join(", ")} and never executed in the sampled runs. A step that does not run cannot fail, so nothing has verified it.`,
      );
    }
    process.exit(1);
  }

  if (base.length === 0) {
    warn(`no base version of ${WORKFLOW} was available, so nothing was enforced: every step was treated as new.`);
    return;
  }
  note(`\nEvery unconditional step that a sampled run's own commit declared executed in at least one of the sampled runs.`);
}

import { pathToFileURL } from "node:url";

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) await main();
