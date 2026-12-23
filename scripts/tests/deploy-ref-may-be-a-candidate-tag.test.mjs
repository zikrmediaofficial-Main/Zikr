// The deploy workflow runs from main, and from a deploy-candidate tag, and from nothing else.
//
// Until 2026-12-23 the freshness job carried `if: github.ref == 'refs/heads/main'`, which was
// right when the only alternative was a branch dispatch that uploaded a branch build to
// production. It also meant a deploy could not name the tree it would build: the dispatch API
// takes a ref, a bare sha is refused ("No ref found for: <sha>"), and on that day main took about
// thirty-five merges in the hour after one gate concluded, so `main` at dispatch time was never the
// sha whose gate anyone had read. A deploy dispatched on `main` builds whatever is on main when a
// runner picks it up.
//
// A tag closes that: create refs/tags/deploy-candidate-<sha> on a sha whose Quality Gate concluded
// success, dispatch on the tag, delete the tag once the run has checked out. The deploy then builds
// exactly the proven tree.
//
// The permission has to stay this narrow, so this renders the condition against refs rather than
// matching its text: main runs, a deploy-candidate tag runs, every other ref skips. A guard that
// only asserted the new shape would pass a condition that also let a branch through, which is the
// hole the original line was written to close.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";

const workflow = parseYaml(readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8"));
const condition = String(workflow.jobs?.freshness?.if ?? "");

assert.ok(condition.length > 0, "the freshness job must state a condition: an unconditional deploy job runs from any ref");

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

// The two refs the pipeline is allowed to deploy from.
assert.equal(rendersFor(condition, "refs/heads/main"), true, "a deploy from main must run");
assert.equal(rendersFor(condition, "refs/tags/deploy-candidate-2528ee7f"), true, "a deploy-candidate tag must run: it is how a deploy builds the sha whose gate was read");

// Everything else skips. A branch dispatch is the specific hole the condition was written for.
assert.equal(rendersFor(condition, "refs/heads/fix/anything"), false, "a feature branch must never deploy");
assert.equal(rendersFor(condition, "refs/pull/1947/merge"), false, "a pull-request ref must never deploy");
assert.equal(rendersFor(condition, "refs/tags/v1.2.3"), false, "an ordinary release tag must not deploy: only the deploy-candidate prefix is a permission");
assert.equal(rendersFor(condition, "refs/tags/deploy-candidate"), false, "the prefix needs a sha after it, or any tag beginning with the name would deploy");
assert.equal(rendersFor(condition, "refs/heads/deploy-candidate-2528ee7f"), false, "the permission is on the tag namespace, not on the name: a branch with that name is still a branch");

console.log("✅ The deploy runs from main and a deploy-candidate tag, and from no other ref");
