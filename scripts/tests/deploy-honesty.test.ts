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

console.log("Deploy honesty gate passed: OpenNext deploy invocation, pipefail, deploy-line proof, commit assertion.");
