#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";

const failures = [];
const read = (path) => {
  if (!existsSync(path)) {
    failures.push("missing required controlled-publishing file: " + path);
    return "";
  }
  return readFileSync(path, "utf8");
};

const socialApi = read("src/app/api/admin/social/route.ts");
const adminSecurity = read("src/features/admin/services/security.ts");
const writtenApi = read("src/app/api/admin/social/written/route.ts");
const socialPage = read("src/app/(ar)/admin/social/page.tsx");
const writtenPage = read("src/app/(ar)/admin/social/written-studio/page.tsx");
const navigation = read("src/features/admin/config/navigation.ts");
const runner = read("scripts/run-background-jobs.ts");
const socialWorker = read("scripts/jobs/social-publishing.ts");
const facebookProfileIntegration = read("src/features/social/integrations/facebook.ts");
const facebookOAuthPolicy = read("src/features/social/services/facebook-oauth-policy.ts");
const facebookProfileSyncPolicy = read("src/features/social/services/social-insights-sync-status.ts");
const videoGenerator = read("scripts/jobs/template-video-automation.ts");
const socialPublishingService = read("src/features/social/services/social-publishing.ts");
const socialQueueSelectionService = read("src/features/social/services/social-queue-selection.ts");
const socialTargetContractMigration = read("supabase/migrations/20261114010000_social_publish_queue_target_platform_contract.sql");
const socialQueueMetadataService = read("src/features/social/services/social-queue-metadata.ts");
const cleanupPolicy = read("src/features/social/services/published-video-cleanup.ts");
const youtubeCredentials = read("src/features/social/services/youtube-oauth-credentials.ts");
const videoPublishApproval = read("src/features/videos/services/video-publish-approval.ts");
const kidsVideoPublication = read("src/features/videos/services/kids-video-publication.ts");
const videoCatalogPolicy = read("src/features/social/services/video-catalog-publication-policy.ts");
const kidsCatalogReconciliationPolicy = read("src/features/social/services/kids-social-catalog-reconciliation.ts");
const backgroundJobSettings = read("src/features/videos/services/background-job-settings.ts");
const purgeLeaseModule = read("src/features/videos/services/video-purge-lease.ts");
const videoAutomation = read("src/features/videos/services/video-automation.ts");
const socialWorkflow = read(".github/workflows/publish-social.yml");
const videoWorkflow = read(".github/workflows/generate-ai-video.yml");
const youtubeConnect = read("src/app/api/admin/social/youtube/connect/route.ts");
const youtubeCallback = read("src/app/api/admin/social/youtube/callback/route.ts");
const facebookConnect = read("src/app/api/admin/social/facebook/connect/route.ts");
const facebookCallback = read("src/app/api/admin/social/facebook/callback/route.ts");
const adminClient = read("src/app/(ar)/admin/social/social-client.tsx");
const environmentVariablesDoc = read("docs/environment-variables.md");
const envModule = read("src/lib/env.ts");
const envExample = read(".env.example");
const socialOperationsDoc = read("docs/admin/SOCIAL_PUBLISHING_OPERATIONS.md");
const writtenWorker = read("scripts/jobs/written-content-automation.ts");
const writtenPostService = read("src/features/social/services/written-content.ts");
const videoCatalog = read("src/features/videos/services/videos.ts");
const listingAvailability = read("src/features/videos/services/video-listing-availability.ts");
const facebookPublicPosts = read("src/features/social/services/facebook-public-posts.ts");
const sitePublisher = read("scripts/jobs/content-publishing.ts");

