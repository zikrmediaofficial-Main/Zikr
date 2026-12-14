import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isGitHubWorkflowDispatchAllowed } from "../../src/lib/github/workflow-dispatch-policy";

const cases = [
  {
    name: "local development without Vercel runtime metadata",
    env: {},
    expected: true,
  },
  {
    name: "Vercel production deployment on main",
    env: {
      VERCEL: "1",
      VERCEL_URL: "zikrmediaofficial.vercel.app",
      VERCEL_ENV: "production",
      VERCEL_GIT_COMMIT_REF: "main",
    },
    expected: true,
  },
  {
    name: "Vercel preview deployment",
    env: {
      VERCEL: "1",
      VERCEL_URL: "zikr-git-feature-zikr3.vercel.app",
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_REF: "feature/example",
    },
    expected: false,
  },
  {
    name: "Vercel development deployment",
    env: {
      VERCEL: "1",
      VERCEL_ENV: "development",
      VERCEL_GIT_COMMIT_REF: "main",
    },
    expected: false,
  },
  {
    name: "Vercel runtime with missing environment metadata",
    env: { VERCEL_URL: "zikr-preview.vercel.app" },
    expected: false,
  },
  {
    name: "Vercel production deployment from a non-main ref",
    env: {
      VERCEL: "1",
      VERCEL_ENV: "production",
      VERCEL_GIT_COMMIT_REF: "release/tag",
    },
    expected: false,
  },
];

for (const testCase of cases) {
  assert.equal(
    isGitHubWorkflowDispatchAllowed(testCase.env),
    testCase.expected,
    testCase.name,
  );
}

const dispatchSource = readFileSync(
  resolve(process.cwd(), "src/lib/github/dispatch-workflow.ts"),
  "utf8",
);
/**
 * The guard must run before the token is read, and that is a property of order, not of text.
 *
 * This used to pin the exact call "const token = githubToken();". The helper made the token
 * function async, the call became "const token = await githubToken();", and the test failed on a
 * refactor that had kept the order exactly right. Matching a different literal would only move
 * the trap, so what is asserted here is position: the first assignment that reads a write-capable
 * token comes after the environment guard. An added await, a renamed variable or a reformatted
 * call all pass; moving the read above the guard still fails.
 */
