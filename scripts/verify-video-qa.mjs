#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";

const failures = [];
const read = (path) => {
  if (!existsSync(path)) {
    failures.push(`missing required Video QA file: ${path}`);
    return "";
  }
  return readFileSync(path, "utf8");
};

const service = read("src/features/videos/services/videos.ts");
const mediaContract = read("src/features/videos/services/video-media-contract.ts");
for (const token of [
  "function resolveVideoMediaUrl",
  "function resolveVideoThumbnail",
  "https://i.ytimg.com/vi/",
  "metadata.mediaFallbackAvailable !== true",
  'mediaState === "purged"',
]) {
  if (!mediaContract.includes(token)) failures.push(`video media contract missing QA contract: ${token}`);
}
for (const token of [
  'from "./video-media-contract"',
  'from "./video-audience-visibility"',
  'from "./video-public-visibility"',
  "isPubliclyServedVideo",
  "isPubliclyRenderableVideo(row)",
  "defaultOgImage",
  "metadata->>audience.eq.general",
  "const generalVideos: Video[] = renderableRows.map",
  "getKidsGeneratedVideos(safeLimit, options)",
  "const publicVideos = [...combined.values()]",
  ".slice(0, safeLimit)",
]) {
  if (!service.includes(token)) failures.push(`video service missing QA contract: ${token}`);
}
// The audience and media checks themselves live in the shared public-visibility
// predicate: isPubliclyServedVideo applies isGeneralAudienceVideoMetadata(row.metadata)
// and isPubliclyRenderableVideo resolves the media URL through the media contract.
// Pin that delegation here so the service cannot bypass the shared rule.
const publicVisibility = read("src/features/videos/services/video-public-visibility.ts");
for (const token of [
  "function isPubliclyRenderableVideo",
  "return Boolean(resolveVideoMediaUrl(row));",
  "isGeneralAudienceVideoMetadata(row.metadata)",
  "function isPubliclyServedVideo",
]) {
  if (!publicVisibility.includes(token)) failures.push(`shared public visibility missing QA contract: ${token}`);
}
for (const token of [
  "metadata->>audience=eq.kids",
  "metadata->>generator=eq.zikr_internal_video_factory",
  "metadata->>kidsVideoQaStatus=eq.passed",
  "metadata->automatedVideoQa->>status=eq.passed",
  "hasPassedKidsVideoQa(metadata)",
]) {
  if (!service.includes(token)) failures.push(`Kids video service missing QA visibility contract: ${token}`);
}
if (service.includes("metadata.content_ref")) failures.push("generic content_ref must not be treated as a playable video URL");
if (!service.includes("Math.min(100, safeLimit * 2)")) failures.push("video query must over-fetch enough rows to fill the public renderable limit");
// The listing no longer ends with a hand-written fallback, so the property is asserted in the shape
// that now carries it: the general and Kids-suitable feeds are merged into one map, and the merged
// result is capped at the caller's limit. Asserting the old expression would fail on a change that
// keeps the property and pass on one that keeps the text.
if (!service.includes("for (const video of [...generalVideos, ...kidsVideos])") || !service.includes(".slice(0, safeLimit)")) {
  failures.push("general video listing must merge validated Kids-suitable stories into the public feed and cap the merged result");
}
if (!service.includes("getKidsGeneratedVideoBySlug(slug)")) {
  failures.push("Kids-suitable videos must also resolve through the public /videos detail route");
}
const youtubeDisclosure = read("src/features/social/services/youtube-video-disclosure.ts");
for (const token of ["const generalDistribution =", "content.publicDistributionAudience", "selfDeclaredMadeForKids: audience === \"kids\" && !generalDistribution"]) {
  if (!youtubeDisclosure.includes(token)) failures.push("YouTube audience disclosure must separate general distribution from Kids-suitability: " + token);
}