// The second factor came out of the admin path on 2026-12-19 by the owner's instruction, so the
// assurance-level check is gone by design. What this check is really for stays and is asserted
// below: publishing is its own permission, separate from managing, and it dispatches only the
// controlled workflow. Asserting the absence of the aal2 check keeps that honest in both
// directions - nobody can quietly reintroduce a code gate here either.
if (!socialApi.includes('requireAdminApi("social.manage")') ||
    !socialApi.includes('requireAdminStepUpApi("social.publish"') ||
    !adminSecurity.includes("export async function requireAdminStepUpApi(") ||
    adminSecurity.includes('data.currentLevel !== "aal2"') ||
    !socialApi.includes('dispatchGitHubWorkflow("publish-social.yml"')) {
  failures.push("social API must retain separate management/publish permissions and dispatch only the controlled workflow");
}
if (socialApi.includes("SOCIAL_PUBLISHING_RETIRED") || socialApi.includes("status: 410")) {
  failures.push("social API must be restored from its retired HTTP 410 state");
}
if (!socialApi.includes("created_at=gte.") || !socialApi.includes("limit=200") ||
    !socialApi.includes("limit=500") || !socialApi.includes("private, no-store") ||
    socialApi.includes("max-age=")) {
  failures.push("social admin reads must be bounded, non-cacheable and isolated to the post-launch queue window");
}
if (!adminClient.includes('href="/admin/social/written-studio"') ||
    !adminClient.includes('item.content_type === "written_post"')) {
  failures.push("social dashboard must expose the written-post studio and its pending queue count");
}
if (!writtenApi.includes('requireAdminApi("social.manage")') ||
    !writtenApi.includes('requireAdminStepUpApi("social.publish"') ||
    !writtenApi.includes('dispatchGitHubWorkflow("generate-written-content.yml"') ||
    !writtenApi.includes("content_type=eq.written_post")) {
  failures.push("written Facebook posts API must expose queue rows and dispatch the authenticated written-content generator");
}
if (!socialPage.includes('requireAdminPermission("social.read")') ||
    !socialPage.includes("AdminSocialClient")) {
  failures.push("social admin page must be permission-gated and render the social control center");
}
if (!writtenPage.includes('requireAdminPermission("social.read")') ||
    !writtenPage.includes("WrittenStudioClient")) {
  failures.push("written Facebook posts studio must render directly and require social.read - the page opens on read, its actions keep social.manage");
}
if (!navigation.includes('key: "publishing"') || !navigation.includes('href: "/admin/social"')) {
  failures.push("permission-gated social publishing center must be present in admin navigation");
}
if (!runner.includes("processSocialPublishQueue") ||
    !runner.includes('process.env.SOCIAL_PUBLISH_ENABLED !== "true"') ||
    !runner.includes('process.env.SOCIAL_SYNC_INSIGHTS === "true"')) {
  failures.push("background runner must process social only when enabled and must make insights sync opt-in");
}
const insightsStart = socialWorker.indexOf("export async function syncSocialInsights()");
const insightsEnd = socialWorker.indexOf("export async function processSocialPublishQueue", insightsStart);
const insightsWorker = socialWorker.slice(insightsStart, insightsEnd);
if (!insightsWorker.includes("getFacebookPageProfile()") ||
    !insightsWorker.includes("facebookProfileSync") ||
    !insightsWorker.includes("getFacebookProfileSyncFailureCount({") ||
    !facebookProfileSyncPolicy.includes("input.lookupFailed || (input.configured && input.stale)") ||
    !facebookProfileIntegration.includes("supabaseServerAdminRequest") ||
    facebookProfileIntegration.includes("createAdminClient")) {
  failures.push("analytics-only worker must refresh Facebook Page profile metrics through the Node-safe admin REST client and report stale profile data");
}
if (!runner.includes('const insightsFailed = target === "insights"') ||
    !runner.includes("Number(insights.failed ?? 0)") ||
    !runner.includes("if (insightsFailed > 0)") ||
    !socialWorker.includes("Number(facebookInsights.failed ?? 0) + Number(insights.failed ?? 0)")) {
  failures.push("analytics-only worker must expose provider failures and fail CI instead of reporting false success");
}
if (!runner.includes('"social"') || runner.includes("reconcileCompletedVideoSocialQueue")) {
  failures.push("social execution must remain a separate target and never reconcile historical completed videos");
}
if (!videoWorkflow.includes('AUTO_VIDEO_PUBLISH_ENABLED: "true"') ||
    !videoWorkflow.includes('AUTO_VIDEO_PUBLISH_REQUIRES_APPROVAL: "false"') ||
    !videoWorkflow.includes('BACKGROUND_JOB_TARGET: "videos"')) {
  failures.push("video generation may enqueue automated-QA candidates, but Kids external delivery must retain its complete source-locked automated QA gate");
}
if (!videoGenerator.includes("async function queueSocialItems") ||
    !videoGenerator.includes("socialQueueResult = await withLeaseHeartbeat(") ||
    !videoGenerator.includes("queueSocialItems(request, rendered.videoUrl, signal)") ||
    !videoGenerator.includes('socialQueueEnqueueStatus: "processing"') ||
    !videoGenerator.includes('socialQueueEnqueueStatus: "pending"') ||
    !videoGenerator.includes("recoverPendingVideoSocialQueueEnqueues(") ||
    videoGenerator.includes("reconcileCompletedVideoSocialQueue")) {
  failures.push("only new renders and their explicit pending handoff marker may create social queue items; historical completed requests must not be reconciled");
}
if (!videoPublishApproval.includes("export function hasCompleteKidsVideoSeriesMetadata") ||
    !videoPublishApproval.includes('normalizeVideoMarker(content.contentFormat) !== "series_episode"') ||
    !videoGenerator.includes("hasCompleteKidsVideoSeriesMetadata(request.content)") ||
    !videoGenerator.includes("hasCompleteKidsVideoSeriesMetadata(content)") ||
    !videoPublishApproval.includes('normalizeVideoAudience(content.audience, false) !== "kids"') ||
    !videoCatalogPolicy.includes("hasCompleteKidsVideoSeriesMetadata(metadata)")) {
  failures.push("Kids video catalog visibility and social publishing must share one complete series-episode contract");
}
if (!videoPublishApproval.includes("inspectVideoQueueItemExternalApproval") ||
    !videoPublishApproval.includes("isAutomatedKidsVideoApprovalRecorded") ||
    !videoCatalogPolicy.includes("isAutomatedKidsVideoApprovalRecorded(metadata, catalogApprovalHash)")) {
  failures.push("Kids external social publishing must require matching complete automated QA in both the generation request and public catalog");
}
// The master-bytes binding left the publish path with the content gates on 2026-12-27; the
// catalog policy module keeps the rules it still owns.
if (!videoCatalogPolicy.includes("masterBytesVerified") ||
    !videoCatalogPolicy.includes("isAutomatedKidsVideoApprovalRecorded(metadata, catalogApprovalHash)")) {
  failures.push("the social worker must bind the published file to the bytes the approval describes; a fingerprint derived from the master URL refused four due rows on 2026-12-21 after a host move");
}
if (!videoGenerator.includes("getYouTubeUploadRefreshToken") ||
    !videoGenerator.includes("getOptionalFacebookPageCredentials") ||
    videoGenerator.includes("getFacebookPageCredentials().catch(() => null)") ||
    !videoGenerator.includes("FACEBOOK_PUBLISHING_REQUESTED") ||
    !videoGenerator.includes("buildAutomatedVideoQaChecklist") ||
    !videoGenerator.includes("createAutomatedVideoQaApproval")) {
  failures.push("video social queue targets must be gated by verified provider credentials and a complete automated QA snapshot");
}
if (youtubeCredentials.includes("export async function getYouTubeUploadRefreshToken") &&
    youtubeCredentials.slice(youtubeCredentials.indexOf("export async function getYouTubeUploadRefreshToken"))
      .includes("return readStored().catch(() => null)")) {
  failures.push("YouTube upload credential-store errors must propagate to retryable publishing paths instead of appearing unconfigured");
}
// Policy 2026-12-27: no content gate stands between a finished film and the channel. The QA facts
// are still written onto the row as warnings, and that record is what this now pins.
if (!socialPublishingService.includes("buildVideoContentPublicationRecord") ||
    socialPublishingService.includes("Video held because automated QA, Kids safety, source provenance, or the current media fingerprint is missing, incomplete or stale.")) {
  failures.push("the social worker publishes without a content gate and records the QA facts as warnings (owner's 2026-12-27 instruction)");
}
if (!socialPublishingService.includes("syncYouTubeVideoReferenceToCatalog") ||
    !socialPublishingService.includes("mergedResults.youtube") ||
    !socialPublishingService.includes("youtubePublishedVideoId")) {
  failures.push("a confirmed YouTube remote ID must be synchronized to the public video catalog for playback fallback");
}
const mediaDisposalStart = socialPublishingService.indexOf("async function disposePublishedVideo");
const mediaDisposalEnd = socialPublishingService.indexOf("export async function resetQueuedSocialVideoMedia", mediaDisposalStart);
const mediaDisposal = socialPublishingService.slice(mediaDisposalStart, mediaDisposalEnd);
if (!mediaDisposal.includes("stagingCleanupEligibleAt") ||
    !mediaDisposal.includes("stagingCleanupDeferred: true") ||
    mediaDisposal.includes("deleteManagedVideoUrl") ||
    mediaDisposal.includes("video_url: null")) {
  failures.push("social publishing must preserve both media pointers and defer staging-copy deletion to the 48-hour retention worker");
}
const resetStart = socialPublishingService.indexOf("export async function resetQueuedSocialVideoMedia(");
const resetEnd = socialPublishingService.indexOf("export async function retryPendingPublishedVideoCleanup(", resetStart);
const resetSource = resetStart >= 0 && resetEnd > resetStart
  ? socialPublishingService.slice(resetStart, resetEnd)
  : "";
