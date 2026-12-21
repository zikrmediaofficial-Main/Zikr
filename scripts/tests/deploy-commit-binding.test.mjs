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
// WHY THIS ASSERTION CHANGED, so the next reader does not think it was loosened.
//
// It used to require /process\.env\.ZIKR_COMMIT_SHA/ in this route, on the reasoning that the route
// must read the variable next.config inlines or the inline never reaches the answer. In a Worker that
// reasoning inverts: worker.ts answers this path too, wrangler compiles it separately from the Next
// build, and process.env there resolves the Worker's own ZIKR_COMMIT_SHA binding - a secret nothing
// rewrites. On 2026-12-21 that is exactly what happened: the field reported 49679f94 while the
// Worker served code 250 commits newer, and this test was green throughout, because it pinned the
// mechanism that caused it. The intent below is unchanged - the value travels with the build - and
// the mechanism is now the module the build writes, which both readers import.
assert.match(
  healthRoute,
  /from ['"]@\/lib\/build-commit\.generated['"]/,
  "the health route must read the generated build-commit module",
);
assert.doesNotMatch(
  healthRoute,
  /process\.env\.ZIKR_COMMIT_SHA/,
  "the health route must not resolve the commit from the environment: that is the lookup that went stale",
);
const generator = readFileSync("scripts/write-build-commit.mjs", "utf8");
assert.match(
  generator,
  /process\.env\.ZIKR_COMMIT_SHA \|\| process\.env\.GITHUB_SHA/,
  "the generator takes the commit from the build environment",
);
assert.match(generator, /export const BUILD_COMMIT/, "and writes the constant both surfaces import");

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
assert.match(
  workflow,
  /else\n\s*echo "::error::the Worker script was last modified/,
  "a Worker script that did not move must fail the deploy job",
);
assert.doesNotMatch(
  workflow,
  /if \[ "\$served" != "\$GITHUB_SHA" \]; then[\s\S]{0,200}exit 1/,
  "the commit field must not fail the deploy on its own: it is a mirror of the build, not evidence about the Worker",
);

console.log("deploy-commit-binding: the commit is inlined at build time, and no post-deploy stamp can re-create it");
