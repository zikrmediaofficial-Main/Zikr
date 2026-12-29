import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { ANDROID_DEBUG_PATH_FILTERS, CIRCLECI_VALIDATION_PATH_FILTERS, getRequiredPullRequestCheckNames } from "../lib/release-gate-checks.mjs";

const deployWorkflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
const releaseWorkflow = readFileSync(".github/workflows/release-finalization.yml", "utf8");
const androidReleaseWorkflow = readFileSync(".github/workflows/publish-android-release-assets.yml", "utf8");
const androidRecoveryDispatchWorkflow = readFileSync(".github/workflows/dispatch-android-release-recovery.yml", "utf8");
const gate = stripComments(readFileSync("scripts/verify-release-gates.mjs", "utf8"));

const androidWorkflowPaths = readFileSync(".github/workflows/android-native-login-test.yml", "utf8");
const circleValidationPaths = readFileSync(".github/workflows/circleci-config-validation.yml", "utf8");
for (const path of ANDROID_DEBUG_PATH_FILTERS) {
  assert.ok(androidWorkflowPaths.includes(`"${path}"`), "release gate Android path policy must match the Android workflow filter: " + path);
}
for (const path of CIRCLECI_VALIDATION_PATH_FILTERS) {
  assert.ok(circleValidationPaths.includes(`"${path}"`), "release gate CircleCI path policy must match the CircleCI workflow filter: " + path);
}
assert.deepEqual(getRequiredPullRequestCheckNames(["README.md"]), ["ZIKR / Quality Gate"], "unrelated changes must not require path-filtered checks that did not run");
assert.deepEqual(getRequiredPullRequestCheckNames(["android/app/src/main/AndroidManifest.xml"]), ["ZIKR / Quality Gate", "Build Android Debug APK"]);
assert.deepEqual(getRequiredPullRequestCheckNames(["src/features/auth/actions.ts"]), ["ZIKR / Quality Gate", "Build Android Debug APK"]);
assert.deepEqual(getRequiredPullRequestCheckNames([".circleci/config.yml"]), ["ZIKR / Quality Gate", "Validate CircleCI configuration"]);
assert.deepEqual(getRequiredPullRequestCheckNames([".github/workflows/circleci-config-validation.yml"]), ["ZIKR / Quality Gate", "Validate CircleCI configuration"]);
assert.deepEqual(getRequiredPullRequestCheckNames(["android/app/build.gradle", ".circleci/config.yml"]), ["ZIKR / Quality Gate", "Build Android Debug APK", "Validate CircleCI configuration"]);
assert.throws(() => getRequiredPullRequestCheckNames(null), /changedPaths/, "release gate path selection must fail closed on malformed changed-file data");
const videoDeleteIntegration = readFileSync("scripts/tests/video-request-delete.integration.sh", "utf8");
// The contract used to pin the single `SELECT 1` that this step waited on. That wait was the defect:
// the postgres image starts a temporary server during initdb, answers `SELECT 1` from it, and shuts
// it down, so the check passed against a server that was about to stop. Readiness is now the real
// server - two "ready to accept connections" lines in the container log, and the same postmaster
// answering twice, two seconds apart - and this asserts that shape instead, at least as strictly as
// before: the old assertion is replaced by two, plus the standing refusal of pg_isready.
assert.match(
  videoDeleteIntegration,
  /database system is ready to accept connections/,
  "the video-request integration must count the image's own ready lines, so a temporary initdb server cannot pass as the real one",
);
assert.match(
  videoDeleteIntegration,
  /pg_postmaster_start_time\(\)/,
  "the video-request integration must prove the same postmaster answered twice, not that one answered once",
);
assert.doesNotMatch(videoDeleteIntegration, /pg_isready/, "pg_isready can pass before POSTGRES_DB initialization completes");