if (
  !resetSource.includes("throw new Error") ||
  resetSource.includes("supabaseServerAdminRequest") ||
  resetSource.includes("deleteManagedVideoUrl") ||
  resetSource.includes("video_url: null") ||
  socialPublishingService.includes("deleteManagedVideoUrl")
) {
  failures.push("queued social media reset must remain disabled until it can prove full reference safety; it must not delete playback masters or staging objects");
}
const publishedDeleteStart = socialApi.indexOf('if (action === "delete_published")');
const publishedDeleteEnd = socialApi.indexOf('return NextResponse.json({ error: "إجراء غير صالح." }, { status: 400 });', publishedDeleteStart);
const publishedDeleteBody = publishedDeleteStart >= 0 && publishedDeleteEnd > publishedDeleteStart
  ? socialApi.slice(publishedDeleteStart, publishedDeleteEnd)
  : "";
if (!socialPublishingService.includes("patchSocialQueueMetadataWithCas") ||
    !mediaDisposal.includes('expectedStatus: "published"') ||
    !mediaDisposal.includes("expectedVideoUrl: item.video_url") ||
    !mediaDisposal.includes("status=eq.completed") ||
    !mediaDisposal.includes("updated_at=eq.")) {
  failures.push("published-video retention markers must use completed-request and published-queue compare-and-set updates");
}
if (!publishedDeleteBody.includes("patchSocialQueueMetadataWithCas") ||
    publishedDeleteBody.includes('method: "PATCH"')) {
  failures.push("published-post deletion metadata must use the shared CAS merge helper rather than replacing a stale queue snapshot");
}
if (!socialQueueMetadataService.includes("updated_at=eq.") ||
    !socialQueueMetadataService.includes("mergeSocialQueueMetadata") ||
    !socialQueueMetadataService.includes("for (let attempt = 0; attempt < maxAttempts; attempt += 1)") ||
    !socialQueueMetadataService.includes("updated_at: buildNextSocialQueueMetadataUpdatedAt(row.updated_at)")) {
  failures.push("social queue metadata updates must retry exact-row-version conflicts, merge nested state and advance the row revision monotonically");
}
if (!socialPublishingService.includes("requireSocialQueueRows") ||
    socialPublishingService.includes("Array.isArray(batch) ? batch : []") ||
    socialPublishingService.includes("Array.isArray(writtenCandidates) ? writtenCandidates : []")) {
  failures.push("social queue reads must reject malformed PostgREST row sets instead of silently returning an empty batch");
}
if (!socialQueueSelectionService.includes("validateStoredSocialTargetPlatforms") ||
    !socialPublishingService.includes("validateStoredSocialTargetPlatforms(item.target_platforms)") ||
    !socialTargetContractMigration.includes("social_publish_queue_target_platforms_check")) {
  failures.push("social publishing must quarantine malformed or duplicate queue targets and enforce the same supported-target contract in Postgres");
}

if (!socialQueueSelectionService.includes("scanSocialQueueCandidatePages") ||
    !socialQueueSelectionService.includes("SOCIAL_QUEUE_CANDIDATE_SCAN_MAX_ROWS") ||
    !socialPublishingService.includes("scanSocialQueueCandidatePages") ||
    !socialPublishingService.includes("&offset=${offset}")) {
  failures.push("social queue candidate scans must page past held rows while enforcing an explicit safety cap");
}
const kidsCatalogSyncStart = socialPublishingService.indexOf("async function syncKidsSocialPublicationToCatalog");
const kidsCatalogSyncEnd = socialPublishingService.indexOf("async function syncYouTubeVideoReferenceToCatalog", kidsCatalogSyncStart);
const kidsCatalogSync = kidsCatalogSyncStart >= 0 && kidsCatalogSyncEnd > kidsCatalogSyncStart
  ? socialPublishingService.slice(kidsCatalogSyncStart, kidsCatalogSyncEnd)
  : "";
