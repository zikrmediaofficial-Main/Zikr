#!/usr/bin/env node
/**
 * A job that runs the verification suite must first build what the suite reads.
 *
 * `pnpm verify:pr` reads generated, gitignored files: public/content-bundles/article-files.json is
 * written by scripts/build-content-bundles.mjs, and the suite shells out to rg and ffmpeg. A job
 * that runs the suite without those steps fails on a file the real gate had just written.
 *
 * It has now happened three times, and each time it was found by burning a merge:
 *
 *   2026-12-19  ci/github: source-verify (CI mirror) - content bundles, then ripgrep, then fetch-depth
 *   2026-12-20  release-finalization step 13 "Re-run release integrity gate" - the same file, after
 *               the credentials, the owner-identity check and the schema checks had all passed
 *
 * The second one is the expensive one: the release is the last thing between a commit and
 * production, and it failed at the point where everything before it had already run.
 *
 * So this guard reads the workflow files and refuses any job that runs the suite without the steps
 * that produce its inputs. It fails closed: no workflows read, or no suite job found at all, is a
 * refusal rather than a pass, because a guard that verified nothing must not report success.
 *
 * The proof that this guard can fail, and that the dependency it encodes is real rather than
 * declared, is scripts/tests/suite-jobs-build-their-inputs.test.mjs.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const WORKFLOWS = ".github/workflows";
const SUITE = /\bpnpm\s+verify:pr\b/;

/** Each entry: what the step must contain to count, and what to call it in the failure. */
const REQUIRED = [
  { label: "build the content bundles (node scripts/build-content-bundles.mjs)", test: (run) => run.includes("build-content-bundles.mjs") },
  { label: "install ripgrep", test: (run) => /ripgrep/.test(run) },
  { label: "install ffmpeg", test: (run) => /\bffmpeg\b/.test(run) },
];

/** A step's shell text, whether it is `run:` or a composite of nested steps. */
function runText(step) {
  if (typeof step?.run === "string") return step.run;
  if (Array.isArray(step?.steps)) return step.steps.map(runText).join("\n");
  return "";
}

const findings = [];
let suiteJobs = 0;
let filesRead = 0;

let files;
try {
  files = readdirSync(WORKFLOWS).filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"));
} catch {
  console.error(`::error::suite inputs guard: cannot read ${WORKFLOWS}, so it verified nothing.`);
  process.exit(1);
}

for (const file of files) {
  filesRead += 1;
  let document;
  try {
    document = parse(readFileSync(join(WORKFLOWS, file), "utf8"));
  } catch (error) {
    findings.push(`${file}: not parseable as YAML (${error.message})`);
    continue;
  }
  for (const [jobId, job] of Object.entries(document?.jobs ?? {})) {
    const steps = Array.isArray(job?.steps) ? job.steps : [];
    const suiteIndex = steps.findIndex((step) => SUITE.test(runText(step)));
    if (suiteIndex === -1) continue;
    suiteJobs += 1;
    const before = steps.slice(0, suiteIndex).map(runText).join("\n");
    for (const requirement of REQUIRED) {
      if (!requirement.test(before)) {
        findings.push(`${file}: job "${jobId}" runs pnpm verify:pr without a step before it to ${requirement.label}`);
      }
    }
  }
}

if (filesRead === 0) {
  console.error(`::error::suite inputs guard: no workflow files found in ${WORKFLOWS}, so it verified nothing.`);
  process.exit(1);
}
if (suiteJobs === 0) {
  console.error("::error::suite inputs guard: no job runs pnpm verify:pr, so this guard verified nothing. If the suite command changed, update the guard rather than letting it pass silently.");
  process.exit(1);
}
if (findings.length > 0) {
  for (const finding of findings) console.error(`::error::suite inputs guard: ${finding}`);
  process.exit(1);
}
console.log(`suite inputs guard: ${suiteJobs} job(s) run pnpm verify:pr across ${filesRead} workflow file(s), and every one builds its inputs first.`);
