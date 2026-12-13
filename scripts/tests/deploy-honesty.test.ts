/**
 * Deploy honesty gate.
 *
 * On 2026-12-09 the public Worker was never deployed by any release that night,
 * while every run reported a successful deploy. Two faults combined:
 *   - `wrangler deploy --tag ... --message ...` was auto-forwarded to
 *     `opennextjs-cloudflare deploy`, which only accepts -c/-e/--cacheChunkSize/
 *     --rclone, so the message value became a positional entry point and wrangler
 *     exited with "The entry-point file at <sha> was not found".
 *   - the command was piped into `tee`, so the step took tee's exit code and
 *     stayed green.
 * This test holds both fixes and the post-deploy assertion in place.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");

assert.ok(
  !workflow.includes("npx wrangler deploy --tag"),
  "the public worker must not be deployed through the auto-forwarding wrangler path with --tag/--message: the OpenNext wrapper turns the message into a positional entry point",
);
assert.ok(
  workflow.includes("npx opennextjs-cloudflare deploy -c wrangler.jsonc"),
  "the public worker deploy must call the OpenNext deploy command with an explicit config",
);
assert.ok(
  workflow.includes("set -o pipefail"),
  "a deploy piped through tee must use pipefail, or the step reports tee's exit code instead of wrangler's",
);
assert.ok(
  workflow.includes('grep -q "Deployed zikr"') && workflow.includes('grep -q "Deployed zikr-admin"'),
  "each deploy step must prove wrangler reported a deploy, not only that the command exited zero",
);
assert.ok(
  workflow.includes("Assert the public worker serves this commit"),
  "the deploy job must assert that the worker serves the commit it just built",
);
assert.ok(
  workflow.includes("VERCEL_GIT_COMMIT_SHA") && workflow.includes("/api/health"),
  "the commit assertion must read the commit back from the worker's own health route",
);
assert.ok(
  /if \[ "\$served" != "\$GITHUB_SHA" \]; then[\s\S]{0,200}exit 1/.test(workflow),
  "a worker serving a different commit must fail the deploy job",
);

/*
 * The other half of deploy honesty: a deploy that did land must not be reported as failed.
 * On 2026-12-12 the account hit its daily Worker allowance, Cloudflare answered the health
 * endpoint with error 1027 (HTTP 429, an HTML page), and the assertion above read that as
 * "serves none". Three deploys (#264, #265, #266) had uploaded and deployed their build and
 * were marked failures anyway, which is why main sat undeployed for hours. A quota page says
 * nothing about which commit is deployed, so it must be its own outcome.
 */
assert.ok(
  /code=\$\(curl[\s\S]{0,200}%\{http_code\}/.test(workflow),
  "the commit assertion must read the health endpoint's status code, not only its body",
);
assert.ok(
  workflow.includes("1027"),
  "the commit assertion must recognise Cloudflare error 1027, the daily Worker allowance page",
);
assert.ok(
  /if \[ -n "\$quota_blocked" \][\s\S]{0,1200}exit 0/.test(workflow),
  "a quota page must leave the deploy green with a warning, because the deploy itself succeeded",
);
assert.ok(
  /if \[ -n "\$quota_blocked" \][\s\S]{0,1200}exit 0[\s\S]*?if \[ "\$served" != "\$GITHUB_SHA" \]/.test(workflow),
  "the quota branch must come before the wrong-commit failure, so a quota page never reaches it",
);


// A deploy of a commit that is no longer main's tip moves the site backwards, and the concurrency
// group cannot stop a run that is the only one left. On 2026-12-13 a queued run on a two-commit-old
// head was one runner away from deploying over newer work.
assert.ok(
  workflow.includes("Assert this run is on main's tip"),
  "the deploy must assert it is on main's tip before it builds anything",
);
assert.ok(
  /tip=\$\(git ls-remote[\s\S]{0,200}refs\/heads\/main/.test(workflow),
  "the tip assertion must read main's tip from the remote rather than assuming it",
);
assert.ok(
  /if \[ "\$tip" != "\$GITHUB_SHA" \][\s\S]{0,600}exit 1/.test(workflow),
  "a run on any commit other than main's tip must fail instead of deploying",
);

console.log("Deploy honesty gate passed: OpenNext deploy invocation, pipefail, deploy-line proof, commit assertion, a quota page that is not a deploy failure, and a tip check that stops a backwards deploy.");