const detail = read("src/app/(ar)/videos/[slug]/page.tsx");
if (!detail.includes("images: video.thumbnailUrl")) failures.push("video detail metadata must expose the resolved thumbnail");
if (!detail.includes("poster={video.thumbnailUrl || undefined}")) failures.push("direct video player must consume the resolved poster");
if (!detail.includes("video.youtubeId")) failures.push("video detail must retain YouTube playback path");

const site = read("src/lib/site.ts");
if (!site.includes('defaultOgImage = "/branding/og-image.jpg"')) failures.push("QA placeholder must use the canonical optimized local OG image");

const backfill = read("scripts/jobs/backfill-legacy-video-qa.ts");
for (const token of [
  "updated_at=eq.",
  'Prefer: "return=representation"',
  "classifyBackfillPatchResult",
  'status: "stale"',
]) {
  if (!backfill.includes(token)) failures.push(`legacy Video QA backfill missing concurrency guard: ${token}`);
}
const backfillPolicy = read("src/features/videos/services/video-qa-backfill-policy.ts");
if (!backfillPolicy.includes("rows.length === 1") || !backfillPolicy.includes('return "stale"')) {
  failures.push("legacy Video QA backfill must distinguish one-row success from a stale compare-and-set");
}
const backfillTest = read("scripts/tests/video-qa-backfill-policy.test.ts");
if (!backfillTest.includes("zero returned rows is a stale compare-and-set")) {
  failures.push("legacy Video QA backfill stale-write regression test is missing");
}

const worker = read("scripts/jobs/template-video-automation.ts");
for (const token of [
  "assertNarrationQuality",
  "evaluateArabicNarrationText",
  "CURRENT_VIDEO_RENDERER_VERSION",
  "VIDEO_TEMPLATE_VERSION = CURRENT_VIDEO_RENDERER_VERSION",
  "تابع ذِكر للمزيد",
  "resolveDeterministicVideoHook",
  "function audienceCta",
  "اكتشفوا الحلقة القادمة معًا",
  "تدبّر الآية واحفظها وشاركها",
  "category === \"quran\" && !audioUrl",
  "bundledQuranAudioUrl",
  "resolveVideoComposition",
  "paginateCaptionText(normalizeArabicText(value), lineChars, linesPerPage)",
  "buildVerifiedVideoCaptionTrack({",
  "captionPolicyVersion: VIDEO_AUDIO_POLICY_VERSION",
  "captionTiming: \"approved-text-audio-duration-verified\"",
  "audioPolicy.sourceMode",
  "audioDuration - 0.55",
  "buildAutomatedVideoQaChecklist",
  "SupabaseClipLibraryStore",
  "isClipLibraryRightsSnapshotValid",
  "clipLibraryRightsReviewed",
  "assertCloudinaryVideoUrl",
  'preferredProvider: clipLibraryEnabled ? "clip_library" : preferredProvider',
  "clipLibraryRights: aiResult.ok ? aiResult.clipLibraryRights ?? null : null",
  "createAutomatedVideoQaApproval",
  "request.content.kidsVideoQaStatus === \"passed\"",
  "content.kidsVideoQaStatus === \"passed\"",
  "automatedQa.status !== \"passed\"",
  "rightsReviewed",
  "automatedVideoQa: request.content.automatedVideoQa ?? null",
]) {
  if (!worker.includes(token)) failures.push(`worker missing narration/video QA contract: ${token}`);
}
// Sixth contract tonight to assert an implementation this branch removes. Narration QA
// no longer asks a paid model for a verdict: the checklist is built from the rendered
// artifacts, so naming the model here would require putting it back.
if (worker.includes("gemini-3.8-flash")) {
  failures.push("narration QA must not name a paid model: the checklist is built from the rendered artifacts");
}
for (const token of [
  "force_original_aspect_ratio=increase",
  "crop=${width}:${height}",
  "acompressor=threshold=-18dB",
  "loudnorm=I=-16:TP=-1.5:LRA=11",
  "VIDEO_OUTPUT_CRF",
]) {
  if (!worker.includes(token)) failures.push(`worker missing quality enhancement: ${token}`);
}
const rendererVersion = read("src/features/videos/services/video-template-version.ts");
if (!rendererVersion.includes('CURRENT_VIDEO_RENDERER_VERSION = "2026-11-21-visual-catalog-v12"')) {
  failures.push("central video renderer version must match the validated template worker version");
}