const circleCiConfig = readFileSync(".circleci/config.yml", "utf8");
const androidDraftStart = circleCiConfig.indexOf("  android-release-draft:");
const androidRebuildStart = circleCiConfig.indexOf("  android-rebuild:", androidDraftStart);
const androidDraftJob = circleCiConfig.slice(androidDraftStart, androidRebuildStart);
assert.ok(androidDraftStart >= 0 && androidRebuildStart > androidDraftStart, "the read-only Android release verifier must remain a distinct CircleCI job");
assert.doesNotMatch(androidDraftJob, /context:\s*\n\s*-\s*android-signing/, "read-only Android release verification must not receive the Android signing context");
assert.doesNotMatch(
  androidDraftJob,
  /^\s*(?:GH_TOKEN|ANDROID_KEYSTORE_BASE64|ANDROID_KEYSTORE_PASSWORD|ANDROID_KEY_ALIAS|ANDROID_KEY_PASSWORD):\s*(?!"")\S.*$/m,
  "read-only Android release verification must not contain non-empty release-write or signing secret values",
);
// The empty job-level values intentionally shadow inherited CircleCI context secrets.
// expectBlankCircleCiEnv below verifies the exact empty assignments for this read-only job.
assert.doesNotMatch(androidDraftJob, /Authorization:\s*"Bearer"/, "public release metadata verification must not need a write-capable GitHub token");
assert.ok(
  androidDraftJob.includes('const repository = "zikrmediaofficial-Main/Zikr";') &&
    androidDraftJob.includes('"https://api.github.com/repos/" + repository'),
  "the verifier must continue to inspect the public canonical GitHub repository",
);
const workflowStart = circleCiConfig.indexOf("\nworkflows:");
const workflowConfig = circleCiConfig.slice(workflowStart);
const releaseBranchFilters = [
  "/^fix\\/production-web-release-optional-aasa-20261120$/",
  "/^fix\\/android-release-signed-tag-gate-20261121$/",
];
for (const jobName of ["source-verify", "application-build-docs"]) {
  const invocationStart = workflowConfig.indexOf("      - " + jobName + ":");
  assert.ok(invocationStart >= 0, jobName + " must be invoked by the canonical CircleCI workflow");
  const nextInvocation = workflowConfig.indexOf("\n      - ", invocationStart + 1);
  const invocation = workflowConfig.slice(invocationStart, nextInvocation >= 0 ? nextInvocation : undefined);
  assert.ok(
    releaseBranchFilters.every((filter) => invocation.includes(filter)),
    jobName + " must run on every controlled production-release PR branch so release preflight can verify its CI contexts",
  );
}

const androidRebuildInvocationStart = workflowConfig.indexOf("      - android-rebuild:");
const androidDispatchInvocationStart = workflowConfig.indexOf("      - android-release-dispatch:", androidRebuildInvocationStart);
const nextInvocationAfterDispatch = workflowConfig.indexOf("\n      - ", androidDispatchInvocationStart + 1);
const androidRebuildInvocation = workflowConfig.slice(androidRebuildInvocationStart, androidDispatchInvocationStart);
const androidDispatchInvocation = workflowConfig.slice(androidDispatchInvocationStart, nextInvocationAfterDispatch >= 0 ? nextInvocationAfterDispatch : undefined);
assert.match(androidRebuildInvocation, /context:\s*\n\s*-\s*android-signing/, "the signed Android build must retain its protected signing context");
assert.match(androidDispatchInvocation, /context:\s*\n\s*-\s*android-signing/, "the release dispatch must retain its protected release context for GH_TOKEN only");
const draftInvocationStart = circleCiConfig.indexOf("      - android-release-draft:");
const draftInvocationEnd = circleCiConfig.indexOf("      - supabase-production-gate:", draftInvocationStart);
const draftInvocation = circleCiConfig.slice(draftInvocationStart, draftInvocationEnd);
assert.ok(draftInvocation.includes("only: main"), "the read-only release verifier must remain restricted to canonical main");
assert.doesNotMatch(draftInvocation, /context:\s*\n\s*-\s*android-signing/, "the main-only read-only release check must not inherit signing secrets");
const extractCircleCiJob = (name) => {
  const start = circleCiConfig.indexOf("  " + name + ":\n");
  if (start < 0) return "";
  const tail = circleCiConfig.slice(start + 3);
  const next = /\n  [a-z0-9-]+:\n/.exec(tail);
  return circleCiConfig.slice(start, next ? start + 3 + next.index : undefined);
};
const expectBlankCircleCiEnv = (jobName, names) => {
  const job = extractCircleCiJob(jobName);
  assert.ok(job, "CircleCI job " + jobName + " must exist");
  for (const name of names) {
    const expected = "      " + name + ": \"\"";
    assert.ok(job.includes(expected), jobName + " must shadow unused secret " + name);
  }
};
const secretNames = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "GEMINI_API_KEY", "GH_TOKEN",
  "ANDROID_KEYSTORE_BASE64", "ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEY_ALIAS", "ANDROID_KEY_PASSWORD"];
for (const jobName of ["config-guard", "source-verify", "application-build-docs", "security-audit", "android-release-draft"]) {
  expectBlankCircleCiEnv(jobName, secretNames);
}
expectBlankCircleCiEnv("supabase-production-gate", ["GEMINI_API_KEY", "GH_TOKEN",
  "ANDROID_KEYSTORE_BASE64", "ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEY_ALIAS", "ANDROID_KEY_PASSWORD"]);