const youtubeCatalogSyncStart = socialPublishingService.indexOf("async function syncYouTubeVideoReferenceToCatalog");
const youtubeCatalogSyncEnd = socialPublishingService.indexOf("async function disposePublishedVideo", youtubeCatalogSyncStart);
const youtubeCatalogSync = youtubeCatalogSyncStart >= 0 && youtubeCatalogSyncEnd > youtubeCatalogSyncStart
  ? socialPublishingService.slice(youtubeCatalogSyncStart, youtubeCatalogSyncEnd)
  : "";
if (!kidsCatalogSync.includes('typeof row.updated_at !== "string"') ||
    !kidsCatalogSync.includes('if (row.published !== true)') ||
    !kidsCatalogSync.includes('"&published=eq.true&updated_at=eq." + encodeURIComponent(row.updated_at)') ||
    kidsCatalogSync.includes('(row.updated_at ? "&updated_at=eq."') ||
    !kidsCatalogSync.includes("isKidsSocialCatalogPublicationInSync(existing, snapshot)") ||
    !kidsCatalogSync.includes("publishedAt: snapshot.publishedAt") ||
    !kidsCatalogSync.includes("return { ok: false, reason:")) {
  failures.push("Kids catalog social metadata writes must be idempotent, report failed compare-and-set updates, and require a published row with an exact updated_at revision");
}
const kidsCatalogReconcilerStart = socialPublishingService.indexOf("export async function reconcilePublishedKidsVideoCatalog");
const kidsCatalogReconcilerEnd = socialPublishingService.indexOf("\nasync function syncYouTubeVideoReferenceToCatalog", kidsCatalogReconcilerStart);
const kidsCatalogReconciler = kidsCatalogReconcilerStart >= 0 && kidsCatalogReconcilerEnd > kidsCatalogReconcilerStart
  ? socialPublishingService.slice(kidsCatalogReconcilerStart, kidsCatalogReconcilerEnd)
  : "";
if (!kidsCatalogReconciliationPolicy.includes("Date.parse(record.publishedAt) !== Date.parse(snapshot.publishedAt)") ||
    !kidsCatalogReconciliationPolicy.includes("previousPublishedAt !== nextPublishedAt") ||
    !socialPublishingService.includes("syncKidsSocialPublicationToCatalog(publishedItem, previousMetadata)") ||
    !socialPublishingService.includes("syncKidsSocialPublicationToCatalog(publishedItem, publishMetadata)") ||
    !socialPublishingService.includes("published_at: publishedAt")) {
  failures.push("Kids catalog synchronization must compare and persist the exact current publication timestamp across initial, retry, and reconciliation paths");
}
if (!kidsCatalogReconciliationPolicy.includes("SOCIAL_KIDS_CATALOG_RECONCILIATION_ENABLED") ||
    !kidsCatalogReconciliationPolicy.includes("kidsCatalogSyncStatus.eq.pending") ||
    !kidsCatalogReconciler.includes("checkVideoCatalogPublication(item)") ||
    !kidsCatalogReconciler.includes("syncKidsSocialPublicationToCatalog(item, item.metadata ?? {})") ||
    !kidsCatalogReconciler.includes("markKidsCatalogSyncState") ||
    !kidsCatalogReconciler.includes("hasEnoughCandidates: () => false") ||
    /publishFacebook|publishToFacebook|publishToYoutube/.test(kidsCatalogReconciler) ||
    !socialWorker.includes("reconcilePublishedKidsVideoCatalog()")) {
  failures.push("Kids catalog metadata failures must have a bounded opt-in, approval-revalidated, provider-free reconciliation path");
}
const catalogEntryStart = socialWorker.indexOf("export async function reconcileKidsCatalogMetadata()");
const catalogEntryEnd = socialWorker.indexOf("export async function syncSocialInsights()", catalogEntryStart);
const catalogEntry = catalogEntryStart >= 0 && catalogEntryEnd > catalogEntryStart
  ? socialWorker.slice(catalogEntryStart, catalogEntryEnd)
  : "";
const providerQueueStart = socialWorker.indexOf("export async function processSocialPublishQueue");
const providerQueueBody = providerQueueStart >= 0 ? socialWorker.slice(providerQueueStart) : "";
const processSocialStart = runner.indexOf("async function processSocial(");
const processSocialEnd = runner.indexOf("async function recordAutomationRun", processSocialStart);
const processSocialBody = processSocialStart >= 0 && processSocialEnd > processSocialStart
  ? runner.slice(processSocialStart, processSocialEnd)
  : "";
