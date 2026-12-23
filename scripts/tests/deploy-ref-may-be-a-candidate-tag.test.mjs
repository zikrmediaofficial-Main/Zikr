// The deploy workflow runs from main, and from a deploy-candidate tag, and from nothing else - in
// all four places that decide it.
//
// Until 2026-12-23 the freshness job carried `if: github.ref == 'refs/heads/main'`, which was right
// when the only alternative was a branch dispatch that uploaded a branch build to production. It
// also meant a deploy could not name the tree it would build: the dispatch API takes a ref, a bare
// sha is refused ("No ref found for: <sha>"), and on that day main took about thirty-five merges in
// the hour after one gate concluded, so `main` at dispatch time was never the sha whose gate anyone
// had read.
//
// A tag closes that: create refs/tags/deploy-candidate-<sha> on a sha whose Quality Gate concluded
// success, dispatch on the tag, delete the tag once the run has checked out. The deploy then builds
// exactly the proven tree.
//
// Relaxing the first guard alone was not enough, and that is what this file now holds: the tip step
// marked any sha that was not main's tip stale, the gate proof refused every ref that was not
// refs/heads/main, and the colour and budget jobs were gated on the branch. A tag deploy would have
// skipped every job and gone green having shipped nothing - a setting that looks enabled and does
// nothing. All four now read the same rule.
//
// The rule is asserted two ways, because two kinds of thing implement it: a GitHub `if:` expression
// (rendered here against refs) and a shell function inside a step's run block (extracted and
// executed here against refs). Both have to agree, and both have to refuse a branch.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { parse as parseYaml } from "yaml";

const workflowText = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
const workflow = parseYaml(workflowText);

const DEPLOY_REFS = ["refs/heads/main", "refs/tags/deploy-candidate-2528ee7f"];
const NON_DEPLOY_REFS = [
  "refs/heads/fix/anything",
  "refs/heads/deploy-candidate-2528ee7f",
  "refs/pull/1947/merge",
  "refs/tags/v1.2.3",
  "refs/tags/deploy-candidate",
];

/**
 * Render a GitHub Actions `if:` against one ref and return its boolean.
 *
 * Only the shapes this condition can honestly use are modelled, and anything else throws rather
 * than returning a number nobody should trust: a guard that silently evaluates an operator it does
 * not understand is worse than no guard.
 */
function rendersFor(expression, ref) {
  const js = expression
    .replace(/github\.ref/g, JSON.stringify(ref))
    .replace(/startsWith\(/g, "__startsWith(")
    .replace(/==/g, "===")
    .replace(/!=/g, "!==");
  assert.doesNotMatch(js, /needs\.|inputs\.|steps\.|github\.(?!ref)/, `the condition uses something this guard does not model: ${expression}`);
  // eslint-disable-next-line no-new-func
  const run = new Function("__startsWith", `return (${js});`);
  return run((value, prefix) => String(value).startsWith(prefix));
}

/** The parsed `if:` of a job, with `always()` tolerated the way Actions tolerates it. */
function jobAllowsRef(jobName, ref) {
  const condition = String(workflow.jobs?.[jobName]?.if ?? "");
  assert.ok(condition.length > 0, `the ${jobName} job must state a condition`);
  const withoutAlways = condition.replace(/always\(\)\s*&&\s*/g, "");
  return rendersFor(withoutAlways, ref);
}

// 1. The four `if:` guards, parsed and rendered.
for (const job of ["freshness", "conclusion", "budget"]) {
  for (const ref of DEPLOY_REFS) {
    assert.equal(jobAllowsRef(job, ref), true, `the ${job} job must run on ${ref}`);
  }
  for (const ref of NON_DEPLOY_REFS) {
    assert.equal(jobAllowsRef(job, ref), false, `the ${job} job must not run on ${ref}`);
  }
}

// 2. The shell rule inside the steps that implement it. Extracted from the run block by its own
// marker and executed, rather than matched as text: what matters is what it answers, not how it is
// spelled.
function shellRuleFrom(jobName, stepId) {
  const steps = workflow.jobs?.[jobName]?.steps ?? [];
  const step = steps.find((candidate) => candidate.id === stepId) ?? steps.find((candidate) => String(candidate.name ?? "").startsWith("Quality Gate is already green"));
  assert.ok(step, `the ${jobName} job must still carry the ${stepId} step`);
  const line = String(step.run ?? "")
    .split("\n")
    .find((candidate) => candidate.includes("# deploy-ref-rule"));
  assert.ok(line, `the ${stepId} step must carry the deploy-ref-rule function, or a tag deploy and a branch dispatch are decided in different places`);
  return line.replace(/#\s*deploy-ref-rule\s*$/, "").trim();
}

const shellRules = [shellRuleFrom("freshness", "tip"), shellRuleFrom("freshness", "quality_gate")];
assert.equal(shellRules[0], shellRules[1], "both steps must implement the same rule, or one of them will accept a ref the other refuses");

function shellRuleAccepts(rule, ref) {
  try {
    // The rule defines is_deploy_ref; this runs it against one ref and lets the exit status answer.
    // A refusal is a non-zero exit, so it arrives as a thrown error rather than a value.
    execFileSync("sh", ["-c", `${rule}\nis_deploy_ref "$0"`, ref], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

for (const rule of shellRules) {
  for (const ref of DEPLOY_REFS) {
    assert.equal(shellRuleAccepts(rule, ref), true, `the shell rule must accept ${ref}`);
  }
  for (const ref of NON_DEPLOY_REFS) {
    assert.equal(shellRuleAccepts(rule, ref), false, `the shell rule must refuse ${ref}`);
  }
}

console.log("✅ Every deploy guard reads one rule: main and a deploy-candidate tag, and nothing else");