expectBlankCircleCiEnv("english-content-sync", ["GH_TOKEN", "ANDROID_KEYSTORE_BASE64",
  "ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEY_ALIAS", "ANDROID_KEY_PASSWORD"]);
expectBlankCircleCiEnv("android-rebuild", ["GEMINI_API_KEY", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);
expectBlankCircleCiEnv("android-release-dispatch", ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY",
  "GEMINI_API_KEY", "ANDROID_KEYSTORE_BASE64", "ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEY_ALIAS", "ANDROID_KEY_PASSWORD"]);


assert.match(releaseWorkflow, /checks:\s*read/);
assert.match(releaseWorkflow, /statuses:\s*read/);
assert.match(releaseWorkflow, /pull-requests:\s*read/);
assert.ok(releaseWorkflow.includes("node scripts/verify-release-gates.mjs"));
assert.ok(
  releaseWorkflow.indexOf("verify-release-gates.mjs") < releaseWorkflow.indexOf("Verify production already carries every migration this release ships"),
  "canonical owner identity and exact-commit checks must run before production smoke requests",
);
assert.doesNotMatch(releaseWorkflow, /Quality gate:\s*PASSED/i, "the workflow must not hardcode a successful quality-gate claim");

assert.doesNotMatch(gate, /CODEOWNERS|CODEOWNER|hasCurrentCodeOwnerApproval/,
  "release preflight must not depend on CODEOWNERS or separate reviewer records");
assert.ok(gate.includes("findMergedMainPullRequest(pullRequests, pullRequestLookupSha)"),
  "release preflight must delegate exact merged-main PR lookup to its validated helper");
assert.match(gate, /pullRequest\.user\?\.login/);
assert.match(gate, /pullRequest\.head\?\.repo\?\.full_name/);
assert.match(gate, /canonical GitHub repository owner/);
assert.match(gate, /check-runs/);
assert.ok(gate.includes("ci/circleci:"));
assert.ok(gate.includes('const GITHUB_MIRROR_STATUS_PREFIX = "ci/github: "'), "release preflight must accept the GitHub Actions CI mirror as a second source for the required contexts");
assert.ok(gate.includes("requiredContextCandidates(name)"), "release preflight must resolve each required context from either CI source");
assert.ok(gate.includes('status.context.startsWith("ci/github:")'), "release preflight must fail on a non-success CI mirror context");
const ciMirrorWorkflow = readFileSync(".github/workflows/ci-mirror.yml", "utf8");
const qualityGateWorkflow = readFileSync(".github/workflows/quality-gate.yml", "utf8");
assert.ok(!ciMirrorWorkflow.includes("ci/circleci:"), "the CI mirror must never post a status under a CircleCI context name");

// Three operational contexts remain in CI Mirror. The fourth, source-verify, is
// published by the canonical Quality Gate after its full verification suite; running
// it again in CI Mirror would duplicate the same 989-entry test chain.
for (const contextName of ["config-guard", "application-build-docs", "android-release-draft"]) {
  assert.ok(
    ciMirrorWorkflow.includes('STATUS_CONTEXT: "ci/github: ' + contextName + '"'),
    "the CI mirror must publish the required operational gate context: " + contextName,
  );
  assert.ok(
    releaseWorkflow.includes("ci/github: " + contextName),
    "the production release must accept the CI mirror context: " + contextName,
  );
}
assert.ok(
  qualityGateWorkflow.includes('STATUS_CONTEXT: "ci/github: source-verify"'),
  "the canonical Quality Gate must publish source-verify after its full verification suite",
);
assert.ok(
  releaseWorkflow.includes("ci/github: source-verify"),
  "the production release must accept the canonical Quality Gate source-verify context",
);
assert.ok(
  !ciMirrorWorkflow.includes('STATUS_CONTEXT: "ci/github: source-verify"'),
  "CI Mirror must not re-publish or re-run the canonical source-verify gate",
);
assert.match(gate, /required check/);
assert.match(gate, /pending/);

console.log("Release preflight contract passed: canonical GitHub owner identity, exact commit checks, and production smoke ordering are enforced.");


