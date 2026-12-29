import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

const cases = [
  { workflow: ".github/workflows/deploy-netlify.yml", job: "deploy", confirmation: "DEPLOY_NETLIFY_PRODUCTION" },
  { workflow: ".github/workflows/db-query.yml", job: "query", confirmation: "RUN_READ_ONLY_PRODUCTION_QUERY" },
  { workflow: ".github/workflows/d1-snapshot-throwaway.yml", job: "snapshot", confirmation: "SNAPSHOT_SUPABASE_TABLES_TO_D1" },
  { workflow: ".github/workflows/db-explain-companion-search.yml", job: "explain", confirmation: "RUN_READ_ONLY_COMPANION_SEARCH_DIAGNOSTICS" },
  { workflow: ".github/workflows/db-hadiths-index-choice.yml", job: "choose", confirmation: "CREATE_HADITHS_FULL_GIN_INDEX" },
  { workflow: ".github/workflows/db-reindex-hadiths-search.yml", job: "reindex", confirmation: "REINDEX_HADITHS_SEARCH_PRODUCTION" },
  { workflow: ".github/workflows/db-vacuum-hadiths.yml", job: "vacuum", confirmation: "VACUUM_HADITHS_PRODUCTION" },
  { workflow: ".github/workflows/provision-smoke-account.yml", job: "provision", confirmation: "PROVISION_SMOKE_ACCOUNT_PRODUCTION" },
  { workflow: ".github/workflows/provision-panel-reader.yml", job: "provision", confirmation: "PROVISION_PANEL_READER_PRODUCTION" },
  { workflow: ".github/workflows/ops-purge-paths.yml", job: "purge", confirmation: "PURGE_PRODUCTION_CACHE_PATHS" },
  { workflow: ".github/workflows/pages-preview.yml", job: "preview", confirmation: "PUBLISH_STATIC_PREVIEW" },
  { workflow: ".github/workflows/cloudinary-private-upload-smoke.yml", job: "cloudinary-private-upload", confirmation: "UPLOAD_AUTHENTICATED_CLOUDINARY_SMOKE" },
  { workflow: ".github/workflows/promo-library-upload.yml", job: "upload", confirmation: "UPLOAD_PROMO_LIBRARY" },
  { workflow: ".github/workflows/upload-episode-film.yml", job: "upload", confirmation: "UPLOAD_EPISODE_FILM_TO_MEDIA_RELEASE" },
  { workflow: ".github/workflows/promo-render.yml", job: "render", confirmation: "RENDER_AND_UPLOAD_PROMO" },
];

