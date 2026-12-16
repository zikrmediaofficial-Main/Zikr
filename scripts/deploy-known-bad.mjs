#!/usr/bin/env node
/**
 * Which failed post-deploy load check may block a deploy.
 *
 * The gate refuses to deploy a commit whose load check failed and rolled both Workers back: a
 * rollback cannot undo a commit, so the commit has to be reverted, fixed, or cleared. That reason
 * is only true when a rollback actually ran.
 *
 * On 2026-12-16 it was not true twice. A load check failed writing its own output, and a second one
 * failed for having nothing to judge because its deploy run had deployed nothing; neither rollback
 * job ran, and both were still treated as commits that had been rolled back, which refused every
 * deploy of main. The sentence was false, and the block it produced was permanent.
 *
 * So a failed run only counts when its rollback job ran (conclusion success or failure). A run whose
 * rollback was skipped judged nothing and rolled nothing back, and is named as skipped rather than
 * silently ignored.
 *
 * And the commit that counts is the one the check judged, not the one the run is filed under. For a
 * run started by `workflow_run`, GitHub records headSha as the default branch's tip when the event
 * fired - not the deploy's commit. On 2026-12-16 that made run 49799173934, which judged 27bfb9a0
 * and rolled it back at 12:50Z, block ce5254fa instead: a docs commit merged two minutes before the
 * check fired, never deployed and never judged. Main was refused every deploy until someone noticed,
 * and the sentence in the refusal was true about a commit that had done nothing. So the run's own
 * `run-name` carries the deploy sha it judged, and that is what blocks.
 *
 * Usage: node scripts/deploy-known-bad.mjs --runs RUNS.json --jobs-dir DIR --github-output FILE
 *   RUNS.json is `gh run list --status failure --json databaseId,headSha` (newest first).
 *   DIR holds one `jobs-<databaseId>.json` per run, from `gh api .../runs/<id>/jobs`.
 */
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

function arg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
};

const runs = readJson(arg("runs")) ?? [];
const jobsDir = arg("jobs-dir") ?? ".";
const out = arg("github-output");
const shaFile = arg("sha-file");
const emit = (line) => {
  if (out) appendFileSync(out, `${line}\n`);
};
const record = (sha) => {
  emit(`sha=${sha}`);
  if (shaFile) writeFileSync(shaFile, sha);
};

const ROLLED_BACK = new Set(["success", "failure"]);

/**
 * The sha a run judged, from its title, when the title names one.
 *
 * `run-name: load check <sha>` in postdeploy-load-check.yml is written from the triggering deploy
 * run's head_sha, which is the commit the check actually swept.
 *
 * A title that names no sha blocks nothing. Falling back to the run's own head is the defect this
 * exists to fix: it substitutes main's tip for the commit that was judged, silently, and that is how
 * ce5254fa refused every deploy of main for an afternoon. The asymmetry decides it - a wrong block
 * costs a deploy and has cost us one; a missed block costs one bad deploy that the post-deploy load
 * check catches again on its next run, because it runs after every deploy regardless. Unknown means
 * unknown, and it is said loudly rather than acted on.
 */
function judgedSha(run) {
  const match = /\b[0-9a-f]{40}\b/i.exec(run.displayTitle ?? "");
  return match ? match[0].toLowerCase() : null;
}
const skipped = [];

const unknown = [];

for (const run of runs) {
  const id = run.databaseId;
  const judged = judgedSha(run);
  if (!id) continue;
  if (!judged) {
    // No sha in the title: the commit this run judged is unknown, and a guess here is what blocked
    // main on a docs commit. Say so and keep looking for a run that knows.
    unknown.push(`run ${id} (head ${(run.headSha ?? "unknown").slice(0, 8)}): its title names no sha, so the commit it judged is unknown and nothing is blocked on it`);
    continue;
  }
  const sha = judged;
  const jobs = readJson(join(jobsDir, `jobs-${id}.json`));
  if (jobs === null) {
    // Cannot see the run's jobs, so cannot claim it rolled back. Say so and keep looking.
    skipped.push(`${sha.slice(0, 8)} (run ${id}: its jobs could not be read)`);
    continue;
  }
  const rollback = (jobs.jobs ?? []).find((job) => job.name === "rollback");
  const conclusion = rollback?.conclusion ?? "missing";
  if (!ROLLED_BACK.has(conclusion)) {
    skipped.push(`${sha.slice(0, 8)} (run ${id}: rollback ${conclusion}, so nothing was rolled back)`);
    continue;
  }
  if (skipped.length > 0) {
    console.log(`::notice::Not treating these as rolled-back commits: ${skipped.join("; ")}.`);
  }
  if (unknown.length > 0) {
    console.log(`::warning::${unknown.join("; ")}.`);
  }
  record(sha);
  console.log(`Failed load check ${sha.slice(0, 8)} rolled the Workers back (run ${id}), so it can block a deploy.`);
  process.exit(0);
}

if (unknown.length > 0) {
  console.log(`::warning::A failed load check names no judged commit, so nothing is blocked on it: ${unknown.join("; ")}.`);
}
if (skipped.length > 0) {
  console.log(`::notice::No failed load check rolled anything back: ${skipped.join("; ")}.`);
}
record("");
console.log("No failed load check on record rolled a Worker back, so nothing blocks this deploy.");
