import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * The cache steps must not sit below an assertion that needs the origin.
 *
 * Measured on 22 December: three deploys in a row ran step "Prove the admin Worker can read its
 * data", it failed on a Supabase 402, and every later step was skipped - including "Retire the
 * Worker page cache for this build" and "Purge the edge cache". So in exactly the situation that
 * needs a purge, the origin being down, no purge could run, and /videos served a stored failure
 * page for hours while three correct fixes sat merged and unapplied.
 *
 * A purge is a Cloudflare API call. It needs nothing from Supabase. This test fails if that ever
 * becomes false by placement rather than by design.
 */

const file = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");

// Scoped to the deploy job, not the whole file: other jobs in this workflow have their own steps,
// and a whole-file search would compare positions across jobs that never run together.
const start = file.indexOf("\n  deploy:\n");
assert.ok(start >= 0, "the deploy workflow must still have a job named deploy");
const rest = file.slice(start + 1);
const next = /\n  [a-zA-Z0-9_-]+:\n/.exec(rest.slice("deploy:".length + 2));
const workflow = next ? rest.slice(0, "deploy:".length + 2 + next.index) : rest;
// A positional test that passes when it finds nothing is the defect it exists to catch. So a step
// that is missing, or present twice, fails here with its own name in the message - never as a
// silent zero.
const at = (name) => {
  // The newline matters: "Deploy" is a prefix of "Deploy the admin worker", and a prefix match
  // would report a position for the wrong step.
  const marker = `      - name: ${name}\n`;
  const first = workflow.indexOf(marker);
  assert.ok(first >= 0, `the deploy workflow must still have a step named "${name}" - if it was renamed, update this test rather than deleting the assertion`);
  assert.equal(
    workflow.indexOf(marker, first + marker.length),
    -1,
    `the deploy workflow has more than one step named "${name}", so a position in this test would be ambiguous`,
  );
  return first;
};

const originDependent = at("Prove the admin Worker can read its data");

for (const name of [
  "Provision the cache purge secret",
  "Purge the cache with the secret this deploy just wrote",
  "Retire the Worker page cache for this build",
  "Purge the edge cache",
]) {
  assert.ok(
    at(name) < originDependent,
    `"${name}" must run before "${"Prove the admin Worker can read its data"}" - a purge is what you need when the origin is down, so it cannot be gated behind an assertion that needs the origin up`,
  );
}

// And it must come after the deploy that makes the Worker live, or it retires a build that is not
// serving yet.
const deploy = at("Deploy");
assert.ok(
  at("Retire the Worker page cache for this build") > deploy,
  "the page cache may only be retired after the Worker that serves it is deployed",
);

console.log("deploy cache steps: retire and purge run before any assertion that needs the origin");