assert.ok(releaseWorkflow.includes("pull-requests: read"));
assert.ok(releaseWorkflow.includes("name: Verify canonical GitHub owner identity before production changes"));
assert.ok(releaseWorkflow.includes("GITHUB_TOKEN: ${{ github.token }}"));
assert.ok(releaseWorkflow.includes('REQUIRE_VERCEL_STATUS: "false"'));
const releasePreflightIndex = releaseWorkflow.indexOf("node scripts/verify-release-gates.mjs");
const releaseMigrationIndex = releaseWorkflow.indexOf("Verify production already carries every migration this release ships");
const releaseFunctionDeployIndex = releaseWorkflow.indexOf("supabase functions deploy");
const releaseCloudflareDeployIndex = releaseWorkflow.indexOf("uses: ./.github/workflows/deploy-cloudflare.yml");
const releaseRestoreIndex = releaseWorkflow.indexOf("Verify the source-verified Quran tafsir corpus is intact");
assert.ok(releasePreflightIndex >= 0, "production deployment must run the release identity preflight");
assert.ok(releaseMigrationIndex > releasePreflightIndex, "release identity preflight must run before the production migration-coverage check");
assert.ok(releaseFunctionDeployIndex > releasePreflightIndex, "release identity preflight must run before Edge Function deployment");
for (const functionName of [
  "prayer-notification-worker",
  "source-verified-content-agent",
  "spiritual-ai",
  "health",
]) {
  assert.ok(
    releaseWorkflow.includes(`supabase functions deploy ${functionName} --project-ref`),
    `the approved production release must deploy ${functionName}, including consumers of changed shared Edge Function modules`,
  );
}

assert.ok(releaseCloudflareDeployIndex > releasePreflightIndex, "release identity preflight must run before the Cloudflare deployment");
assert.ok(releaseRestoreIndex > releasePreflightIndex, "release identity preflight must run before the production corpus check");

assert.ok(gate.includes("REQUIRE_VERCEL_STATUS"));
assert.ok(gate.includes('const requireVercelStatus = requireVercelStatusSetting !== "false"'));
assert.ok(gate.includes("ALLOW_PRIVATE_ANDROID_DRAFT_FAILURE"));
assert.ok(gate.includes('const allowPrivateAndroidDraftFailure = allowPrivateAndroidDraftFailureSetting === "true"'));
assert.ok(gate.includes('await requireCircleCiStatuses(pullRequest.head.sha, "PR #" + pullRequest.number + " head statuses", false, false, false);'), "PR head checks must require the path-appropriate GitHub checks and config validation, not post-merge application build contexts");
assert.ok(gate.includes('requireCircleCiStatuses(\n  commitSha,\n  "Merged commit statuses",\n  requireVercelStatus,\n  true,\n  allowPrivateAndroidDraftFailure,\n);'), "merged release commits must still require all source/build statuses and only permit the authenticated private-draft visibility fallback");
assert.ok(gate.includes('status.context === "ci/circleci: android-release-draft"') && gate.includes("privateDraftVisibilityFailure?.state === \"failure\""), "only an authenticated manual recovery may tolerate the exact private-draft visibility failure");
assert.ok(androidReleaseWorkflow.includes("ALLOW_PRIVATE_ANDROID_DRAFT_FAILURE: ${{ github.event_name == 'workflow_dispatch' && inputs.retry == true }}"), "only the manually authenticated Android recovery publisher may enable the private-draft visibility fallback");
assert.ok(
  !/vercel (build|pull|deploy)/.test(releaseWorkflow),
  "the controlled release must not contain a Vercel build, pull or deploy path",
);
assert.ok(
  deployWorkflow.includes("workflow_call:"),
  "the Cloudflare deploy must be callable by the release workflow so one pipeline deploys both Workers",
);
assert.ok(
  deployWorkflow.includes('--tag "$GITHUB_SHA"'),
  "every Worker upload must be tagged with the commit so the readiness gate can verify it",
);


assert.ok(androidReleaseWorkflow.includes("pull-requests: read"));
assert.ok(androidReleaseWorkflow.includes("id: resolve_tag"));
assert.ok(androidReleaseWorkflow.includes('echo "tag_target_sha=$TAG_TARGET_SHA" >> "$GITHUB_OUTPUT"'));
assert.ok(androidReleaseWorkflow.includes("RELEASE_COMMIT_SHA: ${{ steps.resolve_tag.outputs.tag_target_sha }}"));
assert.ok(androidReleaseWorkflow.includes('REQUIRE_VERCEL_STATUS: "false"'));
assert.ok(androidReleaseWorkflow.includes("name: Verify canonical GitHub owner identity before publishing Android assets"));
const androidPreflightIndex = androidReleaseWorkflow.indexOf("node scripts/verify-release-gates.mjs");
const androidPrerequisitesIndex = androidReleaseWorkflow.indexOf("Verify all CircleCI and GitHub release prerequisites before waiting for artifacts");
const androidUploadIndex = androidReleaseWorkflow.indexOf('gh release upload "$TAG"');
const androidPublishIndex = androidReleaseWorkflow.indexOf('gh api --method PATCH "repos/${GITHUB_REPOSITORY}/releases/${RELEASE_ID}"');
assert.ok(androidPreflightIndex >= 0, "Android publisher must run the release identity preflight");
assert.ok(androidPrerequisitesIndex > androidPreflightIndex, "release identity preflight must run before release prerequisite polling");
assert.ok(androidUploadIndex > androidPreflightIndex, "release identity preflight must run before uploading release assets");
assert.ok(androidPublishIndex > androidPreflightIndex, "release identity preflight must run before publishing a GitHub Release");

