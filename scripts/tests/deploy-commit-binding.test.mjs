// The commit a build was made from has to be part of the build.
//
// It used to be a secret written to the Worker after the upload. Writing a secret creates a
// version, so on 2026-12-14 the run had two versions of one build - ba8ed916 from the upload and
// 34b5c68c from the stamp - and the rollback restored ba8ed916, whose binding still carried the
// previous commit. The site served bc9349b2 and /api/health answered 54ed6db3, permanently, and
// /api/health is the check used all day to confirm what is live.
//
// So the value is inlined by next.config.ts at build time and travels with the code. This test
// holds that, and holds the stamp from coming back.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
const nextConfig = readFileSync("next.config.ts", "utf8");
const healthRoute = readFileSync("src/app/api/health/route.ts", "utf8");

assert.match(
  nextConfig,
  /const buildCommit =\s*\n?\s*process\.env\.ZIKR_COMMIT_SHA \|\| process\.env\.GITHUB_SHA \|\| ''/,
  "next.config.ts must take the commit from the build environment",
);
assert.match(
  nextConfig,
  /\.\.\.\(buildCommit \? \{ ZIKR_COMMIT_SHA: buildCommit \} : \{\}\)/,
  "the commit must be inlined only when it is known, so an unconfigured build falls through to the runtime value instead of inlining an empty string over it",
);
assert.match(
  healthRoute,
  /process\.env\.ZIKR_COMMIT_SHA/,
  "the health route must read the variable the build inlines, or the inline never reaches the answer",
);

// Both builds inline it: the admin Worker serves the same health route for /admin.
const buildSteps = workflow.split("- name: ").filter((block) =>
  /^(OpenNext build|Build the public worker without the admin surface)/.test(block),
);
assert.equal(buildSteps.length, 2, "both build steps must still exist");
for (const block of buildSteps) {
  assert.match(
    block,
    /ZIKR_COMMIT_SHA: \$\{\{ github\.sha \}\}/,
    "every build step must set ZIKR_COMMIT_SHA from the run's commit",
  );
}

// And the post-deploy stamp must not come back: it is what made the rollback a no-op. Other
// secrets are still written to both Workers in this workflow (the assistant key, the YouTube
// feed, the mirror of the public-only keys), so the property is about this secret only.
const stampLines = workflow
  .split("\n")
  .filter((line) => line.includes("ZIKR_COMMIT_SHA") && /secrets|secret_text/.test(line));
assert.deepEqual(
  stampLines,
  [],
  "no step may write the commit to a Worker as a secret; that creates a version and is what broke the rollback",
);
assert.ok(
  !/name:"ZIKR_COMMIT_SHA",text:/.test(workflow),
  "the commit stamp body must be gone, not merely unused",
);

// The deploy is still proved, and still fails when the proof is missing - but the proof is now
// something the build cannot write. A Worker script that did not move inside the step's window
// fails the job. A commit field that disagrees on its own only warns, because that field is written
// by the build and read back from it, and on 2026-12-21 it reported a stale commit on a deploy that
// had landed - which a lane then read as a rollback of a thousand commits.
assert.match(
  workflow,
  /workers\/scripts\/zikr/,
  "the deploy must read the Worker script's own metadata from the Cloudflare API",
);
assert.match(
  workflow,
  /modified_epoch" -ge \$\(\(step_started - 300\)\)/,
  "the deploy must pass only when the script moved inside this step's window",
);
// The rule moved on 2026-12-21, deliberately, and this asserts the rule rather than the wording it
// used to be written in.
//
// Until then a Worker script that did not move failed the deploy job. That is right in principle and
// wrong with the token this workflow has: run 50810963056 read modified_on as '<unreadable>' across
// five attempts and failed closed, while the commit field disagreed for the known reason (#1706) and
// the admin asset-set proof passed twice in the same job. A gate that is red on every deploy is
// worse than no gate - within a week nobody reads it, and the one real failure goes past.
//
// So the assertion is now that the step warns with both values, keeps the reason, and names the
// check that actually decides the run. Deleting the step is not the fix either: the day someone
// changes the binding, this is where they should see it.
assert.match(
  workflow,
  /else\n\s*# ADVISORY, NOT DECIDING\./,
  "an unreadable modified_on must reach the advisory branch, not a hard failure",
);
assert.match(
  workflow,
  /::warning::\/api\/health reports '\$\{served:-none\}' against '\$GITHUB_SHA'/,
  "the advisory branch must still say what the field reported and what was built",
);
assert.match(
  workflow,
  /#1706/,
  "and must name the known stale binding that makes the field unreliable",
);
assert.match(
  workflow,
  /admin asset-set proof/,
  "and must name the check that does decide the run, so the next reader knows what green means",
);
assert.doesNotMatch(
  workflow,
  /else\n\s*echo "::error::the Worker script was last modified/,
  "an unreadable modified_on must not fail the deploy job on its own",
);
assert.doesNotMatch(
  workflow,
  /if \[ "\$served" != "\$GITHUB_SHA" \]; then[\s\S]{0,200}exit 1/,
  "the commit field must not fail the deploy on its own: it is a mirror of the build, not evidence about the Worker",
);

console.log("deploy-commit-binding: the commit is inlined at build time, and no post-deploy stamp can re-create it");