const audioCaptionPolicy = read("src/features/videos/services/video-audio-policy.ts");
for (const token of [
  "approved-request-source-text",
  "sourceTokens.some((token, index) => token !== reconstructedTokens[index])",
  "planCaptionTimings(pages, input.audioDurationSeconds)",
  "cue.end > input.audioDurationSeconds + 0.001",
  "quranTtsAllowed: false",
]) {
  if (!audioCaptionPolicy.includes(token)) failures.push(`verified audio/caption policy missing contract: ${token}`);
}
if (!worker.includes("buildVerifiedVideoCaptionTrack({") ||
    !worker.includes("captionPolicyVersion: VIDEO_AUDIO_POLICY_VERSION") ||
    !worker.includes('captionTiming: "approved-text-audio-duration-verified"')) {
  failures.push("production worker must persist the source-locked audio-duration caption policy");
}

const composition = read("src/features/videos/services/video-composition.ts");
for (const token of ["resolveVideoComposition", "paginateCaptionText", "planCaptionTimings", "cameraPath", "panelPixelWidth", "minimumPageSeconds"]) {
  if (!composition.includes(token)) failures.push(`category composition/caption pacing helper missing: ${token}`);
}
const compositionTest = read("scripts/tests/video-composition.test.ts");
if (!compositionTest.includes("Video composition and audio-aware caption timing tests passed")) failures.push("composition/caption pacing regression tests are not registered in source");
const voiceProfiles = read("src/features/videos/services/voice-profiles.ts");
if (!voiceProfiles.includes("hadith_male_msa")) failures.push("hadith voice profile missing from canonical voice service");
const socialPublisher = read("src/features/social/services/social-publishing.ts");
for (const token of [
  "recoverStaleSocialPublishItems",
  "hasTransientFailure",
  "updated_at=lt.",
  "Video held because automated QA, Kids safety, source provenance, or the current media fingerprint is missing, incomplete or stale.",
  "getYouTubeVideoDisclosure",
  "Video approval lookup failed; holding video item",
]) {
  if (!socialPublisher.includes(token)) failures.push(`social publisher missing automated delivery contract: ${token}`);
}
// The weekly promo calendar checked here was removed on 19 Dec 2026. What a promo has to keep is the
// end-card rule, and that is now a property of the renderer's output rather than of a concept list:
// the library manifest says what the card carries and what may not appear on it, and the renderer's
// own end() card is what draws it. The rule itself is docs/promos/PROMO_RECITATION_CREDIT_RULE_2026-12-15.md
// and scripts/tests/promo-end-card-rule.test.ts is the assertion.
const promoLibrary = JSON.parse(read("src/features/promos/data/promo-library.json"));
const promoEndCard = promoLibrary.spec?.end_card ?? [];
for (const field of ["brand", "section_line", "domain", "recitation_credit"]) {
  if (!promoEndCard.includes(field)) failures.push("promo end card missing field: " + field);
}
const promoEndCardForbidden = promoLibrary.spec?.end_card_forbidden ?? [];
for (const banned of ["cta", "download_link", "badges", "store_link"]) {
  if (!promoEndCardForbidden.includes(banned)) failures.push("promo end card must forbid: " + banned);
}
const promoScenes = read("tools/promo-renderer/scenes.py");
for (const token of ["def end(", "text_layer(domain", "text_layer(credit", "CC0 1.0"]) {
  if (!promoScenes.includes(token)) failures.push("promo renderer end card missing: " + token);
}
const hadyShow = read("src/features/videos/shows/hady-show.ts");
const hadyContract = read("src/features/videos/shows/episode-contract.ts");
for (const token of ["egyptian_male_story", "targetSeconds: 120", "maxSeconds: 135", "host-hady-open.svg", "host-hady-closed.svg"]) {
  if (!hadyShow.includes(token)) failures.push("Hady show assets/voice/duration contract missing: " + token);
}
for (const token of ["validateHadyEpisodeForProduction", "FREE_TEXT_ATTRIBUTION", "RULING_TERMS", "human reviewer"]) {
  if (!hadyContract.includes(token)) failures.push("Hady source/editorial safety contract missing: " + token);
}
const prophetSeries = read("src/features/videos/data/prophet-story-series.ts");
for (const token of ["research_candidate_not_approved", "autoPublishEligible: false", "validateProphetEpisodeForQueue", "clayVisualGuidance"]) {
  if (!prophetSeries.includes(token)) failures.push("Prophet story source-lock contract missing: " + token);
}
const advancedStudio = read("src/features/admin/video-studio/components/advanced-video-generators.tsx");
for (const token of ["workflow: \"kids-series\"", "workflow: \"prophet-story\"", "workflow: \"hady-program\"", "RenderPromoButton", "promo-library.json"]) {
  if (!advancedStudio.includes(token)) failures.push("specialized video generator UI contract missing: " + token);
}
// A promo is not built here any more (19 Dec 2026): the panel presses the renderer's own control by
// slug. A second request shape coming back is the thing this check exists to catch.
if (advancedStudio.includes('workflow: "promo-campaign"')) failures.push("the studio must not build a promo request from a concept set");
// The generators are peers of the studio's other panels now, so they are mounted by
// the studio page's tab row rather than by the create form. The contract follows the
// mount: every family must be a tab that renders its own generator, and none of them
// may go back to being a collapsed section inside the create panel.
const studioPage = read("src/app/(ar)/admin/video/studio/page.tsx");
const studioGroupsSource = read("src/features/admin/video-studio/config/studio-groups.ts");
for (const [label, component] of [
  ["ليل", "<LaylProgramPanel />"],
  ["هادي", "<HadyGenerator />"],
  ["قصص الأنبياء", "<ProphetsPanel />"],
  ["قصص الأنبياء بالصلصال", "<ProphetGenerator />"],
  ["قصص الأطفال", "<KidsGenerator />"],
  ["الحملات", "<PromoGenerator />"],
]) {
  // The studio's tab row is declared in studio-groups.ts since the studio was grouped into
  // three groups; a generator is a tab when the single config declares its label. The labels
  // are unchanged (ليل، هادي، قصص الأنبياء، قصص الأنبياء بالصلصال، قصص الأطفال، الحملات) -
  // only the file that declares them moved, so this check follows the declaration.
  if (!studioGroupsSource.includes(`label: "${label}"`)) failures.push(`specialized video generator missing a studio tab: ${label}`);
  if (!studioPage.includes(component)) failures.push(`specialized video generator tab renders nothing: ${label}`);
}
const createPanel = read("src/features/admin/video-studio/components/admin-video-studio-client.tsx");
if (createPanel.includes("<AdvancedVideoGenerators />")) failures.push("specialized video generators must not be folded into the create panel");
const approvalService = read("src/features/videos/services/video-publish-approval.ts");
const kidsVideoPublication = read("src/features/videos/services/kids-video-publication.ts");
const adminVideoRequestsClient = read("src/features/admin/video-requests/components/admin-video-requests-client.tsx");
for (const token of [
  "AUTOMATED_VIDEO_QA_ENGINE",
  "AUTOMATED_VIDEO_QA_VERSION",
  "AUTOMATED_VIDEO_QA_REVIEWER_ID",
  "createAutomatedVideoQaApproval",
  "isAutomatedKidsVideoApprovalRecorded",
  "inspectVideoQueueItemExternalApproval",
  "buildVideoApprovalSnapshotHash",
  "normalizeVideoAudience(snapshot.audience)",
  'normalizeVideoMarker(snapshot.kidsVideoQaStatus) !== "passed"',
  'normalizeVideoMarker(content.kidsVideoQaStatus) !== "passed"',
]) {
  if (!approvalService.includes(token)) failures.push(`automated QA approval service missing integrity contract: ${token}`);
}
const kidsVideoPublicReadMigration = read(
  "supabase/migrations/20261124190000_allow_automated_kids_video_publication.sql",
);
for (const token of [
  "DROP POLICY IF EXISTS videos_public_read ON public.videos;",
  "CREATE POLICY videos_public_read",
  "ON public.videos",
  "FOR SELECT",
  "TO anon, authenticated",
  "published IS TRUE",
  "metadata IS NULL",
  "jsonb_typeof(metadata) = 'object'",
  "metadata->>'audience' IS NULL",
  "metadata->>'audience' = 'general'",
  "metadata->>'audience' = 'kids'",
  "metadata->>'generator' = 'zikr_internal_video_factory'",
  "metadata->>'kidsVideoQaStatus' = 'passed'",
  "metadata->'automatedVideoQa'->>'status' = 'passed'",
  "private.video_catalog_has_current_automated_kids_qa(metadata)",
  "metadata->'qualityReview'->>'mode' = 'automated'",
  "metadata->>'approvalReviewerId' = 'system:zikr-video-factory'",
  "BEGIN;",
  "COMMIT;",
]) {
  if (!kidsVideoPublicReadMigration.includes(token)) {
    failures.push("Kids video public-read migration missing fail-closed QA-gated RLS contract: " + token);
  }
}
if (/metadata->>'audience'\s*(?:<>|!=)\s*'kids'/i.test(kidsVideoPublicReadMigration)) {
  failures.push("Kids video public-read migration must not treat every non-Kids audience value as general");
}
if (!approvalService.includes("export function isAutomatedKidsVideoApprovalRecorded") ||
    !approvalService.includes('review?.mode === "automated"') ||
    !approvalService.includes("hasCompleteVideoApprovalChecklist(automated.checks)")) {
  failures.push("Kids external publishing must use a matching, complete five-part automated QA record");
}
if (!adminVideoRequestsClient.includes("system:zikr-video-factory") ||
    !adminVideoRequestsClient.includes("اجتاز فيديو الأطفال فحوص الجودة الآلية الخمسة وفحص أمان الأطفال") ||
    !adminVideoRequestsClient.includes("لن يظهر زر اعتماد يدوي؛ سيُنشر فقط بعد نجاح الفحوص تلقائيًا.") ||
    adminVideoRequestsClient.includes("مراجعة بشرية إلزامية لفيديو الأطفال") ||
    !adminVideoRequestsClient.includes("مراجعة واعتماد الفيديو العام")) {
  failures.push("the admin video request screen must show automated Kids QA, exclude Kids from manual review, and retain general-video review");
}
if (/DELETE FROM|TRUNCATE TABLE|DROP TABLE|DISABLE ROW LEVEL SECURITY/i.test(kidsVideoPublicReadMigration)) {
  failures.push("Kids video public-read migration must not mutate video data or disable RLS");
}

const youtubePublisher = read("src/features/videos/services/video-automation.ts");
if (!youtubePublisher.includes("containsSyntheticMedia: options.containsSyntheticMedia === true")) {
  failures.push("YouTube upload must carry the synthetic-media disclosure flag when realistic AI video is used");
}
if (worker.toLowerCase().includes("human qa approval")) {
  failures.push("video generation must not retain a manual human QA gate");
}

const pkg = JSON.parse(read("package.json"));
if (!pkg.scripts["video:qa:check"]) failures.push("video:qa:check must be registered");
if (!pkg.scripts["verify:pr"]?.includes("pnpm video:qa:check")) failures.push("verify:pr must include Video QA verification");
if (!pkg.scripts["verify"]?.includes("pnpm video:qa:check")) failures.push("verify must include Video QA verification");

if (failures.length) {
  console.error("VIDEO_QA_CHECK_FAILED");
  for (const failure of failures) console.error(`❌ ${failure}`);
  process.exit(1);
}
console.log("✅ Phase 12 Video QA checks passed");
