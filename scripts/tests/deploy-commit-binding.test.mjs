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

// The assertion that reads it back stays, and still fails on a mismatch.
assert.match(
  workflow,
  /if \[ "\$served" != "\$GITHUB_SHA" \]; then[\s\S]{0,200}exit 1/,
  "a Worker serving a different commit must still fail the deploy job",
);

console.log("deploy-commit-binding: the commit is inlined at build time, and no post-deploy stamp can re-create it");