assert.ok(gate.includes("process.env.RELEASE_COMMIT_SHA?.trim() || process.env.GITHUB_SHA?.trim()"));
assert.ok(gate.includes("RELEASE_COMMIT_SHA or GITHUB_SHA"));
console.log("Release preflight contract passed.");

// The script, not the exact command line: it is invoked with --import so it carries the CI smoke
// header the canonical host's scripted-client rule skips on. Pinning the whole command here made a
// fix to how the check reaches the site look like a missing check.
const readinessIndex = releaseWorkflow.indexOf("scripts/verify-cloudflare-deployment-ready.mjs");
assert.ok(
  releaseWorkflow.includes(
    "node --import ./scripts/ci-fetch-header.mjs scripts/verify-cloudflare-deployment-ready.mjs",
  ),
  "the readiness gate must read the canonical host with the CI smoke header the zone rule skips on",
);
const supabaseHealthIndex = releaseWorkflow.indexOf("node scripts/verify-supabase-edge-health.mjs");
const productionSmokeIndex = releaseWorkflow.indexOf("run: pnpm production:smoke");
assert.ok(readinessIndex >= 0, "the release must verify the deployed Worker carries the approved commit");
assert.ok(supabaseHealthIndex > readinessIndex, "the deployed Supabase health function must be checked after the Worker is verified");
assert.ok(productionSmokeIndex > supabaseHealthIndex, "public production smoke must run after deployment and Edge Function health checks");
assert.ok(releaseWorkflow.includes("node scripts/verify-supabase-edge-health.mjs"));

assert.ok(
  releaseWorkflow.includes("if app_id:") &&
    releaseWorkflow.includes("Optional iOS Universal Links") &&
    releaseWorkflow.includes("Invalid iOS Universal Links App ID"),
  "website production release must warn when the optional Apple App ID is absent but still reject malformed configured IDs",
);
assert.ok(releaseWorkflow.includes("NEXT_PUBLIC_SUPABASE_URL: ${{ vars.NEXT_PUBLIC_SUPABASE_URL }}"), "the release must read the approved Supabase URL from the repository variable");
assert.ok(releaseWorkflow.includes("SUPABASE_URL must point to the approved ZIKR production project"));

assert.ok(releaseWorkflow.includes("EXPECTED_COMMIT_SHA: ${{ github.sha }}"), "the readiness gate must verify the exact approved commit");
assert.ok(releaseWorkflow.includes("EXPECTED_SCRIPT_NAME: zikr"), "the readiness gate must verify the production Worker, not any Worker");
assert.ok(releaseWorkflow.includes("secrets: inherit"), "the reusable Cloudflare deploy must receive the repository secrets");

assert.ok(
  releaseWorkflow.includes('r"https://ntflviervzcsrxndbpuk\\.supabase\\.co/?"'),
  "production Supabase URL validation must use a literal-dot regex",
);
assert.ok(
  releaseWorkflow.includes('github_env.write(f"SUPABASE_URL={supabase_url.rstrip(\'/\')}\\n")'),
  "the production Supabase URL must be exported to later release steps with a real newline",
);
assert.ok(
  releaseWorkflow.includes("CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}"),
  "the release must deploy with the Cloudflare account credential, not a Vercel one",
);


