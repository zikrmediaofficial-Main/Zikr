#!/usr/bin/env node
/**
 * Turn a deploy run into what the post-deploy check is allowed to judge.
 *
 * Two things went wrong on 2026-12-16, and both are decisions this file now makes explicitly:
 *
 *   1. The versions were handed to the next step as `echo "expected=$(cat deploy-versions.json)"`,
 *      and the file is pretty-printed. GitHub's output file takes one `key=value` per line, so a
 *      multi-line value failed the step with "Invalid format '  \"sha\": ...'". The check had
 *      already read the right versions; it died writing them down.
 *
 *   2. When the deploy run had deployed nothing (its deploy job was skipped because the freshness
 *      guard refused the run), the check failed with "no deploy-versions artifact, so this check
 *      has no target to judge". That failure then became the newest failed load check, and
 *      deploy-cloudflare refuses to deploy anything containing it, so a refused deploy manufactured
 *      the failure that refused the next one.
 *
 * So: nothing to judge is a skip with a reason, not a failure. A deploy that says it deployed and
 * left no record is still a failure, because that is the case the artifact exists to catch.
 *
 * Usage: node scripts/postdeploy-record-versions.mjs --versions FILE --jobs FILE --github-output FILE
 */
import { appendFileSync, readFileSync } from "node:fs";

function arg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

const readJson = (path) => {
  if (!path) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    // A missing file means the artifact was not there; an unreadable one is a different defect and
    // must not be silently treated as absent.
    if (error.code === "ENOENT") return null;
    throw error;
  }
};

const versions = readJson(arg("versions"));
const jobs = readJson(arg("jobs"));
const out = arg("github-output");
const emit = (line) => {
  if (out) appendFileSync(out, `${line}\n`);
};

if (!versions) {
  // No artifact. Was there anything to record? Only the deploy job can answer that.
  const deployJob = (jobs?.jobs ?? []).find((job) => job.name === "deploy");
  const conclusion = deployJob?.conclusion ?? "missing";
  if (conclusion !== "success") {
    console.log(
      `::notice::The deploy run deployed nothing (its deploy job concluded "${conclusion}"), so there is nothing to judge and nothing to roll back. Not a failure.`,
    );
    emit("state=not-deployed");
    process.exit(0);
  }
  console.error(
    '::error::The deploy run reports its deploy job succeeded but recorded no deploy-versions artifact, so this check has no target to judge.',
  );
  process.exit(1);
}

for (const key of ["sha", "publicVersionId", "adminVersionId"]) {
  if (typeof versions[key] !== "string" || versions[key] === "") {
    console.error(`::error::The deploy-versions artifact has no ${key}, so this check cannot pin a target.`);
    process.exit(1);
  }
}

// One line, always: the output file cannot carry a pretty-printed object.
emit(`expected=${JSON.stringify(versions)}`);
emit("state=pinned");
console.log(`Recorded the pair this deploy left serving: ${versions.sha.slice(0, 8)} (${versions.publicVersionId} + ${versions.adminVersionId}).`);
