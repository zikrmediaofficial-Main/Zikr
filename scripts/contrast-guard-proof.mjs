#!/usr/bin/env node
/**
 * The contrast net's assertion is proved here, on every pull request, instead of in a job that never runs.
 *
 * The assertion that decides whether a deploy may be called contrast-clean lives in deploy-cloudflare.yml
 * ("Assert the contrast net measured the site"). Its proof lived in the same workflow, in a `guard-proof`
 * job gated `if: github.event_name == 'workflow_dispatch' && github.ref != 'refs/heads/main'`. Every deploy
 * dispatch in this repo is on main, so that condition has never been true: the proof existed, was listed in
 * the workflow, and never executed. On 2026-12-16 the deploy-step audit found it by name and failed #715
 * with it, which is how a dead proof finally surfaced - not because anything it proved had gone wrong.
 *
 * So the proof moves to where runs happen. It still proves the step that ships: the assertion is extracted
 * from the workflow rather than restated here, so a change to the assertion changes what is proved. Four
 * cases, because "it failed" alone cannot tell a guard from a step that always fails:
 *
 *   1. an all-unmeasured report is refused (the reason the proof exists);
 *   2. a judged report is accepted (the guard is not a step that fails everything);
 *   3. a missing artifact with no scope decision is refused (the net cannot vouch for nothing);
 *   4. a missing artifact with an empty scope is accepted with a notice (nothing was in scope).
 *
 * It fails closed: if the step cannot be found, or its body is empty, this exits non-zero. A proof that
 * passes because it did not run is the defect it was written to catch.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";

const WORKFLOW = process.env.CONTRAST_GUARD_WORKFLOW ?? ".github/workflows/deploy-cloudflare.yml";
const STEP_NAME = "Assert the contrast net measured the site";

export function findAssertionStep(source) {
  const workflow = parse(source);
  for (const [jobName, job] of Object.entries(workflow.jobs ?? {})) {
    for (const step of job.steps ?? []) {
      if (step?.name === STEP_NAME) {
        return { job: jobName, run: typeof step.run === "string" ? step.run : "" };
      }
    }
  }
  return null;
}

const source = readFileSync(WORKFLOW, "utf8");
const found = findAssertionStep(source);
if (!found) {
  console.error(`::error::contrast guard-proof: no step named "${STEP_NAME}" in ${WORKFLOW}, so this proof verified nothing.`);
  process.exit(1);
}
if (!found.run.trim()) {
  console.error(`::error::contrast guard-proof: the step "${STEP_NAME}" in ${WORKFLOW} has no run body, so this proof verified nothing.`);
  process.exit(1);
}

const dir = mkdtempSync(join(tmpdir(), "contrast-guard-"));
const script = join(dir, "assertion.sh");
writeFileSync(script, found.run, "utf8");

const REPORT = "/tmp/deployed-contrast.json";
const SCOPE = "/tmp/contrast-scope.txt";
// The assertion reads this marker rather than the scope file's contents: the sweep writes the file to say
// "nothing was in scope", and an empty scope string is a different fact from that decision.
const SCOPE_EMPTY = "/tmp/contrast-scope-empty";

function runCase({ name, report, scope, scopeEmpty, expect }) {
  for (const path of [REPORT, SCOPE, SCOPE_EMPTY]) rmSync(path, { force: true });
  if (report !== undefined) writeFileSync(REPORT, JSON.stringify(report), "utf8");
  if (scope !== undefined) writeFileSync(SCOPE, scope, "utf8");
  if (scopeEmpty) writeFileSync(SCOPE_EMPTY, "1", "utf8");
  const result = spawnSync("bash", [script], { encoding: "utf8" });
  const code = result.status === null ? 1 : result.status;
  const ok = expect === "fail" ? code !== 0 : code === 0;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}: expected the assertion to ${expect}, it exited ${code}`);
  if (!ok) {
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim().split("\n").slice(-4).join("\n");
    if (output) console.log(output);
  }
  for (const path of [REPORT, SCOPE, SCOPE_EMPTY]) rmSync(path, { force: true });
  return ok;
}

const results = [
  runCase({
    name: "an all-unmeasured report is refused",
    report: { pages: [{ unmeasured: true }] },
    expect: "fail",
  }),
  runCase({
    name: "a judged report is accepted",
    report: { pages: [{ unmeasured: false, elements: 12 }] },
    scope: "/kids",
    expect: "pass",
  }),
  runCase({
    name: "a missing artifact with no scope decision is refused",
    expect: "fail",
  }),
  runCase({
    name: "a missing artifact with an empty scope is accepted",
    scopeEmpty: true,
    expect: "pass",
  }),
];

rmSync(dir, { recursive: true, force: true });

const failed = results.filter((ok) => !ok).length;
if (failed > 0) {
  console.error(`\n::error::contrast guard-proof: ${failed} of ${results.length} case(s) did not behave as the net requires. The assertion extracted from ${WORKFLOW} (job "${found.job}") is not the guard it is supposed to be.`);
  process.exit(1);
}
console.log(`contrast guard-proof: the assertion in ${WORKFLOW} (job "${found.job}") refused an all-unmeasured report and a missing artifact, and accepted a judged one. ${results.length} of ${results.length} cases.`);