assert.match(
  androidReleaseWorkflow,
  /\(github\.event_name == 'push' && github\.ref_type == 'tag'\)/,
  "automatic tag publication must remain available only to tag-push events",
);
assert.match(
  androidReleaseWorkflow,
  /github\.event_name == 'workflow_dispatch' &&[\s\S]*?inputs\.retry == true[\s\S]*?github\.ref_type == 'tag'/,
  "manual tag dispatch must require the explicit retry input",
);
assert.doesNotMatch(
  androidReleaseWorkflow,
  /if:\s*>-\s*\n\s*github\.ref_type == 'tag'\s*\|\|/,
  "a tag ref alone must not authorize manual publisher dispatch",
);
const manualRecoveryGuardIndex = androidReleaseWorkflow.indexOf("Verify explicit recovery guard for manual dispatch");
const androidOwnerIdentityPreflightIndex = androidReleaseWorkflow.indexOf("Verify canonical GitHub owner identity before publishing Android assets");
assert.ok(manualRecoveryGuardIndex >= 0 && manualRecoveryGuardIndex < androidOwnerIdentityPreflightIndex,
  "manual recovery authorization must run before the release identity preflight and every release mutation");
for (const required of [
  "docs/finalization/RELEASE_RETRY.flag",
  '"RETRY"',
  "docs/releases/${version}.md",
  "TAG_TARGET_SHA",
  "GITHUB_SHA",
  "ci/circleci: android-rebuild",
  'if [[ "${tag}" != "${TAG}" ]]',
  'releases?per_page=100',
  "matching_releases",
  "matching_count",
  "release_prerelease",
  '"${release_draft}" != "true"',
]) {
  assert.ok(androidReleaseWorkflow.includes(required), "manual publisher retry must enforce " + required);
}
assert.ok(androidRecoveryDispatchWorkflow.includes("docs/finalization/RELEASE_RETRY.flag"),
  "the recovery dispatcher must retain the repository retry flag");
assert.ok(androidRecoveryDispatchWorkflow.includes('context.ref === "refs/tags/" + tag'),
  "the recovery dispatcher must retain exact tag-dispatch handling");
assert.ok(androidRecoveryDispatchWorkflow.includes('item.context === "ci/circleci: android-rebuild"'),
  "the recovery dispatcher must retain the signed-build status gate");

import {
  findMergedMainPullRequest,
  getPullRequestLookupCommitSha,
} from "../lib/release-gate-pr.mjs";

const releaseSourceSha = "a".repeat(40);
const approvedMainMergeSha = "b".repeat(40);
const androidPreparationCommit = {
  commit: { message: "release: prepare Android v1.1.16 atomically" },
  parents: [{ sha: approvedMainMergeSha }],
};
assert.equal(
  getPullRequestLookupCommitSha(releaseSourceSha, androidPreparationCommit),
  approvedMainMergeSha,
  "Android preparation commits must use their sole merged-main parent to locate the originating PR",
);
assert.equal(
  getPullRequestLookupCommitSha(releaseSourceSha, {
    commit: { message: "fix(android-release): repair release metadata" },
    parents: [{ sha: approvedMainMergeSha }],
  }),
  releaseSourceSha,
  "ordinary commits must use their own exact merged-PR commit for source lookup",
);
assert.throws(
  () => getPullRequestLookupCommitSha(releaseSourceSha, {
    commit: { message: "release: prepare Android v1.1.16 atomically" },
    parents: [],
  }),
  /exactly one parent/,
  "malformed Android preparation commits must fail closed",
);
const approvedParentPullRequest = {
  number: 999,
  base: { ref: "main" },
  merged_at: "2026-11-20T21:00:00Z",
  merge_commit_sha: approvedMainMergeSha,
};
assert.equal(
  findMergedMainPullRequest([approvedParentPullRequest], approvedMainMergeSha),
  approvedParentPullRequest,
  "the exact merged-main parent PR must be selected",
);
assert.equal(
  findMergedMainPullRequest([approvedParentPullRequest], "c".repeat(40)),
  undefined,
  "a PR for a different commit must never be accepted as the source PR",
);
assert.match(gate, /getPullRequestLookupCommitSha\(commitSha, sourceCommit\)/);
assert.match(gate, /findMergedMainPullRequest\(pullRequests, pullRequestLookupSha\)/);
assert.match(gate, /findMergedMainPullRequestByMergeCommit\(pullRequestLookupSha\)/, "the gate must fall back to the pull-request listing when the commit association index lags");
assert.match(gate, /state=closed&base=main&sort=updated&direction=desc/, "the fallback must read closed pull requests based on main only");
assert.match(gate, /findMergedMainPullRequest\(pulls, sha\)/, "the fallback must apply the same merged-main-PR matcher, not a weaker one");
assert.doesNotMatch(gate, /SKIP_RELEASE_GATE|BYPASS_RELEASE_GATE/, "the fallback must not add a bypass switch");


