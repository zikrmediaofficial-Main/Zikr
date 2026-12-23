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
import { parse as parseYaml } from "yaml";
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
  workflow.includes("ZIKR_COMMIT_SHA") && workflow.includes("/api/health"),
  "the commit assertion must read the commit back from the worker's own health route",
);
// The deploy is still proved, and still fails when the proof is missing - but the proof is now
// something the build cannot write. On 2026-12-21 the served-commit field reported a 16 December
// sha on a Worker serving that morning's code, and the assertion failed a deploy that had landed.
// A field the build writes and reads back is a mirror, not evidence; the Worker script's own
// modified_on comes from Cloudflare.
assert.ok(
  workflow.includes("workers/scripts/zikr"),
  "the deploy must read the Worker script's own metadata from the Cloudflare API",
);
assert.ok(
  /modified_epoch" -ge \$\(\(step_started - 300\)\)/.test(workflow),
  "the deploy must pass only when the Worker script moved inside this step's window",
);
// The rule moved on 2026-12-21, deliberately, and this asserts the rule rather than the prose it used
// to be written in. Run 50810963056 read modified_on as '<unreadable>' with the token this workflow
// carries and failed closed, while the commit field disagreed for the known reason (#1706) and the
// admin asset-set proof passed twice in the same job. A gate that is red on every deploy stops being
// read, and then the one real failure goes past.
assert.ok(
  /else\n\s*# ADVISORY, NOT DECIDING\./.test(workflow),
  "an unreadable modified_on must reach the advisory branch rather than failing the job",
);
assert.ok(
  /::warning::\/api\/health reports '\$\{served:-none\}' against '\$GITHUB_SHA'/.test(workflow),
  "the advisory branch must still report what the field said and what was built",
);
assert.ok(
  workflow.includes("#1706"),
  "and must name the known stale binding that makes the field unreliable",
);
assert.ok(
  /admin asset-set proof/.test(workflow),
  "and must name the check that decides the run, so a green run has a stated meaning",
);
assert.ok(
  !/else\n\s*echo "::error::the Worker script was last modified/.test(workflow),
  "an unreadable modified_on must not fail the deploy job on its own",
);
assert.ok(
  !/if \[ "\$served" != "\$GITHUB_SHA" \]; then[\s\S]{0,200}exit 1/.test(workflow),
  "the commit field must not fail the deploy on its own: it is a mirror of the build, not evidence about the Worker",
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
// The quota branch still has to come before the failure, and the failure is now the Worker script's
// modified_on rather than the commit field: a quota page says nothing about which build is serving,
// and a script that did not move says everything.
assert.ok(
  /if \[ -n "\$quota_blocked" \][\s\S]{0,1200}exit 0[\s\S]*?else\n\s*# ADVISORY, NOT DECIDING\./.test(workflow),
  "the quota branch must come before the advisory branch, so a quota page is reported as a quota page and not as a field disagreement",
);


// A queued run on an older commit must not deploy over newer work, and it must skip rather than
// fail: a red run on a healthy push trains people to ignore red. On 2026-12-13 the deploy queue
// reached fourteen runs, each green for a commit three batches old.
assert.ok(workflow.includes("freshness:"), "the deploy workflow carries a freshness job");
assert.ok(
  /tip=\$\(git ls-remote[\s\S]{0,200}refs\/heads\/main/.test(workflow),
  "freshness must read main's tip from the remote rather than assuming it",
);
assert.ok(
  workflow.includes("stale=true") && workflow.includes("stale=false"),
  "freshness must report a stale flag either way",
);
// Parsed, not grepped: the gate's if: may carry a second condition and a comment block above it,
// and a regex over raw text reds on both. What this guard is about is that a stale run is skipped.
{
  const parsed = parseYaml(workflow) as { jobs?: Record<string, { if?: string }> };
  assert.match(
    String(parsed?.jobs?.gate?.if ?? ""),
    /needs\.freshness\.outputs\.stale != 'true'/,
    "the gate must skip a stale run instead of building it",
  );
}
// Parsed for the same reason as the gate above: the deploy's if: is now an always() expression that
// carries the stale clause inside it, and a regex pinned to the old line shape reds on that.
assert.match(
  String((parseYaml(workflow) as { jobs?: Record<string, { if?: string }> })?.jobs?.deploy?.if ?? ""),
  /needs\.freshness\.outputs\.stale != 'true'/,
  "the deploy must skip a stale run instead of deploying it",
);
assert.ok(
  /cancel-in-progress: false/.test(workflow),
  "cancelling mid-flight breaks the paired public/admin upload, so concurrency must stay serialised",
);

console.log("Deploy honesty gate passed: OpenNext deploy invocation, pipefail, deploy-line proof, commit assertion, and a quota page that is not a deploy failure.");