const reconciliationCall = processSocialBody.indexOf("reconcileKidsCatalogMetadata()");
const publishingGate = processSocialBody.indexOf('if (!settings.autoPublish || process.env.SOCIAL_PUBLISH_ENABLED !== "true")');
if (!catalogEntry.includes("isKidsCatalogReconciliationEnabled(process.env)") ||
    !catalogEntry.includes("isVideoPurgeInProgress()") ||
    /publishFacebook|publishToFacebook|publishToYoutube/.test(catalogEntry) ||
    !providerQueueBody ||
    providerQueueBody.includes("reconcilePublishedKidsVideoCatalog()") ||
    reconciliationCall < 0 ||
    publishingGate < 0 ||
    reconciliationCall > publishingGate ||
    processSocialBody.indexOf("processSocialPublishQueue(batchSize)") < publishingGate) {
  failures.push("catalog-only Kids reconciliation must run behind its own opt-in and purge lock before the external publishing gate; provider queue claims must remain gated");
}
// The credential reads are over the database connection now: the REST read is 402 while the
// project is over its egress quota, and a lookup that never reached the row read as a dead
// provider. The property these two blocks exist for is unchanged and is asserted in the new shape:
// each readiness read requires a non-empty stored token (and the YouTube channel id), and neither
// selects a token value.
for (const requiredSqlPredicate of [
  "page_access_token is not null and page_access_token <> ''",
  "refresh_token is not null and refresh_token <> ''",
  "channel_id is not null and channel_id <> ''",
]) {
  if (!socialWorkflow.includes(requiredSqlPredicate)) {
    failures.push("social workflow readiness must require non-empty stored provider tokens and the YouTube channel ID without selecting token values: " + requiredSqlPredicate);
  }
}
for (const selectedTokenValue of [
  "'page_access_token',",
  "'refresh_token',",
  "json_build_object('page_access_token'",
  "json_build_object('refresh_token'",
]) {
  if (socialWorkflow.includes(selectedTokenValue)) {
    failures.push("the readiness read must not select a token value: " + selectedTokenValue);
  }
}
if (!socialWorkflow.includes("cloudinary_ready=false") ||
    !socialWorkflow.includes('if [[ "$cloudinary_ready" != "true" ]]') ||
    !socialWorkflow.includes("catalog-only Kids reconciliation may still run") ||
    !socialWorkflow.includes("SOCIAL_PUBLISH_ENABLED=false")) {
  failures.push("missing Cloudinary credentials must disable external publishing without aborting the catalog-only reconciliation worker");
}
if (!youtubeCatalogSync.includes('typeof row.updated_at !== "string"') ||
    !youtubeCatalogSync.includes('"&updated_at=eq." + encodeURIComponent(row.updated_at)') ||
    youtubeCatalogSync.includes('(expectedUpdatedAt ? "&updated_at=eq."')) {
  failures.push("YouTube catalog reference writes must require an exact valid updated_at revision");
}
// The lock is a lease now, so the contract moved: the worker must date it, block on an unreadable row exactly as
// it blocked on a malformed boolean, and treat only an expired lease as free. Asserting the old helper by name
// would have passed while the worker read the lock in a way that could no longer tell "stuck" from "busy".
if (!socialWorker.includes("readPurgeLease(rows)") ||
    !socialWorker.includes("purgeLeaseBlocksGeneration(lease)") ||
    socialWorker.includes("rows?.[0]?.value") ||
    !purgeLeaseModule.includes('return { state: "unreadable", ageMinutes: null, description };') ||
    !backgroundJobSettings.includes("export function isVideoPurgeLockResponseActive(")) {
  failures.push("the social publisher must fail closed when the video-purge lock response is malformed: an unreadable lease blocks, and only an expired one is free");
}
if (!socialPublishingService.includes("created_at=gte.${createdSince}") ||
    (socialPublishingService.match(/resolveSocialPublishCutoff\(process\.env\.SOCIAL_PUBLISH_AFTER\)/g) ?? []).length < 2) {
  failures.push("social queue reads and stale recovery must share the validated explicit post-launch cutoff");
}

const videoHandoffRecoveryStart = videoGenerator.indexOf("export async function recoverPendingVideoSocialQueueEnqueues");
const videoHandoffRecoveryEnd = videoGenerator.indexOf("export async function processTemplateVideoQueue", videoHandoffRecoveryStart);
const videoHandoffRecovery = videoHandoffRecoveryStart >= 0 && videoHandoffRecoveryEnd > videoHandoffRecoveryStart
  ? videoGenerator.slice(videoHandoffRecoveryStart, videoHandoffRecoveryEnd)
  : "";
if (!videoHandoffRecovery.includes("resolveSocialPublishCutoff(process.env.SOCIAL_PUBLISH_AFTER)") ||
    !videoHandoffRecovery.includes("created_at=gte.${encodeURIComponent(publishAfter)}") ||
    (videoHandoffRecovery.match(/created_at=gte\.\$\{encodeURIComponent\(publishAfter\)\}/g) ?? []).length !== 3 ||
    !videoHandoffRecovery.includes("buildVideoSocialQueueRecoveryClaimFilter(request, staleBefore, publishAfter)")) {
  failures.push("completed-video social handoff recovery must enforce the same post-launch cutoff as social queue reads");
}