const androidPublisher = readFileSync(".github/workflows/publish-android-release-assets.yml", "utf8");
assert.ok(androidPublisher.includes("GitHub cryptographic tag signature and exact commit target"), "Android asset publisher must verify the signed Git tag before asset upload");
assert.ok(androidPublisher.includes("verification.verified // false") && androidPublisher.includes('\"$signature_reason\" == \"valid\"'), "Android asset publisher must require GitHub's valid GPG signature result");

// A migration that merges between the parent commit and the release SHA is already
// recorded in production (the Supabase GitHub integration applies migrations when
// they land on main). The baseline worktree at the parent cannot contain that version,
// so the parent-commit check must fall back to the release commit - and only for that
// exact reason, and only when the release commit actually carries the version.
const releaseWorkflowForCarriedMigrations = readFileSync(".github/workflows/release-finalization.yml", "utf8");
assert.ok(
  releaseWorkflowForCarriedMigrations.includes("has no matching local SQL file"),
  "the baseline step must recognise the release-carried migration case explicitly",
);
assert.ok(
  releaseWorkflowForCarriedMigrations.includes('git worktree add --detach "${release_tree}" "${GITHUB_SHA}"'),
  "the fallback must verify against the release commit itself, not a loosened check",
);
assert.ok(
  releaseWorkflowForCarriedMigrations.includes('ls "${release_tree}/supabase/migrations/${version}"_*.sql'),
  "the fallback must prove the release commit carries each production-recorded version",
);
assert.ok(
  releaseWorkflowForCarriedMigrations.includes("Baseline verification failed for a reason other than release-carried migrations."),
  "every other baseline failure must still stop the release",
);

// The release must be able to read production without the Management API token: the IPv4
// session pooler answers psql from a runner, and a token that loses its database permission
// has already stopped one release. These assertions keep the transport honest.
const migrationCoverageStep = releaseWorkflow.slice(
  releaseWorkflow.indexOf("name: Verify production already carries every migration this release ships"),
  releaseWorkflow.indexOf("name: Verify the source-verified Quran tafsir corpus is intact"),
);
assert.match(
  migrationCoverageStep,
  /SUPABASE_DB_URL: \$\{\{ env\.SUPABASE_DB_URL \}\}/,
  "the migration coverage gate must read production over the pooler when it is configured",
);
const tafsirCorpusStep = releaseWorkflow.slice(
  releaseWorkflow.indexOf("name: Verify the source-verified Quran tafsir corpus is intact"),
  releaseWorkflow.indexOf("name: Verify production schema after migration"),
);
assert.match(
  tafsirCorpusStep,
  /SUPABASE_DB_URL: \$\{\{ env\.SUPABASE_DB_URL \}\}/,
  "the tafsir corpus gate must read production over the pooler when it is configured",
);

const { spawnSync } = await import("node:child_process");
const deadPooler = spawnSync("python3", ["scripts/supabase-management-sql.py", "SELECT 1"], {
  encoding: "utf8",
  env: { ...process.env, SUPABASE_DB_URL: "postgresql://postgres.ref:pw@127.0.0.1:1/postgres", SUPABASE_ACCESS_TOKEN: "", EXPECTED_PROJECT_REF: "" },
});
assert.notEqual(deadPooler.status, 0, "an unreachable configured database must fail the gate");
assert.match(
  deadPooler.stderr,
  /^PSQL_ERROR:/,
  "with SUPABASE_DB_URL set the statement must go over the database, never the Management API",
);
const noTransport = spawnSync("python3", ["scripts/supabase-management-sql.py", "SELECT 1"], {
  encoding: "utf8",
  env: { ...process.env, SUPABASE_DB_URL: "", SUPABASE_ACCESS_TOKEN: "", EXPECTED_PROJECT_REF: "ntflviervzcsrxndbpuk" },
});
assert.notEqual(noTransport.status, 0, "no configured transport must fail the gate, not pass it");
assert.match(
  noTransport.stderr,
  /SUPABASE_ACCESS_TOKEN is required/,
  "without a database URL the Management API path must still demand its token",
);
// An Edge Function deploy needs a Management-API scope that the release token may not hold.
// The release may skip that deploy only when production provably already runs main's
// functions: the diff against the recorded deployed commit must be the shared CORS module or
// a declared inert change, and the live functions must answer main's own CORS contract.
// These assertions are what stop the skip from becoming a way to green a release that
// silently leaves real function code undeployed.
const { classifyFunctionChanges, parseCorsContract } = await import("../verify-deployed-edge-functions.mjs");