for (const item of cases) {
  const source = stripComments(readFileSync(item.workflow, "utf8"));
  const lines = source.split("\n");
  const start = lines.findIndex((line) => line === "  " + item.job + ":");
  assert.notEqual(start, -1, item.workflow + ": expected job " + item.job);
  const end = lines.findIndex((line, index) => index > start && /^  [A-Za-z0-9_-]+:\s*$/.test(line));
  const block = lines.slice(start, end < 0 ? lines.length : end).join("\n");

  assert.match(block, /^    if: github\.ref == ['"]refs\/heads\/main['"] && inputs\.confirmation == ['"][A-Z0-9_]+['"]$/m);
  assert.ok(block.includes("inputs.confirmation == '" + item.confirmation + "'"), item.workflow + ": wrong confirmation token");
  assert.match(block, /^    environment: production$/m, item.workflow + ": protected production environment is required");
  assert.ok(source.includes('description: "Type ' + item.confirmation), item.workflow + ": typed confirmation input must be explicit");
  assert.match(source, /^  workflow_dispatch:/m, item.workflow + ": must be manual dispatch only");
}

const queryWorkflow = readFileSync(".github/workflows/db-query.yml", "utf8");
assert.doesNotMatch(queryWorkflow, /^      sql:\s*$/m, "production diagnostics must not accept caller-provided SQL");
assert.doesNotMatch(queryWorkflow, /inputs\.sql|allow_write/, "production diagnostics must not expose arbitrary SQL or a write bypass");
for (const name of ["migration-status", "statement-timeout", "search-index-health"]) {
  assert.match(queryWorkflow, new RegExp("^          - " + name + "$", "m"));
}
assert.match(queryWorkflow, /case "\$QUERY_NAME" in[\s\S]*migration-status[\s\S]*statement-timeout[\s\S]*search-index-health[\s\S]*esac/);
assert.match(queryWorkflow, /SQL="select /, "only fixed SELECT statements are allowed");

const cloudinaryWorkflow = readFileSync(".github/workflows/cloudinary-private-upload-smoke.yml", "utf8");
assert.match(cloudinaryWorkflow, /^  workflow_dispatch:/m);
assert.doesNotMatch(cloudinaryWorkflow, /^  push:/m, "Cloudinary smoke must not upload on an implicit push");
assert.match(cloudinaryWorkflow, /upload, verify, and immediately delete one authenticated smoke-test asset/);
const cloudinarySmoke = stripComments(readFileSync("scripts/tests/cloudinary-private-video-smoke-upload.mjs", "utf8"));
assert.match(cloudinarySmoke, /\/video\/destroy/);
assert.match(cloudinarySmoke, /cleanup_result: deletionPayload\.result/);
assert.match(cloudinarySmoke, /Manual cleanup is required/);

const previewWorkflow = readFileSync(".github/workflows/pages-preview.yml", "utf8");
assert.match(previewWorkflow, /verify-public-assets-no-secret\.mjs/);


const androidPreflight = readFileSync(".github/workflows/android-release-signing-preflight.yml", "utf8");
assert.match(androidPreflight, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);
assert.match(androidPreflight, /^    environment:\s*\n      name: android-release-signing$/m);

const androidAutoPublish = readFileSync(".github/workflows/auto-publish-android-release.yml", "utf8");
assert.match(androidAutoPublish, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);
assert.match(androidAutoPublish, /^  schedule:/m, "automatic release publisher should remain scheduled only from the default branch");

const backfill = readFileSync(".github/workflows/backfill-film-hash.yml", "utf8");
assert.match(backfill, /^  workflow_dispatch:/m);
assert.doesNotMatch(backfill, /^  push:/m, "service-role backfill must not run code from a side branch");
assert.match(backfill, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);
assert.match(backfill, /^    environment: production$/m);
assert.match(backfill, /APPLY_FILM_HASH_BACKFILL/);

const androidBuild = readFileSync(".github/workflows/build-android-release.yml", "utf8");
assert.match(androidBuild, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);
assert.match(androidBuild, /^    environment: production$/m);
assert.match(androidBuild, /publish_confirmation/);
assert.match(androidBuild, /PUBLISH_ANDROID_RELEASE_ASSETS/);


for (const workflow of [".github/workflows/cf-analytics.yml", ".github/workflows/deploy-serving-version.yml"]) {
  const source = readFileSync(workflow, "utf8");
  assert.match(source, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m, workflow + ": Cloudflare credentials must not be exposed to non-main code");
}

const promoWorkflow = readFileSync(".github/workflows/promo-library-upload.yml", "utf8");
assert.match(promoWorkflow, /pull-requests: write/);
assert.match(promoWorkflow, /GH_TOKEN: \$\{\{ github\.token \}\}/);
assert.match(promoWorkflow, /gh pr create --repo/);
assert.doesNotMatch(promoWorkflow, /git push origin ["']HEAD:\$\{\{ github\.ref_name \}\}/, "promo manifest workflow must never push directly to the dispatch branch or main");
assert.match(promoWorkflow, /automation\/promo-library-upload-\$\{GITHUB_RUN_ID\}/);


const deployCloudflare = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
assert.match(deployCloudflare, /git fetch --unshallow --no-tags origin refs\/heads\/main:refs\/remotes\/origin\/main/);
assert.match(deployCloudflare, /git merge-base --is-ancestor "\$\{GITHUB_SHA\}" refs\/remotes\/origin\/main/);
const deployLines = deployCloudflare.split("\n");
const deployStart = deployLines.findIndex((line) => line === "  deploy:");
assert.notEqual(deployStart, -1);
const deployEnd = deployLines.findIndex((line, index) => index > deployStart && /^  [A-Za-z0-9_-]+:\s*$/.test(line));
const deployBlock = deployLines.slice(deployStart, deployEnd < 0 ? deployLines.length : deployEnd).join("\n");
assert.match(deployBlock, /^    environment: production$/m);


const episodeWorkflow = readFileSync(".github/workflows/upload-episode-film.yml", "utf8");
assert.match(episodeWorkflow, /UPLOAD_EPISODE_FILM_TO_MEDIA_RELEASE/);
assert.match(episodeWorkflow, /^    environment: production$/m);

const promoRender = readFileSync(".github/workflows/promo-render.yml", "utf8");
assert.match(promoRender, /RENDER_AND_UPLOAD_PROMO/);
assert.match(promoRender, /^    environment: production$/m);
assert.match(promoRender, /gh pr create --base main --head/);


const studioSeed = readFileSync(".github/workflows/studio-seed-series.yml", "utf8");
assert.match(studioSeed, /inputs\.apply != true \|\| inputs\.confirmation == 'SEED_STUDIO_SERIES'/);
assert.match(studioSeed, /^    environment: production$/m);

const stagingTest = readFileSync(".github/workflows/staging-two-accounts.yml", "utf8");
assert.match(stagingTest, /^    if: github\.ref == ['"]refs\/heads\/main['"] && inputs\.confirmation == ['"]RUN_STAGING_TWO_ACCOUNT_TEST['"]$/m);
assert.match(stagingTest, /^    environment: staging$/m);

const gpgTest = readFileSync(".github/workflows/gpg-signing-test.yml", "utf8");
assert.match(gpgTest, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);
const gpgTagSigner = readFileSync(".github/workflows/sign-android-release-tag.yml", "utf8");
assert.match(gpgTagSigner, /^  workflow_dispatch:$/m);
assert.doesNotMatch(gpgTagSigner, /^  push:/m, "GPG signing must not execute workflow code from a side branch");
assert.match(gpgTagSigner, /^    if: github\.event_name == ['"]workflow_dispatch['"] && github\.ref == ['"]refs\/heads\/main['"]$/m);
assert.match(gpgTagSigner, /name: android-release-signing/);


for (const [workflow, job] of [
  [".github/workflows/supabase-production-health.yml", "health"],
  [".github/workflows/supabase-org-usage.yml", "read"],
  [".github/workflows/resource-usage-daily.yml", "measure"],
  [".github/workflows/resource-usage-hourly.yml", "measure"],
  [".github/workflows/workers-quota-alert.yml", "quota"],
  [".github/workflows/repo-health.yml", "health"],
  [".github/workflows/served-commit-dispatch.yml", "decide"],
  [".github/workflows/verify-deployed-commit.yml", "verify"],
  [".github/workflows/error-rate-nightly.yml", "guard"],
]) {
  const source = readFileSync(workflow, "utf8");
  const lines = source.split("\n");
  const start = lines.findIndex((line) => line === "  " + job + ":");
  assert.notEqual(start, -1, workflow + ": expected guarded job " + job);
  const blockEnd = lines.findIndex((line, index) => index > start && /^  [A-Za-z0-9_-]+:\s*$/.test(line));
  const jobBlock = lines.slice(start, blockEnd < 0 ? lines.length : blockEnd).join("\n");
  assert.match(jobBlock, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m, workflow + ": manual/scheduled job must only run from main");
}


for (const [workflow, job] of [
  [".github/workflows/contrast-nightly.yml", "baseline"],
  [".github/workflows/cron-worker-liveness.yml", "liveness"],
  [".github/workflows/free-tier-budget-daily.yml", "budget"],
  [".github/workflows/repo-health.yml", "health"],
]) {
  const source = readFileSync(workflow, "utf8");
  const lines = source.split("\n");
  const start = lines.findIndex((line) => line === "  " + job + ":");
  const end = lines.findIndex((line, index) => index > start && /^  [A-Za-z0-9_-]+:\s*$/.test(line));
  const jobBlock = lines.slice(start, end < 0 ? lines.length : end).join("\n");
  assert.match(jobBlock, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);
}

const deployedContrast = readFileSync(".github/workflows/deployed-contrast-schedule.yml", "utf8");
assert.match(deployedContrast, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);
assert.match(deployedContrast, /github\.ref == ['"]refs\/heads\/main['"] && needs\.sweep\.result == 'success'/);
assert.match(deployedContrast, /^    environment: production$/m);

const freeTier = readFileSync(".github/workflows/free-tier-budget-daily.yml", "utf8");
assert.match(freeTier, /^    environment: production$/m);
assert.match(freeTier, /if: always\(\) && github\.ref == ['"]refs\/heads\/main['"]/);

const d1Snapshot = readFileSync(".github/workflows/d1-snapshot-throwaway.yml", "utf8");
assert.match(d1Snapshot, /SNAPSHOT_SUPABASE_TABLES_TO_D1/);
assert.match(d1Snapshot, /^    if: github\.ref == ['"]refs\/heads\/main['"] && inputs\.confirmation == ['"]SNAPSHOT_SUPABASE_TABLES_TO_D1['"]$/m);
assert.match(d1Snapshot, /^    environment: production$/m);


const videoAlert = readFileSync(".github/workflows/generate-ai-video.yml", "utf8");
assert.match(videoAlert, /^    if: github\.ref == ['"]refs\/heads\/main['"] && github\.event_name == ['"]workflow_dispatch['"] && github\.event\.inputs\.alert_self_test == ['"]true['"]$/m);

const prerenderGuard = readFileSync(".github/workflows/prerender-guard-broken-build.yml", "utf8");
assert.match(prerenderGuard, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);
assert.match(prerenderGuard, /^    environment: production$/m);

const previewWorker = readFileSync(".github/workflows/preview-worker-without-database.yml", "utf8");
assert.match(previewWorker, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);
assert.match(previewWorker, /^    environment: preview$/m);


for (const [workflow, job] of [
  [".github/workflows/hady-seed-dry-run.yml", "dry-run"],
  [".github/workflows/hadith-text-guard.yml", "hadith-text"],
  [".github/workflows/heartbeat-watchdog.yml", "watchdog"],
  [".github/workflows/live-chrome-nightly.yml", "guard"],
  [".github/workflows/migration-coverage-full-sweep.yml", "sweep"],
  [".github/workflows/offline-pack-watch.yml", "pack-watch"],
  [".github/workflows/supabase-org-usage.yml", "read"],
]) {
  const source = readFileSync(workflow, "utf8");
  const lines = source.split("\n");
  const start = lines.findIndex((line) => line === "  " + job + ":");
  assert.notEqual(start, -1, workflow + ": expected " + job);
  const end = lines.findIndex((line, index) => index > start && /^  [A-Za-z0-9_-]+:\s*$/.test(line));
  const jobBlock = lines.slice(start, end < 0 ? lines.length : end).join("\n");
  assert.match(jobBlock, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m, workflow + ": credential-bearing workflow must run only from main");
}
const heartbeat = readFileSync(".github/workflows/heartbeat-watchdog.yml", "utf8");
assert.match(heartbeat, /if: always\(\) && github\.ref == ['"]refs\/heads\/main['"]/);
const orgUsage = readFileSync(".github/workflows/supabase-org-usage.yml", "utf8");
assert.match(orgUsage, /^    if: github\.ref == ['"]refs\/heads\/main['"] && inputs\.minutes != ['"]['"]$/m);
assert.match(orgUsage, /^    environment: production$/m);
const liveChrome = readFileSync(".github/workflows/live-chrome-nightly.yml", "utf8");
assert.match(liveChrome, /^    environment: production$/m);
const hadithGuard = readFileSync(".github/workflows/hadith-text-guard.yml", "utf8");
assert.match(hadithGuard, /^    environment: production$/m);


for (const [workflow, job] of [
  [".github/workflows/screen-clip-library-text.yml", "screen"],
  [".github/workflows/refresh-published-links.yml", "refresh"],
  [".github/workflows/repair-quran-credit.yml", "repair"],
  [".github/workflows/rewrite-published-descriptions.yml", "rewrite"],
]) {
  const source = readFileSync(workflow, "utf8");
  const lines = source.split("\n");
  const start = lines.findIndex((line) => line === "  " + job + ":");
  const end = lines.findIndex((line, index) => index > start && /^  [A-Za-z0-9_-]+:\s*$/.test(line));
  const jobBlock = lines.slice(start, end < 0 ? lines.length : end).join("\n");
  assert.match(jobBlock, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m, workflow + ": secrets must not be exposed to an unreviewed dry-run ref");
}


const socialPublisher = readFileSync(".github/workflows/publish-social.yml", "utf8");
assert.match(socialPublisher, /github\.ref == ['"]refs\/heads\/main['"] && needs\.admit-trigger\.outputs\.allowed == ['"]true['"]/);
const stallGuard = readFileSync(".github/workflows/publish-stall-guard.yml", "utf8");
assert.match(stallGuard, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);


const emptyVideoUnpublish = readFileSync(".github/workflows/unpublish-empty-videos-throwaway.yml", "utf8");
assert.match(emptyVideoUnpublish, /github\.ref == ['"]refs\/heads\/main['"] && \(inputs\.apply != true \|\| inputs\.confirmation == ['"]UNPUBLISH_EMPTY_VIDEOS['"]\)/);
assert.match(emptyVideoUnpublish, /^    environment: production$/m);

const videoScheduler = readFileSync(".github/workflows/video-publish-scheduler.yml", "utf8");
assert.match(videoScheduler, /^  schedule:\n    if: .*github\.ref == ['"]refs\/heads\/main['"] && /m);
assert.match(videoScheduler, /^    environment: production$/m);


const appVersionAgreement = readFileSync(".github/workflows/app-version-agreement.yml", "utf8");
assert.match(appVersionAgreement, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);
assert.match(appVersionAgreement, /^    environment: production$/m);


const autoAndroidPublish = readFileSync(".github/workflows/auto-publish-android-release.yml", "utf8");
assert.match(autoAndroidPublish, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);
assert.match(autoAndroidPublish, /^    environment: production$/m);


const androidAssetWorkflow = readFileSync(".github/workflows/publish-android-release-assets.yml", "utf8");
assert.equal((androidAssetWorkflow.match(/^    environment: production$/gm) || []).length, 1, "Android asset publisher must have exactly one protected production environment");
const recitationTimings = readFileSync(".github/workflows/recitation-timings-nightly.yml", "utf8");
assert.match(recitationTimings, /^on:\n  workflow_dispatch:$/m);
assert.doesNotMatch(recitationTimings, /^  schedule:/m, "the known-failing long timing run must remain manually triggered until one full successful dispatch");

assert.match(recitationTimings, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);
assert.match(recitationTimings, /^  contents: write$/m);


const staticFreshness = readFileSync(".github/workflows/static-freshness-nightly.yml", "utf8");
assert.match(staticFreshness, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);
assert.match(staticFreshness, /^    environment: production$/m);

const startupLab = readFileSync(".github/workflows/startup-lab.yml", "utf8");
assert.match(startupLab, /^  workflow_dispatch:$/m);
assert.doesNotMatch(startupLab, /^  push:/m, "Cloudflare startup lab must not execute workflow code from lab branches");
assert.match(startupLab, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);
assert.match(startupLab, /^    environment: production$/m);


const weeklyRead = readFileSync(".github/workflows/zikr-weekly-read.yml", "utf8");
assert.match(weeklyRead, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);
assert.match(weeklyRead, /^    environment: production$/m);

const androidAssetPublisher = readFileSync(".github/workflows/publish-android-release-assets.yml", "utf8");
assert.match(androidAssetPublisher, /^    environment: production$/m);

const releaseFinalization = readFileSync(".github/workflows/release-finalization.yml", "utf8");
assert.match(releaseFinalization, /if: github\.ref == ['"]refs\/heads\/main['"] && github\.event_name == ['"]workflow_dispatch['"] && inputs\.confirmation == ['"]RELEASE['"]/);
const verifyStart = releaseFinalization.split("\n").findIndex((line) => line === "  verify:");
const verifyEnd = releaseFinalization.split("\n").findIndex((line, index) => index > verifyStart && /^  [A-Za-z0-9_-]+:\s*$/.test(line));
const verifyBlock = releaseFinalization.split("\n").slice(verifyStart, verifyEnd < 0 ? undefined : verifyEnd).join("\n");
assert.match(verifyBlock, /^    environment: production$/m);


const servedCommitCheck = readFileSync(".github/workflows/served-commit-check.yml", "utf8");
assert.match(servedCommitCheck, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);


const kidsUnpublish = readFileSync(".github/workflows/kids-content-empty-unpublish.yml", "utf8");
assert.match(kidsUnpublish, /inputs\.apply != ['"]true['"] \|\| inputs\.confirmation == ['"]UNPUBLISH_EMPTY_KIDS_CONTENT['"]/);

const libraryClipUpload = readFileSync(".github/workflows/upload-library-clip.yml", "utf8");
assert.match(libraryClipUpload, /UPLOAD_AND_AUTO_APPROVE_LIBRARY_CLIP/);
assert.match(libraryClipUpload, /^    if: github\.ref == ['"]refs\/heads\/main['"] && inputs\.confirmation == ['"]UPLOAD_AND_AUTO_APPROVE_LIBRARY_CLIP['"]$/m);
assert.match(libraryClipUpload, /^    environment: production$/m);

const verseReflections = readFileSync(".github/workflows/verse-reflections.yml", "utf8");
assert.match(verseReflections, /inputs\.dry_run == ['"]true['"] \|\| inputs\.confirmation == ['"]WRITE_VERSE_REFLECTIONS['"]/);


assert.match(startupLab, /^  workflow_dispatch:/m);
assert.doesNotMatch(startupLab, /^  push:/m, "Cloudflare startup version upload must never run on a side-branch push");
assert.match(startupLab, /UPLOAD_INACTIVE_STARTUP_VERSIONS/);
assert.match(startupLab, /CONFIRMATION: \$\{\{ inputs\.confirmation \}\}/);
assert.match(startupLab, /Validate the explicit production upload confirmation/);
assert.match(startupLab, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);
assert.match(startupLab, /^    environment: production$/m);

for (const [workflow, job] of [
  [".github/workflows/static-freshness-nightly.yml", "freshness"],
  [".github/workflows/videos-refusal-probe-throwaway.yml", "probe"],
  [".github/workflows/deploy-serving-version.yml", "serving"],
]) {
  const source = readFileSync(workflow, "utf8");
  const lines = source.split("\n");
  const start = lines.findIndex((line) => line === "  " + job + ":");
  const end = lines.findIndex((line, index) => index > start && /^  [A-Za-z0-9_-]+:\s*$/.test(line));
  const jobBlock = lines.slice(start, end < 0 ? lines.length : end).join("\n");
  assert.match(jobBlock, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);
  assert.match(jobBlock, /^    environment: production$/m);
}


const wanExtended = readFileSync(".github/workflows/hf-wan-extended-smoke.yml", "utf8");
assert.doesNotMatch(wanExtended, /^  push:/m, "HF free GPU smoke must not be triggered by an ordinary push");
assert.match(wanExtended, /^    if: github\.ref == ['"]refs\/heads\/main['"] && inputs\.confirm_zero_gpu_usage == true$/m);
assert.match(wanExtended, /^    environment: production$/m);


const timingVerifier = readFileSync(".github/workflows/recitation-timings-nightly.yml", "utf8");
assert.match(timingVerifier, /^  workflow_dispatch:$/m);
assert.doesNotMatch(timingVerifier, /^  schedule:/m, "the 4-hour known-failing timing sweep must remain manual until its repair is proven");
assert.match(timingVerifier, /^    if: github\.ref == ['"]refs\/heads\/main['"]$/m);


const timingCommit = stripComments(readFileSync("scripts/quran/commit-timing-allowlist.mjs", "utf8"));
assert.match(timingCommit, /const pushBranch = arg\("push-branch"/);
assert.match(timingCommit, /HEAD:refs\/heads\/\$\{pushBranch\}/);
assert.match(timingCommit, /"gh",\s*\[/);
assert.match(timingCommit, /"pr", "create"/);
assert.doesNotMatch(timingCommit, /HEAD:\$\{branch\}/, "recitation allowlist updates must never push directly to main");
const timingWorkflow = readFileSync(".github/workflows/recitation-timings-nightly.yml", "utf8");
assert.match(timingWorkflow, /^  pull-requests: write$/m);
assert.match(timingWorkflow, /GH_TOKEN: \$\{\{ github\.token \}\}/);
assert.match(timingWorkflow, /--push-branch "automation\/quran-timing-allowlist-\$\{GITHUB_RUN_ID\}"/);


const resourceSnapshot = readFileSync(".github/workflows/resource-usage-daily.yml", "utf8");
assert.match(resourceSnapshot, /^  pull-requests: write$/m);
assert.match(resourceSnapshot, /GH_TOKEN: \$\{\{ github\.token \}\}/);
assert.match(resourceSnapshot, /git push origin "HEAD:refs\/heads\/\$branch"/);
assert.match(resourceSnapshot, /Propose the snapshot through a pull request/);
assert.match(resourceSnapshot, /if: success\(\)/);
assert.match(resourceSnapshot, /gh pr create --repo/);
assert.doesNotMatch(resourceSnapshot, /^          git push\s*$/m, "provider usage snapshots must not push directly to main");


const androidRecovery = readFileSync(".github/workflows/dispatch-android-release-recovery.yml", "utf8");
assert.match(androidRecovery, /^    if: github\.actor == ['"]zikrmediaofficial-Main['"]/m);
assert.match(androidRecovery, /^    environment: production$/m);
assert.match(androidRecovery, /tagTargetSha !== sourceSha/);
assert.match(androidRecovery, /androidBuild\.state !== ["\x27]success["\x27]/);
assert.match(androidRecovery, /release\.draft !== true/);
const androidPublisher = readFileSync(".github/workflows/publish-android-release-assets.yml", "utf8");
assert.match(androidPublisher, /\.verification\.verified/);
assert.match(androidPublisher, /\$signature_reason" == "valid"/);


const relatedContent = readFileSync(".github/workflows/link-related-content.yml", "utf8");
assert.match(relatedContent, /default: "true"/);
assert.match(relatedContent, /WRITE_RELATED_CONTENT_LINKS/);
assert.match(relatedContent, /github\.event_name != ['"]workflow_dispatch['"] \|\| inputs\.dry_run == ['"]true['"] \|\| inputs\.confirmation == ['"]WRITE_RELATED_CONTENT_LINKS['"]/);

const relatedLinker = readFileSync(".github/workflows/link-related-content.yml", "utf8");
assert.match(relatedLinker, /default: "true"/);
assert.match(relatedLinker, /WRITE_RELATED_CONTENT_LINKS/);
assert.match(relatedLinker, /inputs\.dry_run == ['"]true['"] \|\| inputs\.confirmation == ['"]WRITE_RELATED_CONTENT_LINKS['"]/);

const slotScheduler = readFileSync(".github/workflows/video-publish-scheduler.yml", "utf8");
assert.match(slotScheduler, /default: true/);
assert.match(slotScheduler, /RUN_VIDEO_PUBLISH_SCHEDULER/);
assert.match(slotScheduler, /github\.event_name != ['"]workflow_dispatch['"] \|\| inputs\.dry_run == true \|\| inputs\.confirmation == ['"]RUN_VIDEO_PUBLISH_SCHEDULER['"]/);


const netlifyDeploy = readFileSync(".github/workflows/deploy-netlify.yml", "utf8");
assert.match(netlifyDeploy, /git fetch --no-tags origin refs\/heads\/main:refs\/remotes\/origin\/main/);
assert.match(netlifyDeploy, /current_main="\$\(git rev-parse refs\/remotes\/origin\/main\)"/);
assert.match(netlifyDeploy, /"\$current_main" != "\$GITHUB_SHA"/);
assert.match(netlifyDeploy, /Refusing the Netlify fallback deploy/);
assert.match(netlifyDeploy, /NETLIFY_AUTH_TOKEN and NETLIFY_SITE_ID are required/);
assert.doesNotMatch(netlifyDeploy, /Netlify secrets are not set; the build above is the only gate/);
const smokeProvision = readFileSync(".github/workflows/provision-smoke-account.yml", "utf8");
assert.match(smokeProvision, /already has profiles\.role=admin/);
assert.doesNotMatch(smokeProvision, /Make the smoke account exist, be confirmed, and be an admin/);


const purgeWorkflow = readFileSync(".github/workflows/ops-purge-paths.yml", "utf8");
assert.match(purgeWorkflow, /PATHS: \$\{\{ inputs\.paths \}\}/);
assert.match(purgeWorkflow, /PATHS: \$\{\{ steps\.paths\.outputs\.paths \}\}/);
assert.match(purgeWorkflow, /Validate bounded public paths before any purge/);
assert.match(purgeWorkflow, /purge the exact paths below/);
assert.match(purgeWorkflow, /Worker cache purge was partial/);
assert.match(purgeWorkflow, /\.result\.id/);
assert.match(purgeWorkflow, /Cloudflare accepted all/);
assert.doesNotMatch(purgeWorkflow, /\.result\.files/);
const purgeValidator = stripComments(readFileSync("scripts/validate-cache-purge-paths.mjs", "utf8"));
assert.match(purgeValidator, /MAX_PATHS = 20/);
assert.match(purgeValidator, /PUBLIC_SECTIONS/);
assert.match(purgeValidator, /origin !== base\.origin/);
assert.doesNotMatch(purgeWorkflow, /PATHS: \$\{\{ inputs\.paths \}\}[\s\S]{0,900}Purge the same paths at the edge/);


const videoProtectionCases = [
  [".github/workflows/enqueue-approved-video.yml", "enqueue"],
  [".github/workflows/hf-video-provider-smoke.yml", "provider-smoke"],
  [".github/workflows/quran-tafsir-en-sync.yml", "sync"],
  [".github/workflows/repair-recitation-declarations.yml", "repair"],
  [".github/workflows/youtube-readiness.yml", "readiness"],
  [".github/workflows/youtube-video-privacy.yml", "privacy"],
  [".github/workflows/youtube-video-privacy.yml", "readiness"],
];
for (const [workflow, job] of videoProtectionCases) {
  const source = readFileSync(workflow, "utf8");
  const lines = source.split("\n");
  const start = lines.findIndex((line) => line === "  " + job + ":");
  assert.notEqual(start, -1, workflow + ": expected integrated guarded job " + job);
  const end = lines.findIndex((line, index) => index > start && /^  [A-Za-z0-9_-]+:\s*$/.test(line));
  const block = lines.slice(start, end < 0 ? lines.length : end).join("\n");
  assert.match(block, /^    if: .*github\.ref == ['"]refs\/heads\/main['"]/m, workflow + "#" + job + ": production execution is main-only");
  assert.match(block, /^    environment: production$/m, workflow + "#" + job + ": production environment is protected");
}


const canonicalOrigin = "https://zikrmediaofficial.dpdns.org";
const supabaseConfig = readFileSync("supabase/config.toml", "utf8");
assert.match(supabaseConfig, /site_url = "https:\/\/zikrmediaofficial\.dpdns\.org"/);
assert.match(supabaseConfig, /"https:\/\/zikrmediaofficial\.dpdns\.org\/auth\/callback"/);
assert.doesNotMatch(supabaseConfig, /zikrmediaofficial\.vercel\.app/);
const exampleEnv = readFileSync(".env.example", "utf8");
assert.match(exampleEnv, /NEXT_PUBLIC_SITE_URL=https:\/\/zikrmediaofficial\.dpdns\.org/);
assert.match(exampleEnv, /AUTH_CALLBACK_URL=https:\/\/zikrmediaofficial\.dpdns\.org\/auth\/callback/);
const authVerifier = stripComments(readFileSync("scripts/verify-auth-config.mjs", "utf8"));
assert.match(authVerifier, /const production = "https:\/\/zikrmediaofficial\.dpdns\.org"/);
const canonicalVerifier = stripComments(readFileSync("scripts/verify-canonical-config.mjs", "utf8"));
assert.match(canonicalVerifier, /const production = "https:\/\/zikrmediaofficial\.dpdns\.org"/);
assert.ok(canonicalOrigin.includes("dpdns.org"));

console.log("manual production controls: " + cases.length + " production workflow gates; Android release paths gated; promo manifest changes use PRs; arbitrary SQL input removed; asset secret scan wired");