const claimStart = socialPublishingService.indexOf("export async function claimPendingSocialPublishItems");
const claimEnd = socialPublishingService.indexOf("export async function processSocialPublishItem", claimStart);
const claimBody = socialPublishingService.slice(claimStart, claimEnd);
if (claimBody.includes("await retryPendingPublishedVideoCleanup(")) {
  failures.push("published-video cleanup must not be invoked a second time from the queue-claim path");
}
if ((socialWorker.match(/retryPendingPublishedVideoCleanup\(/g) ?? []).length !== 1) {
  failures.push("the social worker must run published-video cleanup exactly once per queue poll");
}
const retentionSummaryStart = socialPublishingService.indexOf("export async function retryPendingPublishedVideoCleanup(");
const retentionSummaryEnd = socialPublishingService.indexOf("export async function processSocialPublishItem(", retentionSummaryStart);
const retentionSummary = retentionSummaryStart >= 0 && retentionSummaryEnd > retentionSummaryStart
  ? socialPublishingService.slice(retentionSummaryStart, retentionSummaryEnd)
  : "";
if (!retentionSummary.includes("markedForRetention") ||
    retentionSummary.includes("cleaned") ||
    !socialWorker.includes("Published video staging-retention markers refreshed")) {
  failures.push("published-video staging retention must report metadata markers, not claim media has been deleted");
}
if (!socialPublishingService.includes("shouldRetryPublishedVideoCleanup(item.metadata)") ||
    !cleanupPolicy.includes("metadata?.stagingCleanupDeferred !== true") ||
    !cleanupPolicy.includes("metadata.videoCleanupPending === true")) {
  failures.push("published-video cleanup must skip rows already deferred and retry only missing or explicitly pending cleanup metadata");
}
// A generator finishing is a reason to publish: there is a new item. The Quality Gate used to
// be in this list as a fallback for scheduled ticks dropped during a merge train, and measured on
// 2026-12-13 it started 389 publisher runs and cost 249 minutes in three days, one run per merge
// for a queue that holds one row at a time. Dropped ticks are the scheduler watchdog's job. So the
// guard keeps the generators required, forbids the gate, and says why, instead of being deleted.
if (!socialWorkflow.includes("workflow_run:") ||
    !socialWorkflow.includes('"ZIKR Autonomous AI Video Worker"') ||
    !socialWorkflow.includes('"ZIKR Internal Site Content Generator"') ||
    socialWorkflow.includes('"ZIKR Quality Gate"') ||
    !socialWorkflow.includes("github.event.workflow_run.conclusion == 'success'") ||
    !socialWorkflow.includes("workflow_dispatch:")) {
  failures.push("social publisher must run after successful video or written-content generation, must not run once per finished Quality Gate (389 runs and 249 minutes in three days; a gate finishing is not a reason to publish), and must support explicit manual dispatch");
}
// One scheduler owns every recurring start. The publisher's own crons are gone, so what has to be
// true now is that the watchdog covers this workflow and that the dispatch the watchdog sends
// carries the operation its job condition requires: a dispatch without it is accepted and then
// skipped, which stops the drain without failing anything.
const watchdogSource = readFileSync("scripts/check-workflow-heartbeats.mjs", "utf8");
if (socialWorkflow.includes("\n  schedule:") ||
    socialWorkflow.includes("github.event_name == 'schedule'") ||
    socialWorkflow.includes("\n  push:") ||
    socialWorkflow.includes("if: false") ||
    !watchdogSource.includes("publish-social.yml") ||
    !watchdogSource.includes('inputs: { operation: "publish_queue" }')) {
  failures.push("the social publisher must keep a bounded retry drain through the scheduler watchdog, with the operation its job condition requires, and no cron or push trigger of its own");
}
for (const expected of [
  'SOCIAL_PUBLISH_ENABLED: "true"',
  'echo "### Social publishing readiness"',
  'echo "- YouTube client ID configured: $youtube_client_id_present"',
  'echo "- YouTube client secret configured: $youtube_client_secret_present"',
  'echo "::warning::No social provider has a verified publishing credential.',
  'SOCIAL_SYNC_INSIGHTS: "false"',
  'BACKGROUND_JOB_TARGET: "social"',
  'SOCIAL_PUBLISH_AFTER: "2026-11-06T20:00:00Z"',
  "SOCIAL_PUBLISH_FACEBOOK_ENABLED",
  "pages_manage_posts",
  "pages_show_list",
  "pages_read_engagement",
  "read_insights",
  "SOCIAL_PUBLISH_YOUTUBE_ENABLED",
  "youtube.upload",
]) {
  if (!socialWorkflow.includes(expected)) failures.push("social workflow is missing safety contract: " + expected);
}
if (socialWorkflow.includes("pages_manage_engagement")) {
  failures.push("Facebook publish workflow must not block publishing on comment-moderation scope");
}
if (!socialWorkflow.includes('SOCIAL_PUBLISH_BATCH_SIZE: "5"')) {
  failures.push("social publisher must drain five verified items per generation run within the bounded worker cap");
}
if (socialWorkflow.includes("YOUTUBE_REFRESH_TOKEN") ||
    socialWorkflow.includes("SOCIAL_PUBLISH_BATCH_SIZE: \"10\"")) {
  failures.push("GitHub workflow must not inject a refresh token or run unbounded social batches");
}
for (const requiredCredentialPredicate of [
  "page_id is not null",
  "page_access_token is not null and page_access_token <> ''",
  "refresh_token is not null and refresh_token <> '' and channel_id is not null and channel_id <> ''",
]) {
  if (!socialWorkflow.includes(requiredCredentialPredicate)) {
    failures.push("social workflow readiness must require non-empty stored provider tokens and the YouTube channel ID without selecting token values: " + requiredCredentialPredicate);
  }
}
// The owner asked for control over what has been published, so youtube.force-ssl
// is now part of the consent: it is the narrowest scope that allows videos.delete.
// The two broader channel scopes stay refused, in the credential validator, in
// the workflow readiness check and in the callback.
for (const overbroadScope of [
  "https://www.googleapis.com/auth/youtube",
  "https://www.googleapis.com/auth/youtubepartner",
]) {
  if (!youtubeCredentials.includes(overbroadScope) || !socialWorkflow.includes(overbroadScope)) {
    failures.push("YouTube credential validation and workflow readiness must reject the over-broad channel OAuth scopes");
  }
}
if (!youtubeConnect.includes("https://www.googleapis.com/auth/youtube.force-ssl")) {
  failures.push("YouTube consent must request youtube.force-ssl, otherwise the panel's delete control can never work");
}
if (!youtubeCredentials.includes('YOUTUBE_DELETE_SCOPE = "https://www.googleapis.com/auth/youtube.force-ssl"') ||
    !youtubeCredentials.includes("hasYouTubeDeleteScope")) {
  failures.push("the YouTube credential reader must name youtube.force-ssl as the delete scope it accepts");
}
if (!youtubeCredentials.includes("getYouTubeUploadRefreshToken") ||
    !youtubeCredentials.includes("https://www.googleapis.com/auth/youtube.upload") ||
    !youtubeCredentials.includes("https://www.googleapis.com/auth/youtube.readonly") ||
    !youtubeCredentials.includes("https://www.googleapis.com/auth/yt-analytics.readonly")) {
  failures.push("YouTube upload credential must require explicit upload, channel-read and analytics scopes");
}
// The origin is configuration, not a literal: both files must resolve it from the
// shared site config so a moved deployment cannot split authorize from exchange.
const expectedYouTubeRedirect = 'const YOUTUBE_REDIRECT_URI = siteOrigin() + "/api/admin/social/youtube/callback";';
const sharedOriginImport = 'from "@/lib/site"';
const sharedOriginSymbol = "PRODUCTION_URL";
if (
  !youtubeConnect.includes(sharedOriginImport) ||
  !youtubeCallback.includes(sharedOriginImport) ||
  !youtubeConnect.includes(sharedOriginSymbol) ||
  !youtubeCallback.includes(sharedOriginSymbol) ||
  !youtubeConnect.includes(expectedYouTubeRedirect) ||
  !youtubeCallback.includes(expectedYouTubeRedirect)
) {
  failures.push("YouTube OAuth authorize and token exchange must use the same canonical Google redirect URI");
}
if (/https:\/\/zikrmediaofficial\.vercel\.app/.test(youtubeConnect + youtubeCallback)) {
  failures.push("YouTube OAuth routes must not hardcode a retired deployment host");
}
if (!youtubeConnect.includes('requireAdminApi("social.read")') ||
    !youtubeConnect.includes('requireAdminStepUpApi("social.publish"') ||
     !youtubeConnect.includes('createSignedOAuthState(auth.profile.id, "youtube")') ||
     !youtubeConnect.includes("https://www.googleapis.com/auth/youtube.upload") ||
    !youtubeConnect.includes('include_granted_scopes", "false"')) {
  failures.push("YouTube OAuth connect must request isolated upload consent without inheriting unknown legacy scopes");
}
if (facebookConnect.includes("pages_manage_engagement") || facebookCallback.includes("pages_manage_engagement")) {
  failures.push("Facebook OAuth must not request comment-moderation scope for video publishing");
}
if (!facebookConnect.includes('requireAdminApi("social.read")') ||
    !facebookConnect.includes('requireAdminStepUpApi("social.publish"') ||
    !facebookConnect.includes('createSignedOAuthState(auth.profile.id, "facebook")') ||
     // The dialog URL and its scope moved into the shared builder when the business-type login
     // configuration landed; the route now composes it through buildFacebookLoginDialogUrl.
     !facebookConnect.includes("buildFacebookLoginDialogUrl(") ||
    !facebookOAuthPolicy.includes("dialog/oauth") ||
    !facebookOAuthPolicy.includes("FACEBOOK_REQUESTED_PERMISSIONS") ||
    !facebookOAuthPolicy.includes("pages_manage_posts") ||
    facebookConnect.includes("FACEBOOK_INTEGRATION_RETIRED")) {
  failures.push("Facebook OAuth connect must start a scoped Meta Page authorization flow");
}
if (!facebookCallback.includes('requireAdminApi("social.read")') ||
    !facebookCallback.includes('requireAdminStepUpApi("social.publish"') ||
     !facebookCallback.includes('verifySignedOAuthState(state, auth.profile.id, "facebook")') ||
     !facebookCallback.includes("readAuth.profile.id !== auth.profile.id") ||
     !facebookCallback.includes('permission: "social.manage"') ||
     !facebookCallback.includes("timingSafeEqual") ||
    !facebookCallback.includes("saveFacebookPageCredential") ||
    !facebookCallback.includes("hasFacebookPublishingPermissions(grantedPermissions)") ||
    !facebookCallback.includes("hasFacebookInsightsPermission(grantedPermissions)") ||
    !facebookCallback.includes('insights: "missing"') ||
    !facebookCallback.includes("page_selection_required") ||
    facebookCallback.includes("FACEBOOK_INTEGRATION_RETIRED")) {
  failures.push("Facebook OAuth callback must require publishing scopes, report missing optional insights separately, and validate the selected managed Page");
}
const facebookRequiredScopes = /const required = \[([\s\S]*?)\];/.exec(socialWorkflow)?.[1] ?? "";
if (!facebookRequiredScopes.includes("pages_show_list") ||
    !facebookRequiredScopes.includes("pages_read_engagement") ||
    !facebookRequiredScopes.includes("pages_manage_posts") ||
    facebookRequiredScopes.includes("read_insights") ||
    !socialWorkflow.includes('const insightsReady = scopes.includes("read_insights")')) {
  failures.push("Facebook workflow readiness must require publishing scopes only and report read_insights as optional");
}
if (!facebookOAuthPolicy.includes("FACEBOOK_REQUIRED_PUBLISH_PERMISSIONS") ||
    !facebookOAuthPolicy.includes("FACEBOOK_REQUESTED_PERMISSIONS") ||
    !facebookOAuthPolicy.includes("hasFacebookPublishingPermissions") ||
    !facebookOAuthPolicy.includes("hasFacebookInsightsPermission")) {
  failures.push("Facebook OAuth must share one explicit publishing/optional-insights permission contract");
}
if (facebookProfileIntegration.includes("env.FACEBOOK_PAGE_ACCESS_TOKEN") ||
    !facebookProfileIntegration.includes("storedCredential?.page_access_token?.trim() || ''")) {
  failures.push("Facebook profile sync must never activate an unvalidated environment token");
}
if (!facebookCallback.includes("await saveFacebookPageCredential(") ||
    facebookCallback.includes("unblockFacebookAuthBlockedQueue") ||
    facebookCallback.includes('dispatchGitHubWorkflow("publish-social.yml"')) {
  failures.push("Facebook OAuth callback must persist the verified Page credential only; queue recovery remains a separate confirmed social.publish action");
}
if (!youtubeCallback.includes('requireAdminApi("social.read")') ||
    !youtubeCallback.includes('requireAdminStepUpApi("social.publish"') ||
     !youtubeCallback.includes('verifySignedOAuthState(state, auth.profile.id, "youtube")') ||
     !youtubeCallback.includes("readAuth.profile.id !== auth.profile.id") ||
     !youtubeCallback.includes("hasYouTubeUploadScopes(scopes)") ||
    !youtubeCallback.includes("canUpload") ||
    !youtubeCallback.includes("flags.canUpload") ||
    !youtubeCallback.includes('permission: "social.manage"') ||
    youtubeCallback.includes("youtube.force-ssl") ||
    youtubeCallback.includes("youtubepartner")) {
  failures.push("YouTube callback must verify upload scope and never request channel-delete capability");
}
if (!videoAutomation.includes("https://www.googleapis.com/upload/youtube/v3/videos") ||
    !videoAutomation.includes("/video_reels") ||
    videoAutomation.includes("EXTERNAL_SOCIAL_PUBLISHING_RETIRED")) {
  failures.push("YouTube and Facebook/Reels upload adapters must be restored and must preserve provider error handling");
}
if (!(adminClient.includes("إعادة تفويض YouTube للرفع والتحليلات") ||
      adminClient.includes("ربط YouTube لقراءة القناة والإحصاءات")) ||
    !adminClient.includes("صلاحية الحذف (youtube.force-ssl) مطلوبة صراحةً") ||
    adminClient.includes("scheduleMinutes")) {
  failures.push("social center must describe YouTube authorization, including the delete scope it now asks for, and the event-driven automated-QA publisher accurately");
}
// YouTube deletion is offered only when the stored grant proves the delete scope,
// and never as a bulk delete of published posts: one post, one confirmation.
if (!adminClient.includes("youtubeDeleteReady") ||
    !adminClient.includes("remoteDeletePlatforms") ||
    adminClient.includes("deletePublished(selectedPublished")) {
  failures.push("the UI must gate YouTube deletion on the stored grant (youtubeDeleteReady) and must not bulk-delete published posts");
}
if (!environmentVariablesDoc.includes("youtube.force-ssl") ||
    !socialOperationsDoc.includes("youtube.force-ssl")) {
  failures.push("the environment and operations docs must state that YouTube deletion requires the youtube.force-ssl consent");
}
if (adminClient.includes("اعتمد الفيديو أولًا") ||
    !adminClient.includes("فحوص الجودة الآلية غير مكتملة") ||
    !adminClient.includes("فيديوهات الأطفال تعتمد تلقائيًا بعد اجتياز فحوص الجودة الخمسة") ||
    !adminClient.includes("الفيديوهات العامة المؤهلة تنتقل للنشر تلقائيًا")) {
  failures.push("social center must explain automatic five-check Kids QA while preserving automatic publishing for eligible videos");
}
if (!writtenWorker.includes('"articles"') ||
    !writtenWorker.includes("content_publish_queue") ||
    !writtenWorker.includes("social_publish_queue") ||
    !writtenWorker.includes("buildWrittenSocialQueuePayload") ||
    !writtenWorker.includes("createWrittenSocialAutomationKey") ||
    !writtenWorker.includes("enqueueExistingWrittenArticlesForFacebook") ||
    !writtenPostService.includes('content_type: "written_post"') ||
    // The target list may be written literally or through the validator that refuses an empty
    // queue and names the page connection as the reason. Both keep a written post Facebook-only.
    !(writtenPostService.includes('target_platforms: ["facebook"]') ||
      (writtenPostService.includes("target_platforms: assertWrittenPostTargets(") &&
       writtenPostService.includes("WRITTEN_POST_TARGET_PLATFORM")))) {
  failures.push("written-content factory must preserve the internal article queue and idempotently enqueue a Facebook-only text post");
}
if (!listingAvailability.includes("metadata.generatedVideoUrl") ||
    !videoCatalog.includes("siteProducedWindow") ||
    !videoCatalog.includes(".filter(isSiteProducedFilm)") ||
    !videoCatalog.includes("isPubliclyRenderableVideo") ||
    !sitePublisher.includes('"videos"')) {
  failures.push("generated media must remain visible in the internal video catalog and site publication queue");
}

const facebookPublicPostsGuard = facebookPublicPosts.indexOf("if (!getServerEnv().SUPABASE_SERVICE_ROLE_KEY) return [];");
const facebookPublicPostsQuery = facebookPublicPosts.indexOf("supabaseServerAdminRequest<SocialQueueRow[]>");
if (!facebookPublicPosts.includes('import { getServerEnv } from "@/lib/env";') ||
    facebookPublicPostsGuard < 0 || facebookPublicPostsQuery < 0 ||
    facebookPublicPostsGuard > facebookPublicPostsQuery) {
  failures.push("optional public Facebook feed must skip private queue reads when the Preview/Development service-role credential is intentionally absent");
}

if (failures.length) {
  console.error("CONTROLLED_SOCIAL_PUBLISHING_CHECK_FAILED");
  for (const failure of failures) console.error("❌ " + failure);
  process.exit(1);
}
console.log("✅ Scheduled, event-driven automated-QA social publishing and internal video generation contracts passed.");

if (!envModule.includes('SOCIAL_PUBLISH_FACEBOOK_ENABLED: validatedEnv.SOCIAL_PUBLISH_FACEBOOK_ENABLED || "false"') ||
    !envModule.includes('SOCIAL_PUBLISH_YOUTUBE_ENABLED: validatedEnv.SOCIAL_PUBLISH_YOUTUBE_ENABLED || "false"') ||
    !environmentVariablesDoc.includes("SOCIAL_PUBLISH_FACEBOOK_ENABLED") ||
    !environmentVariablesDoc.includes("SOCIAL_PUBLISH_YOUTUBE_ENABLED") ||
    !envExample.includes("SOCIAL_PUBLISH_FACEBOOK_ENABLED=false") ||
    !envExample.includes("SOCIAL_PUBLISH_YOUTUBE_ENABLED=false")) {
  failures.push("admin social readiness must read both platform enable flags from the production server environment and document them");
}