const corsContract = parseCorsContract(stripComments(readFileSync("supabase/functions/_shared/cors.ts", "utf8")));
assert.equal(corsContract.canonicalOrigin, "https://zikrmediaofficial.dpdns.org", "the CORS contract must be read from main's own cors.ts");
assert.ok(corsContract.knownOrigins.includes(corsContract.canonicalOrigin), "the canonical origin must be inside the allow-list");
assert.ok(corsContract.knownOrigins.length >= 2, "the allow-list must list the hosts the site is served from");
assert.match(corsContract.allowMethods, /OPTIONS/, "the contract must allow the preflight method it is probed with");

const exemptions = JSON.parse(readFileSync("scripts/edge-function-deploy-exemptions.json", "utf8")).exemptions;
for (const entry of exemptions) {
  assert.ok(entry.path && entry.added_lines_match && entry.removed_lines_match && entry.why, "every exemption must name a path, both line patterns and a reason");
  assert.doesNotMatch(entry.added_lines_match, /\.\*/, "an exemption must never match a whole line loosely");
}

const exemptPath = exemptions[0].path;
const exemptDiff = new Map([[exemptPath, { added: ["  Deno.env.get(\"PUSH_CONTACT\") ?? \"mailto:admin@zikrmediaofficial.dpdns.org\";"], removed: ["  Deno.env.get(\"PUSH_CONTACT\") ?? \"mailto:admin@zikrmediaofficial.vercel.app\";"] }]]);
const exemptVerdict = classifyFunctionChanges({ changedFiles: [exemptPath], diffs: exemptDiff, exemptions });
assert.equal(exemptVerdict.blocked.length, 0, "an exact declared inert change may be skipped");
assert.equal(exemptVerdict.exempted.length, 1, "the inert change must be recorded, not silently dropped");

const extraLine = new Map([[exemptPath, { added: [...exemptDiff.get(exemptPath).added, "  console.log(\"delivery changed\");"], removed: exemptDiff.get(exemptPath).removed }]]);
const widenedVerdict = classifyFunctionChanges({ changedFiles: [exemptPath], diffs: extraLine, exemptions });
assert.deepEqual(widenedVerdict.blocked, [exemptPath], "an exemption must not cover a change that adds any other line");

const logicChange = classifyFunctionChanges({ changedFiles: ["supabase/functions/spiritual-ai/index.ts"], diffs: new Map([["supabase/functions/spiritual-ai/index.ts", { added: ["  if (blocked) return;"], removed: [] }]]), exemptions });
assert.deepEqual(logicChange.blocked, ["supabase/functions/spiritual-ai/index.ts"], "function logic outside the shared CORS module must require a real deploy");

const corsChange = classifyFunctionChanges({ changedFiles: ["supabase/functions/_shared/cors.ts"], diffs: new Map([["supabase/functions/_shared/cors.ts", { added: ["// comment"], removed: [] }]]), exemptions });
assert.deepEqual(corsChange.probes, ["supabase/functions/_shared/cors.ts"], "a CORS change must be proven live, never exempted");
assert.equal(corsChange.blocked.length, 0, "a CORS change alone is provable");

const baseline = JSON.parse(readFileSync(".github/edge-functions-deployed.json", "utf8"));
assert.match(baseline.commit, /^[0-9a-f]{40}$/, "the deployed baseline must record a full commit");

assert.ok(
  releaseWorkflow.includes("edge_functions_skip_reason:"),
  "the release must declare the skip input instead of hiding the decision in a boolean",
);
const deploySteps = releaseWorkflow.split("\n      - name: ").slice(1).filter((step) => /^Deploy .*Edge Function/.test(step));
assert.equal(deploySteps.length, 4, "the four Edge Function deploys must still be in the release");
for (const step of deploySteps) {
  assert.match(
    step.split("\n")[1] ?? "",
    /if: inputs\.edge_functions_skip_reason == ''/,
    "every Edge Function deploy must be conditional on the skip input being empty: " + step.split("\n")[0],
  );
}
const skipStep = releaseWorkflow.slice(
  releaseWorkflow.indexOf("name: Prove production already runs main's Edge Functions"),
  releaseWorkflow.indexOf("name: Deploy source-controlled Supabase Edge Functions"),
);
assert.match(skipStep, /if: inputs\.edge_functions_skip_reason != ''/, "the proof step must run exactly when the skip is requested");
assert.match(skipStep, /node scripts\/verify-deployed-edge-functions\.mjs --project-ref/, "the skip must be proven by the verifier, not asserted in YAML");
assert.doesNotMatch(releaseWorkflow, /continue-on-error: true[\s\S]{0,200}Edge Function/, "a failed function deploy must never be tolerated with continue-on-error");