function guardRunsBeforeTokenRead(source: string): boolean {
  const guard = source.search(/isGitHubWorkflowDispatchAllowed\s*\(/);
  const reads = [...source.matchAll(/(?:const|let|var)\s+\w+\s*=\s*(?:await\s+)?githubToken\s*\(/g)];
  if (guard < 0 || reads.length === 0) return false;
  return Math.min(...reads.map((match) => match.index ?? -1)) > guard;
}

assert.ok(
  dispatchSource.search(/isGitHubWorkflowDispatchAllowed\s*\(/) >= 0,
  "dispatch helper must enforce the environment policy",
);
for (const field of ["VERCEL", "VERCEL_URL", "VERCEL_ENV", "VERCEL_GIT_COMMIT_REF"]) {
  const passed = new RegExp(field + "\\s*:\\s*process\\.env\\." + field);
  assert.match(
    dispatchSource,
    passed,
    "dispatch helper must pass " + field + " explicitly to the environment policy",
  );
}
assert.ok(
  guardRunsBeforeTokenRead(dispatchSource),
  "the environment guard must run before reading a write-capable token",
);
// The check is only worth having if it can fail: put the read above the guard and it must.
const tokenRead = /(?:const|let|var)\s+\w+\s*=\s*(?:await\s+)?githubToken\s*\(/;
const tokenReadSource = dispatchSource.match(tokenRead)?.[0];
assert.ok(tokenReadSource, "the dispatch helper must read a write-capable token at all");
const movedAboveGuard = dispatchSource
  .replace(tokenRead, "")
  .replace(/isGitHubWorkflowDispatchAllowed\s*\(/, (call) => (tokenReadSource ?? "") + "\n" + call);
assert.equal(
  guardRunsBeforeTokenRead(movedAboveGuard),
  false,
  "moving the token read above the guard must fail this check",
);


const releaseWorkflow = readFileSync(resolve(process.cwd(), ".github/workflows/release-finalization.yml"), "utf8");
const edgeFunctionGuard = releaseWorkflow.indexOf("Recheck approved main SHA immediately before Edge Function deployment");
const prayerDeploy = releaseWorkflow.indexOf("supabase functions deploy prayer-notification-worker");
const sourceAgentGuard = releaseWorkflow.indexOf("Recheck approved main SHA immediately before source-agent deployment");
const sourceAgentDeploy = releaseWorkflow.indexOf("supabase functions deploy source-verified-content-agent");
const migrationApply = releaseWorkflow.indexOf("Verify production already carries every migration this release ships");
const productionDeploy = releaseWorkflow.indexOf("uses: ./.github/workflows/deploy-cloudflare.yml");
const deployedWorkerCheck = releaseWorkflow.indexOf("scripts/verify-cloudflare-deployment-ready.mjs");
assert.ok(edgeFunctionGuard >= 0 && prayerDeploy > edgeFunctionGuard, "the approved-main SHA preflight must guard the prayer notification Edge Function deployment");
assert.ok(sourceAgentGuard > prayerDeploy && sourceAgentGuard < sourceAgentDeploy, "the source-agent deployment must revalidate main after the first Edge Function deploy so a mid-release main advance fails closed");
assert.ok(sourceAgentDeploy > sourceAgentGuard, "release finalization must deploy the source-verified content agent only after its own exact-main SHA guard");
assert.ok(productionDeploy >= 0, "the release must deploy through the Cloudflare workflow");
assert.ok(migrationApply >= 0 && migrationApply < edgeFunctionGuard && sourceAgentDeploy < productionDeploy, "database migrations and both Edge Functions must precede the Cloudflare production deployment");
assert.ok(deployedWorkerCheck > productionDeploy, "the release must verify the deployed Worker only after the deploy job runs");
const supabaseConfig = readFileSync(resolve(process.cwd(), "supabase/config.toml"), "utf8");
assert.match(supabaseConfig, /\[functions\.source-verified-content-agent\][\s\S]*?verify_jwt\s*=\s*false/, "the source-agent cron endpoint must remain deployed without Supabase JWT verification because it validates its private scheduler secret itself");

const workflowDirectory = ".github/workflows";
const workflowFiles = readdirSync(workflowDirectory).filter((file) => /\.(yml|yaml)$/.test(file));
const broadSecretReference = /\$\{\{\s*(?:secrets(?:\.|\[)|github\.token)/i;
for (const workflowFile of workflowFiles) {
  const workflowText = readFileSync(workflowDirectory + "/" + workflowFile, "utf8");
  const lines = workflowText.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(/^( {0}| {4})env:\s*$/);
    if (!match) continue;
    const indent = match[1].length;
    let end = index + 1;
    while (end < lines.length) {
      if (lines[end].trim() === "") {
        end += 1;
        continue;
      }
      const childIndent = /^\s*/.exec(lines[end])?.[0].length ?? 0;
      if (childIndent <= indent) break;
      end += 1;
    }
    const broadEnvBlock = lines.slice(index, end).join("\n");
    assert.doesNotMatch(
      broadEnvBlock,
      broadSecretReference,
      workflowFile + " must not expose secrets or github.token through workflow/job-level env; scope them to the steps that require them"
    );
    index = end - 1;
  }
}

const offlineWorkflow = readFileSync(".github/workflows/refresh-offline-content.yml", "utf8");
const androidReleaseWorkflow = readFileSync(".github/workflows/publish-android-release-assets.yml", "utf8");
function getWorkflowStep(workflowText: string, stepName: string) {
  const start = workflowText.indexOf("- name: " + stepName);
  assert.ok(start >= 0, "missing workflow step: " + stepName);
  const next = workflowText.indexOf("\n      - name:", start + 1);
  return workflowText.slice(start, next < 0 ? workflowText.length : next);
}
assert.match(
  getWorkflowStep(offlineWorkflow, "Checkout canonical main branch"),
  /persist-credentials:\s*false/,
  "write-capable offline-content jobs must not persist the checkout token"
);
const offlineCommitStep = getWorkflowStep(offlineWorkflow, "Commit and open a reviewable snapshot pull request");
assert.match(offlineCommitStep, /gh auth setup-git/, "offline-content git push must use the step-scoped GH_TOKEN");
assert.match(offlineCommitStep, /GH_TOKEN:\s*\$\{\{\s*secrets\.GH_TOKEN\s*\|\|\s*github\.token\s*\}\}/);
assert.match(
  getWorkflowStep(androidReleaseWorkflow, "Checkout exact release ref"),
  /persist-credentials:\s*false/,
  "release asset jobs must not persist their write-capable checkout token"
);
for (const step of androidReleaseWorkflow.split(/(?=^      - name: )/m)) {
  if (/\n        run:/.test(step) && /\bgh\s+(?:api|release|run|pr|repo|auth)\b/.test(step)) {
    assert.match(step, /GH_TOKEN:\s*\$\{\{\s*github\.token\s*\}\}/, "every GitHub CLI step must receive its token explicitly");
  }
}

console.log("GitHub workflow dispatch environment policy checks passed.");

/*
 * The half of the policy that never ran.
 *
 * `if (!isVercelRuntime) return true` meant the production rule had never been applied to the
 * deployment that serves the site: the app runs on Cloudflare Workers, where VERCEL and
 * VERCEL_URL are unset. These cases pin the rule on the runtime that actually runs it, and they
 * are the reason the fix must not simply invert the early return: denying the Worker would break
 * the publish button, which dispatches through this same function.
 */
const runtimeCases: Array<{
  name: string;
  env: Record<string, string | undefined>;
  runtime: "cloudflare-workers" | "vercel" | "node";
  expected: boolean;
}> = [
  {
    name: "the deployed Worker is production and may dispatch",
    env: { NODE_ENV: "production" },
    runtime: "cloudflare-workers",
    expected: true,
  },
  {
    name: "the Worker naming a non-main ref is refused",
    env: { NODE_ENV: "production", VERCEL_GIT_COMMIT_REF: "release/tag" },
    runtime: "cloudflare-workers",
    expected: false,
  },
  {
    name: "a non-Vercel runtime that reports preview is refused",
    env: { VERCEL_ENV: "preview" },
    runtime: "node",
    expected: false,
  },
  {
    name: "local development keeps its dispatch",
    env: {},
    runtime: "node",
    expected: true,
  },
];

for (const testCase of runtimeCases) {
  assert.equal(
    isGitHubWorkflowDispatchAllowed(testCase.env, testCase.runtime),
    testCase.expected,
    testCase.name,
  );
}

// The dispatch helper must pass NODE_ENV through as well, or the policy reads a variable the
// Worker never sets and lands back on the old behaviour.
assert.ok(
  dispatchSource.includes("NODE_ENV: process.env.NODE_ENV"),
  "dispatch helper must pass NODE_ENV to the environment policy",
);
