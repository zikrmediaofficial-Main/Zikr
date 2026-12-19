// A missing credential must fail the job, not print a sentence and pass.
//
// On 2026-12-18 the Deploy step and eight steps after it answered a missing
// CLOUDFLARE_API_TOKEN with "Cloudflare secrets are not set yet; the build above is the only
// gate" and exit 0. One cause, nine green exits: if the token were ever unset, renamed or
// rotated, the whole job would have stayed green and nothing would have shipped. That is the
// same defect shape as a green run that means nothing shipped, and it was open for four days.
//
// The guards were rewritten one at a time and each rewrite is easy to undo by accident, so
// this pins the shape rather than the wording: inside any step that tests for a missing
// Cloudflare credential, the first exit that answers it must be a failure. The one deliberate
// exception is the build-only window, and its own shape is pinned here too: a dated reason, no
// more than seven days ahead, because an escape hatch that never expires becomes the default.
//
// Two more exits of the same family, pinned for the same reason: the post-deploy search must
// fail when Cloudflare answers 1027 instead of passing having verified nothing, and the
// contrast net must print how old the reference it fell back to actually is.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");

const steps = workflow
  .split(/^ {6}- name: /m)
  .slice(1)
  .map((chunk) => ({ name: chunk.split("\n")[0].trim(), body: chunk }));

assert.ok(steps.length > 20, `expected the deploy job's steps, found ${steps.length}`);

// A guard that answers a missing credential, in either shape the workflow uses:
//   if [ -z "$CLOUDFLARE_API_TOKEN" ] || [ -z "$CLOUDFLARE_ACCOUNT_ID" ]; then
//   [ -n "${CLOUDFLARE_API_TOKEN:-}" ] || missing="$missing CLOUDFLARE_API_TOKEN"
const GUARD = /if \[ -z [^\]]*CLOUDFLARE_API_TOKEN[^\]]*\]|\[ -n "\$\{?CLOUDFLARE_API_TOKEN:?-\}?" \] \|\| missing=/;

const guarded = steps.filter((step) => GUARD.test(step.body));
assert.ok(
  guarded.length >= 8,
  `expected the deploy job to keep its credential guards, found ${guarded.length}`,
);

for (const step of guarded) {
  const guardAt = step.body.search(GUARD);
  const after = step.body.slice(guardAt);
  const firstExit = after.match(/^\s*exit (\d+)\s*$/m);
  assert.ok(firstExit, `step "${step.name}" tests for a missing Cloudflare credential and never exits`);
  assert.equal(
    firstExit[1],
    "1",
    `step "${step.name}" answers a missing Cloudflare credential with exit ${firstExit[1]}. A missing token must fail the job: exit 0 here is a green run with nothing shipped.`,
  );
}

const escape = steps.filter((step) => step.body.includes("ZIKR_ALLOW_BUILD_ONLY_DEPLOY") && step.body.includes("exit 0"));
assert.equal(escape.length, 1, "exactly one step may pass without credentials, and only through the build-only window");
assert.match(
  escape[0].body,
  /build-only:\[0-9\]\[0-9\]\[0-9\]\[0-9\]-\[0-9\]\[0-9\]-\[0-9\]\[0-9\]:/,
  "the build-only window must require a dated reason, not a bare flag",
);
assert.match(
  escape[0].body,
  /7 \* 86400/,
  "the build-only window must expire: an escape that can be set years ahead is a silent default",
);

assert.ok(
  workflow.includes("::error::Search could not be verified"),
  "a search check that Cloudflare answered with 1027 must fail the job; it used to pass having verified nothing",
);

assert.match(
  workflow,
  /measured \$\{age\} day\(s\) ago/,
  "the contrast fallback must print the age of the reference it fell back to, or the page count it reports is against an unknown site",
);

console.log(`deploy credential guards: ${guarded.length} steps checked, all fail on a missing credential`);
