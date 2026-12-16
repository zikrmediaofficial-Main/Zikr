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
const skipped = [];

for (const run of runs) {
  const id = run.databaseId;
  const sha = run.headSha ?? "";
  if (!id || !sha) continue;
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
  record(sha);
  console.log(`Failed load check ${sha.slice(0, 8)} rolled the Workers back (run ${id}), so it can block a deploy.`);
  process.exit(0);
}

if (skipped.length > 0) {
  console.log(`::notice::No failed load check rolled anything back: ${skipped.join("; ")}.`);
}
record("");
console.log("No failed load check on record rolled a Worker back, so nothing blocks this deploy.");
