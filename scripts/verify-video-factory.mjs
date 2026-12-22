#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";

import { stripComments } from "./lib/source-code.mjs";

const failures = [];
const read = (path) => {
  if (!existsSync(path)) {
    failures.push(`missing required Video Factory file: ${path}`);
    return "";
  }
  const source = readFileSync(path, "utf8");
  // Every check below asks whether the code says something, so the code is read without its
  // comments: a file that only writes about `availability check threw` in a comment must not pass a
  // check that is about handling the throw. Assets are not code and are read as they are.
  return /\.(ts|tsx|mjs|cjs|js|jsx)$/.test(path) ? stripComments(source) : source;
};

const router = read("src/features/videos/providers/provider-router.ts");
if (!router.includes("availability check threw")) failures.push("provider availability exceptions must not abort fallback routing");
if (!router.includes('Provider " + name + " threw for')) failures.push("provider generation exceptions must not abort fallback routing");
if (!router.includes("!templateAttempted")) failures.push("template provider must not be executed twice in one router pass");

const template = read("scripts/jobs/template-video-automation.ts");
const templateConfig = read("src/features/videos/services/template-config.ts");
const durationService = read("src/features/videos/services/render-duration.ts");
const durationCeilings = read("src/features/videos/services/duration-ceilings.ts");
for (const scene of ["emerald", "paper", "rose"]) {
  read(`public/video/templates/${scene}.svg`);
  if (!templateConfig.includes('"'+scene+'"')) failures.push(`legacy visual template is not registered: ${scene}`);
}
if (!template.includes("legacySceneAssets") || !template.includes("videoTemplateAssetPath")) {
  failures.push("renderer must resolve legacy scene classes through the shared audience-safe visual asset registry");
}
// The ceilings moved into the one table on 2026-12-22, so the policy is read there. This check is
// about the number, not about which file holds it: 60 is the standard ceiling and every class
// derives from the table.
if (!durationCeilings.includes("MAX_AUTO_VIDEO_SECONDS = 60")) failures.push("automated video duration policy must support narrated shorts up to 60 seconds");
if (!durationService.includes("allowedRenderEnvelopeSeconds")) failures.push("the render must take its allowed ceilings from the duration table rather than a list of its own");
// The call grew a fourth argument - the floor the FILM must reach, which is the quran recitation floor for a
// quran film and zero everywhere else. The policy is unchanged: the request's own ceiling in the third position.
const durationCall = stripComments(template).slice(template.indexOf("resolveRenderDuration("), template.indexOf("resolveRenderDuration(") + 400);
if (!/resolveRenderDuration\(\s*audioDuration,\s*TARGET_VIDEO_SECONDS,\s*maxDurationSeconds,/.test(durationCall)) {
  failures.push("video renderer must use the shared tested render-duration policy and scoped Layl duration ceiling");
}
const renderContract = read("src/features/videos/services/video-render-contract.ts");
if (!renderContract.includes("1080x1920") || !renderContract.includes("1920x1080")) failures.push("automated renders must be restricted to the two QA-approved resolutions");
if (!template.includes("resolveVideoResolution(request.content?.resolution, request.content?.videoFormat)")) failures.push("video worker must reject arbitrary render dimensions before invoking FFmpeg");
// The catalog write must use the same ceiling the render did, or a film the renderer accepted is
// rejected when its duration is recorded - which is how a 90-second quran chapter would fail after
// it had already been made.
// The behaviour, not the expression: the catalog duration must be computed from the duration the media
// actually rendered. The ceiling list after it changes whenever a programme gets its own limit - the branch
// added the quran ceiling and the auto cap - and asserting that literal made a correct change look like a
// regression.
const catalogDurationUsesRenderedMedia =
  /duration: resolveVideoCatalogDuration\(\s*rendered\.durationSeconds/.test(template);
if (!template.includes("durationSeconds: renderedDurationSeconds") || !template.includes("renderDurationSeconds: rendered.durationSeconds") || !catalogDurationUsesRenderedMedia) failures.push("catalog duration must reflect the actual rendered media duration");
const videoCreateRoute = read("src/app/api/admin/videos/create/route.ts");
if (!videoCreateRoute.includes("resolveVideoResolution(content.resolution, content.videoFormat)")) failures.push("admin video creation must normalize and validate render dimensions");
if (template.includes("https://zikrmediaofficial.vercel.app")) failures.push("video worker must not hardcode the production origin");
if (!template.includes("getServerEnv().NEXT_PUBLIC_SITE_URL")) failures.push("video worker must use the canonical site environment");
if (!template.includes("sourceId") || !template.includes("published source is required")) failures.push("source-locked content gate is missing");
if (!template.includes("narration does not exactly match the current published source text")) failures.push("source text must be exact before rendering");
if (!template.includes("buildAutomatedVideoQaChecklist") ||
    !template.includes("createAutomatedVideoQaApproval") ||
    !template.includes("automatedQa.status !== \"passed\"")) {
  failures.push("external publishing must require a complete source-locked automated QA approval");
}
if (!template.includes("if (qaApproval)") ||
    !template.includes("Render retained in the generation audit only") ||
    !template.includes("automatedVideoQa: request.content.automatedVideoQa ?? null")) {
  failures.push("failed automated QA renders must remain in the generation audit and must not be published to site or social queues");
}
// The poster is still persisted for every film. Since 2026-12-20 the master may be born on our own
// media release, and then the poster is the frame the factory renders itself and uploads beside it;
// a film whose master stayed on Cloudinary keeps the Cloudinary frame. What this check protects is
// that a poster is always written, not which host it came from.
if (!template.includes("resolveCloudinaryVideoPoster") ||
    !template.includes('"/video/upload/so_0/"') ||
    !template.includes("thumbnail_url: (rendered.posterUrl ?? resolveCloudinaryVideoPoster(rendered.videoUrl))")) {
  failures.push("newly generated videos must persist a poster frame: the release poster when the master moved to the release, the Cloudinary frame otherwise");
}
if (!template.includes("assertPlayableOutput")) failures.push("rendered videos must pass media integrity QA");
if (!template.includes("assertAudibleAudio")) failures.push("rendered videos must pass audible-audio QA");
if (!template.includes("Rendered output resolution mismatch")) failures.push("rendered video resolution must be validated");
if (!template.includes("Rendered output video bitrate is too low")) failures.push("rendered video bitrate must be validated");
if (!template.includes("deterministicScene(request)")) failures.push("template selection must provide deterministic visual variety");
if (!template.includes("resolveDeterministicVideoHook") || !template.includes("resolveDeterministicVideoScene") || !template.includes("resolveDeterministicVideoVisualTheme")) failures.push("template fallback must vary renderer scene, local visual theme and opening hook deterministically by content ID");
for (const asset of ["calm","dawn","emerald","gold","night","paper","rose","andalusian-arch","midnight-skyline","oasis-dawn","desert-caravan","geometric-mosaic","lantern-glow","layl","manuscript-library","moonlit-sea","olive-grove","desert-dusk","coastal-blue","botanical","library","geometric","marble","cinematic","starfield","mountain-dawn","heritage","minimal-studio","rainy-window","watercolor-sky","old-city","desert-rose","mosaic-blue","satin-night","sunlit-arch","olive-branch","minimal-cream","kids-garden","kids-nature","kids-neighborhood","kids-workshop","kids-space","kids-ocean","kids-forest","kids-playground","kids-classroom","kids-adventure","kids-jungle","kids-robotics","kids-animals","kids-weather"]) {
  if (!templateConfig.includes('"'+asset+'"')) failures.push("template registry is missing asset: " + asset);
  if (!read(`public/video/templates/${asset}.svg`).includes("<svg")) failures.push("missing/invalid local SVG scene: " + asset);
}
if (!template.includes("visualThemeReviewed")) failures.push("automated QA must validate audience-specific visual theme approval");
if (!template.includes("const visualTheme = boundTemplate?.config.assetKey")) failures.push("renderer must persist the exact immutable or deterministic theme");

if (!template.includes("resolveDeterministicVideoScene({ id: request.id, category: request.category, audience })")) failures.push("the deterministic plan must vary the scene per content id, not fall back to one calm placeholder");
const composition = read("src/features/videos/services/video-composition.ts");
for (const token of ["resolveVideoComposition", "paginateCaptionText", "quran:", "hadith:", "dua:", "adhkar:", "story:", "kids:", "cameraPath"]) {
  if (!composition.includes(token)) failures.push(`category-led video composition preset missing: ${token}`);
}
for (const token of ["resolveVideoComposition({", "composition.panelLeft", "composition.cameraPath", "composition.bodyAnchorY", "paginateCaptionText(normalizeArabicText(value), lineChars, linesPerPage)"]) {
  if (!template.includes(token)) failures.push(`video renderer does not apply composition setting: ${token}`);
}
const creativeVariation = read("src/features/videos/services/video-creative-variation.ts");
for (const token of ["resolveDeterministicVideoScene", "resolveDeterministicVideoHook", "resolveDeterministicVideoMotion"]) {
  if (!creativeVariation.includes("export function " + token)) failures.push("deterministic video creative variation helper missing: " + token);
}

if (!template.includes("render_duration_ms: rendered.renderDurationMs") || !template.includes("scene: rendered.scene")) failures.push("completed renders must persist scene and render duration metrics");
if (!template.includes("render_duration_ms: Date.now() - attemptStartedAt")) failures.push("failed attempts must persist render duration metrics");
const metricsMigration = read("supabase/migrations/20261027200748_video_render_metrics.sql");
for (const token of ["scene text", "render_duration_ms integer", "video_generation_requests_template_scene"]) {
  if (!metricsMigration.includes(token)) failures.push("render metrics migration missing: " + token);
}
if (!template.includes("content_hash")) failures.push("video seed must persist a deterministic content hash");
if (!template.includes("video_generation_requests_content_hash_unique")) failures.push("video seed must tolerate duplicate content-hash races without aborting the worker");
if (!template.includes("function isContentHashConflict(error: unknown)")) failures.push("video worker must recognize content-hash uniqueness conflicts consistently");
const leaseHelperPosition = template.indexOf("const patchProcessingRequestWithLease = createSerializedLeaseMutation(async");
const leaseFencePosition = template.indexOf("buildProcessingVideoRequestLeaseFilter(request.id, leaseUpdatedAt, leaseVideoUrl)", leaseHelperPosition);
const renderedHashWritePosition = template.indexOf("await patchProcessingRequestWithLease({ content_hash: rendered.contentHash });", leaseHelperPosition);
const leaseHeartbeatPosition = template.indexOf("const withLeaseHeartbeat = <T>", leaseHelperPosition);
const renderPosition = template.indexOf(
  "const rendered = await withLeaseHeartbeat((signal) => renderVideo(request, signal));",
  leaseHeartbeatPosition,
);
const siteRegistrationPosition = template.indexOf(
  "await withLeaseHeartbeat((signal) => registerGeneratedVideoOnSite(request, rendered, {}, signal))",
  renderedHashWritePosition,
);
const socialQueuePosition = template.indexOf(
  "socialQueueResult = await withLeaseHeartbeat(",
  siteRegistrationPosition,
);
const socialQueueCallPosition = template.indexOf(
  "queueSocialItems(request, rendered.videoUrl, signal)",
  socialQueuePosition,
);
const durableHandoffPosition = template.indexOf('socialQueueEnqueueStatus: "processing"', siteRegistrationPosition);
const pendingHandoffPosition = template.indexOf('socialQueueEnqueueStatus: "pending"', socialQueueCallPosition);
const leaseAbortGuardPosition = template.indexOf("function throwIfVideoLeaseAborted(signal?: AbortSignal)");
const leaseAwareRestWritePosition = template.indexOf("...(signal ? { signal } : {})");
const adminRest = read("src/lib/supabase/admin-rest.ts");
if (
  leaseHelperPosition < 0 ||
  leaseFencePosition < leaseHelperPosition ||
  leaseHeartbeatPosition < leaseFencePosition ||
  renderPosition < leaseHeartbeatPosition ||
  renderedHashWritePosition < renderPosition ||
  siteRegistrationPosition < renderedHashWritePosition ||
  socialQueuePosition < siteRegistrationPosition ||
  socialQueueCallPosition < socialQueuePosition ||
  durableHandoffPosition < siteRegistrationPosition ||
  pendingHandoffPosition < socialQueueCallPosition ||
  leaseAbortGuardPosition < 0 ||
  leaseAwareRestWritePosition < 0 ||
  !adminRest.includes("AbortSignal.any([controller.signal, fetchInit.signal])")
) {
  failures.push("rendered hash, catalog registration, and social queue writes must remain inside the current processing lease; lease loss must abort in-flight rendering and REST side effects");
}
if (
  !template.includes("leaseVideoUrl = typeof patch.video_url") ||
  !template.includes("async function recoverPendingVideoSocialQueueEnqueues(") ||
  !template.includes("content->>socialQueueEnqueueStatus=eq.pending") ||
  !template.includes("content->>socialQueueEnqueueStatus=eq.processing") ||
  !template.includes("buildVideoSocialQueueRecoveryLeaseFilter(")
) {
  failures.push("social enqueue failures and interrupted handoffs must remain processing and recover under an exact media-URL lease");
}
for (const token of [
  'status: "cancelled"',
  'video_url: rendered.videoUrl',
  'next_retry_at: null',
  'error_message: "Duplicate generated content; publication skipped"',
  'content_hash=eq.',
  'id=neq.',
]) {
  if (!template.includes(token)) failures.push("duplicate rendered content must be retained without publishing or retrying: " + token);
}
if (!template.includes("day * 16 + slot")) failures.push("video seed source index must not overlap across day boundaries");

const sourceService = read("src/features/videos/services/video-sources.ts");
if (sourceService.includes("https://zikrmediaofficial.vercel.app")) failures.push("video source service must not hardcode the production origin");
if (!sourceService.includes("getServerEnv().NEXT_PUBLIC_SITE_URL")) failures.push("video source service must use the canonical site environment");

const types = read("src/features/videos/providers/types.ts");
// hf_ltx_fast was removed on 2026-12-16 with its licence unread; the list is what the
// repository still claims to route, so a token that should be gone must stay gone.
for (const token of ["hf_wan", "template"]) {
  if (!types.includes(token)) failures.push(`video provider type missing: ${token}`);
}
if (types.includes("hf_ltx_fast")) failures.push("hf_ltx_fast must not come back: its licence was never read");
if (!types.includes("VIDEO_MAX_RETRIES")) failures.push("video engine retry limit must remain configurable");
if (!types.includes("VIDEO_STALE_AFTER_MINUTES")) failures.push("video stale timeout must remain configurable");

const contentHash = read("src/features/videos/providers/content-hash.ts");
if (!contentHash.includes("export function videoContentHash")) failures.push("video content hash contract missing");
if (!contentHash.includes("export function sourceHash")) failures.push("video source hash contract missing");

const queue = read("scripts/run-background-jobs.ts");
if (!queue.includes("processTemplateVideoQueue")) failures.push("background runner must use the canonical template queue");
if (!queue.includes("ensureArabicTtsRuntime")) failures.push("background runner must initialize the canonical voice runtime");
if (!template.includes("function getAiAttemptsPerRunLimit()") ||
    template.includes("const AI_ATTEMPTS_PER_RUN") ||
    !template.includes("aiAttemptsUsed < getAiAttemptsPerRunLimit()")) {
  failures.push("AI provider attempt budget must be read dynamically after admin runtime settings are applied");
}
if (!queue.includes('VIDEO_AI_ATTEMPTS_PER_RUN = String(settings.aiAttemptsPerRun)')) {
  failures.push("runtime AI attempt setting must be injected into the worker environment");
}

const workflow = read(".github/workflows/generate-ai-video.yml");
if (!workflow.includes("pnpm video:engine:check")) failures.push("GitHub video workflow must execute the engine guard");

const pkg = JSON.parse(read("package.json"));
if (!pkg.scripts["video:factory:check"]) failures.push("video:factory:check must be registered");
if (!pkg.scripts["verify:pr"]?.includes("pnpm video:factory:check")) failures.push("verify:pr must include Video Factory verification");
if (!pkg.scripts["verify"]?.includes("pnpm video:factory:check")) failures.push("verify must include Video Factory verification");

const providerResponse = read("src/features/videos/providers/media-response.ts");
if (!providerResponse.includes("MAX_PROVIDER_VIDEO_BYTES = 50 * 1024 * 1024") ||
    !providerResponse.includes("response.body.getReader")) {
  failures.push("video provider downloads must use the shared streaming 50 MiB response boundary");
}
if (!template.includes("readBoundedMediaResponse") ||
    !template.includes("assertCloudinaryVideoUrl") ||
    !template.includes("await stat(outputPath)")) {
  failures.push("worker media downloads and final MP4 reads must enforce the configured size/origin contract");
}
const hfVideoWorker = read("scripts/jobs/hf-space-video.py");
if (!hfVideoWorker.includes("MAX_VIDEO_BYTES = 50 * 1024 * 1024")) {
  failures.push("Hugging Face output limit must match the Cloudinary 50 MiB upload contract");
}
// The Free API provider was removed on 2026-12-16, so its allowlist is no longer a deployment
// setting; the gate now checks that it stays gone rather than that it is documented.
if (read(".env.example").includes("FREE_VIDEO_PROVIDER_ALLOWED_HOSTS=")) {
  failures.push("Free API media host allowlist must not come back: the provider was removed");
}

if (failures.length) {
  console.error("VIDEO_FACTORY_CHECK_FAILED");
  for (const failure of failures) console.error(`❌ ${failure}`);
  process.exit(1);
}
console.log("✅ Phase 10 Video Factory checks passed");
