import { persistVideoAutomationAudit, RunFailedAfterFinishingError, runWithVideoClaimAudit, videoClaimRunId, type ObserveClaim, type VideoClaimAudit } from "./jobs/video-claim-audit";
import { describeInsightFailures, RunVerdictError } from "./jobs/insights-failure-report";
import { writeRunStepSummary } from "./jobs/run-step-summary";
import { formatFatalFailureVerdict, formatRunFailureAnnotation, type FailedVideoItem } from "./jobs/run-failure-annotation";
import { MAX_VIDEO_DAILY_TARGET, effectiveVideoDailyTarget, effectiveVideoDailyTargetForDay } from "../src/features/videos/config/daily-target";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { processTemplateVideoQueue, seedAutomatedVideoRequests } from "./jobs/template-video-automation";
import { processScheduledContent } from "./jobs/content-publishing";
import { listOverdueVideoQueueRows, processSocialPublishQueue, reconcileKidsCatalogMetadata, syncSocialInsights } from "./jobs/social-publishing";
import { getVideoEngineConfig } from "../src/features/videos/providers/types";
import { ROUTED_SCENE_PROVIDERS } from "../src/features/videos/providers/provider-router";
import { resolveZonedDailyVideoQuotaWindow } from "../src/features/videos/services/video-automation-quota";
import { buildRunNowRequestDeleteFilter, classifyOverdueQueueRow, evaluateBackgroundJobOutcome, evaluateOverdueQueueRows, isSameRunNowRequest, shouldClearRunNowRequest, shouldRunScheduledContentPublishing } from "../src/features/videos/services/background-job-outcome";
import { isVideoAutomationEnabled } from "../src/features/videos/services/background-job-settings";
import { describePurgeLease, purgeLeaseBlocksGeneration, readPurgeLease } from "../src/features/videos/services/video-purge-lease";
import { supabaseServerAdminRequest } from "../src/lib/supabase/admin-rest";
import { installQueueBackend } from "./lib/install-queue-backend";
import { notifyNewQueueFailures } from "./jobs/admin-queue-alerts";
import { planOccasionReminderDeliveries } from "../src/features/occasions/services/occasion-reminder-delivery";
import { parseVideoPublishDefaults } from "../src/features/videos/services/video-publish-defaults";
import { parseVideoAutomationDefaults } from "../src/features/videos/services/video-automation-defaults";
type VideoAutomationRunNow = {
  requestedAt: string;
  requestId?: string | null;
  requestedBy?: string | null;
  dispatchedAt?: string | null;
};

type VideoAutomationSettings = {
  enabled: boolean;
  batchSize: number;
  aiEnabled: boolean;
  autoPublish: boolean;
  dailyTarget: number;
  aiAttemptsPerRun: number;
  videoSeconds: number;
  runNowRequest: VideoAutomationRunNow | null;
};

function parseBoolSetting(value: unknown, fallback: boolean) {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.toLowerCase();
    if (normalized === "true") return true;
    if (normalized === "false") return false;
  }
  return fallback;
}

function parseBoundedNumberSetting(value: unknown, fallback: number, min: number, max: number) {
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numeric) ? Math.max(min, Math.min(max, Math.floor(numeric))) : fallback;
}

function parseRunNowRequest(value: unknown): VideoAutomationRunNow | null {
  if (typeof value === "string" && value.trim()) {
    return { requestedAt: value.trim() };
  }
  if (!value || typeof value !== "object") return null;
  const requestedAt = (value as { requestedAt?: unknown }).requestedAt;
  if (typeof requestedAt !== "string" || !requestedAt.trim()) return null;
  const requestId = (value as { requestId?: unknown }).requestId;
  const requestedBy = (value as { requestedBy?: unknown }).requestedBy;
  const dispatchedAt = (value as { dispatchedAt?: unknown }).dispatchedAt;
  return {
    requestedAt: requestedAt.trim(),
    requestId: typeof requestId === "string" ? requestId : null,
    requestedBy: typeof requestedBy === "string" ? requestedBy : null,
    dispatchedAt: typeof dispatchedAt === "string" ? dispatchedAt : null,
  };
}

function cairoDateKey(value: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
}

async function getVideoAutomationSettings(): Promise<VideoAutomationSettings> {
  const rows = await supabaseServerAdminRequest<Array<{ key: string; value: unknown }>>(
    "/rest/v1/admin_settings?key=in.(video_automation_enabled,video_automation_batch_size,video_automation_ai_enabled,video_automation_auto_publish,video_automation_daily_target,video_automation_daily_target_override_date,video_automation_daily_target_override_value,video_automation_ai_attempts_per_run,video_automation_video_seconds,video_automation_run_now,video_custom_spaces,video_look_defaults,video_audio_defaults,video_publish_defaults,video_automation_defaults)&select=key,value",
  ).catch((error) => {
    console.error("[background-jobs] Could not read Admin video settings; video automation will remain disabled:", error);
    return [];
  });

  const values = Object.fromEntries((rows ?? []).map((row) => [row.key, row.value]));
  // The look defaults are the only settings the worker reads as one JSON document;
  // the renderer validates them again with the same parser it uses for a per-video
  // block, so a hand-edited row cannot reach the render unchecked.
  if (values.video_look_defaults && typeof values.video_look_defaults === "object") {
    process.env.VIDEO_LOOK_DEFAULTS = JSON.stringify(values.video_look_defaults);
  }
  // The audio defaults are validated by the worker with the same parser the route uses,
  // so a hand-edited row cannot put an unknown voice or reciter into a render.
  if (values.video_audio_defaults && typeof values.video_audio_defaults === "object") {
    process.env.VIDEO_AUDIO_DEFAULTS = JSON.stringify(values.video_audio_defaults);
  }
  // The publishing default narrows how automatic uploads are published. The environment
  // variable stays the fallback, so a deployment that sets it deliberately is not
  // silently overridden by an empty row.
  // Programme, promo cadence, timezone and publish cutoff: the row wins, the environment
  // stays the fallback, and the parser has already refused anything the worker cannot use.
  const automationDefaults = parseVideoAutomationDefaults(values.video_automation_defaults);
  if (automationDefaults) {
    process.env.DAILY_VIDEO_PROGRAM = automationDefaults.program;
    process.env.PROMO_VIDEO_WEEKLY_TARGET = String(automationDefaults.promoWeeklyTarget);
    process.env.PROMO_VIDEO_TIMEZONE = automationDefaults.promoTimeZone;
    if (automationDefaults.socialPublishAfter) {
      process.env.SOCIAL_PUBLISH_AFTER = automationDefaults.socialPublishAfter;
    }
  }
  const publishDefaults = parseVideoPublishDefaults(values.video_publish_defaults);
  if (publishDefaults) process.env.YOUTUBE_UPLOAD_PRIVACY = publishDefaults.uploadPrivacy;
  if (Array.isArray(values.video_custom_spaces)) {
    process.env.HF_VIDEO_CUSTOM_SPACES = JSON.stringify(values.video_custom_spaces);
  } else if (typeof values.video_custom_spaces === "string" && values.video_custom_spaces.trim()) {
    process.env.HF_VIDEO_CUSTOM_SPACES = values.video_custom_spaces;
  }
  return {
    enabled: isVideoAutomationEnabled(values.video_automation_enabled),
    batchSize: parseBoundedNumberSetting(
      values.video_automation_batch_size,
      Math.max(1, Number(process.env.AUTO_VIDEO_BATCH_SIZE ?? 3) || 3),
      1,
      10,
    ),
    aiEnabled: parseBoolSetting(values.video_automation_ai_enabled, true),
    autoPublish: parseBoolSetting(values.video_automation_auto_publish, false),
    dailyTarget: effectiveVideoDailyTargetForDay(
      parseBoundedNumberSetting(
        values.video_automation_daily_target,
        effectiveVideoDailyTarget(process.env.DAILY_VIDEO_TARGET),
        1,
        MAX_VIDEO_DAILY_TARGET,
      ),
      {
        date: values.video_automation_daily_target_override_date,
        value: values.video_automation_daily_target_override_value,
        today: cairoDateKey(new Date()),
      },
    ),
    aiAttemptsPerRun: parseBoundedNumberSetting(
      values.video_automation_ai_attempts_per_run,
      4,
      0,
      4,
    ),
    videoSeconds: parseBoundedNumberSetting(
      values.video_automation_video_seconds,
      Math.max(10, Number(process.env.AUTO_VIDEO_SECONDS ?? 25) || 25),
      10,
      45,
    ),
    runNowRequest: parseRunNowRequest(values.video_automation_run_now),
  };
}

async function clearRunNowRequest(request: VideoAutomationRunNow) {
  const current = await supabaseServerAdminRequest<Array<{
    key: string;
    value: unknown;
    updated_at: string | null;
  }>>(
    "/rest/v1/admin_settings?key=eq.video_automation_run_now&select=key,value,updated_at&limit=1",
  ).catch(() => []);

  const row = current?.[0];
  const parsed = parseRunNowRequest(row?.value);
  if (!row?.updated_at || !parsed || !isSameRunNowRequest(parsed, request)) return;

  // Compare both updated_at and the complete JSONB value in the DELETE itself.
  // A replacement request can arrive after the read above, even with the same
  // millisecond timestamp; the value predicate makes the consumption atomic.
  const deleteFilter = buildRunNowRequestDeleteFilter(row.updated_at, row.value);
  if (!deleteFilter) return;

  await supabaseServerAdminRequest(
    `/rest/v1/admin_settings?${deleteFilter}`,
    {
      method: "DELETE",
      headers: { Prefer: "return=representation" },
    },
  );
}

function applyVideoAutomationSettings(settings: VideoAutomationSettings) {
  process.env.VIDEO_AI_ENABLED = String(settings.aiEnabled);
  process.env.AUTO_VIDEO_PUBLISH_ENABLED = String(settings.autoPublish);
  process.env.DAILY_VIDEO_TARGET = String(settings.dailyTarget);
  process.env.VIDEO_AI_ATTEMPTS_PER_RUN = String(settings.aiAttemptsPerRun);
  process.env.AUTO_VIDEO_SECONDS = String(settings.videoSeconds);
}


const VIDEO_DRY_RUN = (process.env.VIDEO_AUTOMATION_DRY_RUN ?? "true").toLowerCase() === "true";

async function isVideoGenerationPaused(): Promise<boolean> {
  try {
    const rows = await supabaseServerAdminRequest<Array<{ key: string; value: unknown; updated_at?: string; description?: string }>>(
      "/rest/v1/admin_settings?key=in.(video_automation_enabled,video_purge_in_progress)&select=key,value,updated_at,description",
    );
    const values = Object.fromEntries((rows ?? []).map(row => [row.key, row.value]));
    const lease = readPurgeLease((rows ?? []).filter(row => row.key === "video_purge_in_progress"));
    if (lease.state !== "clear") console.log("[background-jobs] " + describePurgeLease(lease));
    return purgeLeaseBlocksGeneration(lease) || !isVideoAutomationEnabled(values.video_automation_enabled);
  } catch (error) {
    console.error("[background-jobs] Could not verify the live video-generation lock; failing closed:", error);
    return true;
  }
}

const EDGE_TTS_VERSION = "7.3.1";
const TTS_VENV_DIR = process.env.ARABIC_TTS_VENV?.trim() || join(process.cwd(), ".tts-venv");

function hasArabicTtsRuntime(python: string) {
  try {
    execFileSync(python, ["-c", "import edge_tts, gtts"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function ensureArabicTtsRuntime() {
  const configuredPython = process.env.ARABIC_TTS_PYTHON?.trim();
  if (configuredPython && hasArabicTtsRuntime(configuredPython)) {
    return;
  }

  const venvPython = join(TTS_VENV_DIR, "bin", "python3");
  if (!hasArabicTtsRuntime(venvPython)) {
    console.log(`[background-jobs] Arabic TTS runtime missing; bootstrapping edge-tts==${EDGE_TTS_VERSION} in ${TTS_VENV_DIR}.`);
    execFileSync("python3", ["-m", "venv", TTS_VENV_DIR], { stdio: "inherit" });
    execFileSync(
      venvPython,
      ["-m", "pip", "install", "--disable-pip-version-check", "--no-cache-dir", `edge-tts==${EDGE_TTS_VERSION}`, "gTTS==2.5.4"],
      { stdio: "inherit" },
    );
  }

  if (!hasArabicTtsRuntime(venvPython)) {
    throw new Error(`Arabic TTS runtime (Edge TTS + gTTS fallback) could not be initialized at ${venvPython}.`);
  }

  process.env.ARABIC_TTS_PYTHON = venvPython;
  console.log(`[background-jobs] Arabic TTS ready: ${venvPython} (edge-tts ${EDGE_TTS_VERSION} + gTTS fallback).`);
}

function validateRequiredEnv() {
  const required = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
  for (const key of required) {
    if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
  }
}

async function processVideos(settings: VideoAutomationSettings, observeClaim: ObserveClaim) {
  if (!settings.enabled || await isVideoGenerationPaused()) {
    console.log("[background-jobs] Video automation disabled from Admin settings.");
    return { processed: 0, succeeded: 0, authBlocked: 0, failed: 0, skipped: 0, seeded: 0, failedItems: [] };
  }
  if (VIDEO_DRY_RUN) {
    console.log("[background-jobs] VIDEO_AUTOMATION_DRY_RUN=true; planning only.");
    return { processed: 0, succeeded: 0, authBlocked: 0, failed: 0, skipped: 0, seeded: 0, failedItems: [] };
  }

  applyVideoAutomationSettings(settings);
  ensureArabicTtsRuntime();

  const configuredBatchSize = Number(
    process.env.VIDEO_WORKER_BATCH_SIZE ?? process.env.VIDEO_WORKER_CONCURRENCY ?? 2,
  );
  const processingBatchSize = Math.max(
    1,
    Math.min(10, Number.isFinite(configuredBatchSize) ? Math.floor(configuredBatchSize) : 2),
  );
  console.log(`[background-jobs] Video processing batch size: ${processingBatchSize}`);
  // Keep the prioritized queue key in sync with the seeder's Cairo-local quota day.
  const priorityTimeZone = process.env.PROMO_VIDEO_TIMEZONE?.trim() || "Africa/Cairo";
  const priorityDay = resolveZonedDailyVideoQuotaWindow(new Date(), priorityTimeZone).dayIndex;

  const drainQueue = async (capacity: number) => {
    let processed = 0;
    let succeeded = 0;
    let failed = 0;
    let skipped = 0;
    const failedItems: FailedVideoItem[] = [];
    let remaining = Math.max(0, capacity);

    while (remaining > 0) {
      if (await isVideoGenerationPaused()) {
        console.log("[background-jobs] Video generation lock activated during the run; stopping before the next batch.");
        break;
      }
      const waveSize = Math.min(processingBatchSize, remaining);
      // Process a bounded candidate batch in one worker invocation. Independent
      // concurrent reads selected the same oldest row and wasted capacity.
      const wave = [await processTemplateVideoQueue(waveSize, priorityDay, observeClaim)];

      const waveProcessed = wave.reduce((sum, result) => sum + (result.processed || 0), 0);
      const waveSucceeded = wave.reduce((sum, result) => sum + (result.succeeded || 0), 0);
      const waveFailed = wave.reduce((sum, result) => sum + (result.failed || 0), 0);
      const waveSkipped = wave.reduce((sum, result) => sum + (result.skipped || 0), 0);

      processed += waveProcessed;
      succeeded += waveSucceeded;
      failed += waveFailed;
      skipped += waveSkipped;
      failedItems.push(...wave.flatMap((result) => result.failedItems ?? []));

      if (waveProcessed === 0) break;
      remaining = Math.max(0, capacity - processed);
    }

    return { processed, succeeded, failed, skipped, failedItems };
  };

  // Seed first so an old backlog cannot indefinitely starve today's scheduled requests.
  // Queue claiming remains atomic inside processTemplateVideoQueue().
  // Seeding is how new work arrives; it is not how existing work gets done. A source that times
  // out used to stop the worker here, before it drained a single request, and the queue sat
  // still for fourteen hours on 2026-12-11. The failure is named on the run and the queue is
  // drained anyway.
  let seeded = 0;
  let seedError: string | null = null;
  try {
    // The purge lock stays ahead of seeding, in the same shape the queue-priority contract checks.
    seeded = await isVideoGenerationPaused() ? 0 : await seedAutomatedVideoRequests(settings.batchSize, { allTypes: true });
    console.log(`[background-jobs] Seeded ${seeded} new video request(s) before queue processing.`);
  } catch (error) {
    seedError = error instanceof Error ? error.message : String(error);
    console.log(`::warning::[background-jobs] Seeding failed (${seedError}); draining the existing queue.`);
  }

  const result = await drainQueue(settings.batchSize);
  const processed = result.processed;
  if (seedError && processed === 0) {
    // Nothing was seeded and nothing was processed: that is a dead worker, and the run has to
    // say so rather than report a quiet success.
    throw new Error(`The queue was not seeded and nothing was processed: ${seedError}`);
  }
  const succeeded = result.succeeded;
  const failed = result.failed;
  const skipped = result.skipped;

  return {
    processed,
    succeeded,
    authBlocked: 0,
    failed,
    skipped,
    seeded,
    failedItems: result.failedItems,
  };
}



async function processSocial(settings: VideoAutomationSettings) {
  // Catalog reconciliation is internal-only and has its own opt-in. It must
  // remain available when external publishing is paused or provider credentials
  // are unavailable; the purge lock still prevents concurrent media/catalog work.
  const catalogReconciliation = await reconcileKidsCatalogMetadata();
  if (catalogReconciliation.enabled && (catalogReconciliation.scanned > 0 || catalogReconciliation.failed > 0)) {
    console.log("[background-jobs] Kids catalog reconciliation:", JSON.stringify(catalogReconciliation));
  }

  if (!settings.autoPublish || process.env.SOCIAL_PUBLISH_ENABLED !== "true") {
    console.log("[background-jobs] Social publishing remains paused by Admin settings or workflow policy.");
    return { processed: 0, succeeded: 0, deferred: 0, authBlocked: 0, approvalBlocked: 0, failed: catalogReconciliation.failed, enabled: false, insights: null, catalogReconciliation };
  }

  // Expensive provider insights are refreshed only by an explicit maintenance run,
  // not every time a video is generated or a queue is drained.
  const insights = process.env.SOCIAL_SYNC_INSIGHTS === "true"
    ? await syncSocialInsights()
    : null;
  const configuredBatchSize = Number(process.env.SOCIAL_PUBLISH_BATCH_SIZE ?? 2);
  const batchSize = Math.max(1, Math.min(5, Number.isFinite(configuredBatchSize) ? Math.floor(configuredBatchSize) : 2));
  const result = await processSocialPublishQueue(batchSize);
  console.log("[background-jobs] Social publish batch:", JSON.stringify({
    processed: result.processed,
    succeeded: result.succeeded,
    deferred: result.deferred,
    authBlocked: result.authBlocked,
    approvalBlocked: result.approvalBlocked,
    failed: result.failed,
    enabledPlatforms: result.enabledPlatforms,
    catalogReconciliation,
  }));
  // A pass that ends green while a row sits past due is the shape that let the queue stall for hours on
  // 2026-12-18. The site queue got its verdict in #950; this is the same one for the social queue, and it
  // fails the run rather than describing the problem. The queue read lives in the social module, which owns
  // the queue and is allowed to read it.
  const overdue = await listOverdueVideoQueueRows();
  if (overdue.length) {
    const verdicts = evaluateOverdueQueueRows(overdue);
    for (const row of overdue) {
      const named =
        "[background-jobs] social row past due and still " + row.status + ": " + row.id +
        " («" + (row.title ?? "untitled") + "», due " + (row.scheduledAt ?? "?") + ") - " +
        (row.reason || "no reason recorded on the row");
      // Held and explained rows are named and counted, never hidden and never failed: a row waiting on
      // an approval is not a job that broke. Only a row with no reason at all is a stall.
      const verdict = classifyOverdueQueueRow(row);
      if (verdict === "stall") console.error("::error::" + named);
      else if (verdict === "blocked") {
        // A defect that no approval can clear is an alarm, not a hold: the row is named with the defect
        // and the pass fails, so a queue stopped by a broken film is loud.
        console.error("::error::" + named + " [blocked by a defect: " + (row.defect ?? "no defect named on the row") + "]");
      } else if (verdict === "held") console.log("::warning::" + named + " [held: approval blocked on the row]");
      else console.log("::warning::" + named + " [explained by the row's own reason]");
    }
    console.log(
      "[background-jobs] overdue queue verdicts: " +
        JSON.stringify({
          pastDue: overdue.length,
          held: verdicts.held.length,
          explained: verdicts.explained.length,
          blocked: verdicts.blocked.length,
          stalls: verdicts.stalls.length,
        }),
    );
    if (verdicts.shouldFail) {
      const blockedDefects = overdue
        .filter((row) => classifyOverdueQueueRow(row) === "blocked")
        .map((row) => row.id + " (" + (row.defect ?? "no defect named on the row") + ")");
      const reasons: string[] = [];
      if (verdicts.stalls.length > 0) {
        reasons.push(verdicts.stalls.length + " row(s) past due by more than 90 minutes with no reason recorded on the row");
      }
      if (verdicts.blocked.length > 0) {
        reasons.push(verdicts.blocked.length + " row(s) blocked by a defect that no approval can clear: " + blockedDefects.join(", "));
      }
      throw new Error(
        "The social pass left " + reasons.join(" and ") + "; each one is named above. " +
          verdicts.held.length + " held for approval and " + verdicts.explained.length +
          " explained are named and counted, not failed.",
      );
    }
  }
  return { ...result, failed: result.failed + catalogReconciliation.failed, enabled: true, insights, catalogReconciliation };
}

type RunAuditSummary = {
  startedAt: number;
  target: string;
  seeded: number;
  processed: number;
  completed: number;
  failed: number;
  skipped: number;
  socialProcessed: number;
  socialSucceeded: number;
  siteContentPublished: number;
  urgentRunRequestedAt: string | null;
};
async function recordAutomationRun(summary: RunAuditSummary, claimAudit: VideoClaimAudit) {
  const config = getVideoEngineConfig();
  await persistVideoAutomationAudit({
    run_type: "github_actions_video_worker",
    started_at: new Date(summary.startedAt).toISOString(),
    finished_at: new Date().toISOString(),
    created_count: summary.seeded,
    processed_count: summary.processed,
    completed_count: summary.completed,
    failed_count: claimAudit.runOutcome === "threw" ? Math.max(1, summary.failed) : summary.failed,
    provider_stats: {
      order: config.order,
      aiEnabled: config.aiEnabled,
      aiAttemptsPerRun: process.env.VIDEO_AI_ATTEMPTS_PER_RUN || "2",
    },
    error_summary: claimAudit.runOutcome === "threw" || summary.failed > 0 ? "One or more background items failed." : null,
    metadata: {
      target: summary.target,
      socialProcessed: summary.socialProcessed,
      socialSucceeded: summary.socialSucceeded,
      siteContentPublished: summary.siteContentPublished,
      skipped: summary.skipped,
      generator: "multi-provider-free-ai",
      urgentRunRequestedAt: summary.urgentRunRequestedAt,
      claimAudit,
      // What this run actually had switched on, written down where the admin panel can read it.
      // The panel cannot see the worker's environment, and a hard-coded mirror of the workflow is
      // how it came to report hf_wan as enabled while the router had no entry for it. The router's
      // own list travels with the flags so the panel reports routes, not intentions.
      workerFlags: {
        order: config.order,
        aiEnabled: config.aiEnabled,
        hfWanEnabled: config.hfWanEnabled,
        clipLibraryEnabled: config.clipLibraryEnabled,
        dryRun: config.dryRun,
        dailyLimit: config.dailyLimit,
        freeOnly: config.freeOnly,
        routedSceneProviders: [...ROUTED_SCENE_PROVIDERS],
        reportedAt: new Date().toISOString(),
      },
    },
  }, claimAudit.runId);
}
async function main() {
  await installQueueBackend("[background-jobs]");
  validateRequiredEnv();
  const target = process.env.BACKGROUND_JOB_TARGET ?? "videos";
  const videoSettings = await getVideoAutomationSettings();
  const runNowRequest = videoSettings.runNowRequest;
  const runNowRequestedAt = runNowRequest?.requestedAt ?? null;
  applyVideoAutomationSettings(videoSettings);
  console.log("[background-jobs] Admin video settings:", JSON.stringify(videoSettings));
  if (!["all", "videos", "social", "insights"].includes(target)) {
    throw new Error(`Invalid BACKGROUND_JOB_TARGET: ${target}`);
  }

  console.log(`[background-jobs] Starting ZIKR worker (target=${target}, autoPublish=${videoSettings.autoPublish}, socialPolicy=${process.env.SOCIAL_PUBLISH_ENABLED === "true"}).`);
  const summary: RunAuditSummary = {
    startedAt: Date.now(), target, seeded: 0, processed: 0, completed: 0, failed: 0, skipped: 0,
    socialProcessed: 0, socialSucceeded: 0, siteContentPublished: 0, urgentRunRequestedAt: runNowRequestedAt,
  };
  await runWithVideoClaimAudit(
    videoClaimRunId(),
    (observeClaim) => runJobs(summary, videoSettings, runNowRequest, observeClaim),
    // Social and insights runs have their own audit surfaces and do not claim videos.
    (claimAudit) => target === "social" || target === "insights"
      ? Promise.resolve()
      : recordAutomationRun(summary, claimAudit),
  );
}

async function runJobs(summary: RunAuditSummary, videoSettings: VideoAutomationSettings, runNowRequest: VideoAutomationRunNow | null, observeClaim: ObserveClaim) {
  const { target, startedAt, urgentRunRequestedAt: runNowRequestedAt } = summary;
  const videos = target === "all" || target === "videos"
    ? await processVideos(videoSettings, observeClaim)
    : { processed: 0, succeeded: 0, authBlocked: 0, failed: 0, skipped: 0, seeded: 0, failedItems: [] };
  Object.assign(summary, { seeded: videos.seeded, processed: videos.processed, completed: videos.succeeded, failed: videos.failed, skipped: videos.skipped });

  if (runNowRequest && shouldClearRunNowRequest({
    hasRequest: true,
    target,
    automationEnabled: videoSettings.enabled,
    videosProcessed: videos.processed,
  })) {
    await clearRunNowRequest(runNowRequest);
    console.log(`[background-jobs] Cleared completed urgent video run request ${runNowRequestedAt}.`);
  }

  // Occasion reminders are planned here rather than in SQL because the Hijri to
  // Gregorian resolution lives in the app (Umm al-Qura), not in Postgres. Planning
  // is idempotent, so a second pass on the same day queues nothing new.
  const occasionReminders = target === "all" || target === "videos"
    ? await planOccasionReminderDeliveries().catch((error) => {
        console.error("[background-jobs] Occasion reminder planning failed:", error instanceof Error ? error.message : String(error));
        return { due: 0, subscriptions: 0, planned: 0 };
      })
    : { due: 0, subscriptions: 0, planned: 0 };
  if (occasionReminders.due > 0 || occasionReminders.planned > 0) {
    console.log("[background-jobs] Occasion reminders:", JSON.stringify(occasionReminders));
  }

  const shouldPublishScheduledContent = shouldRunScheduledContentPublishing({
    target,
    videoDryRun: VIDEO_DRY_RUN,
  });
  if (!shouldPublishScheduledContent && VIDEO_DRY_RUN && (target === "all" || target === "videos")) {
    console.log("[background-jobs] VIDEO_AUTOMATION_DRY_RUN=true; scheduled internal site publication is skipped.");
  }
  const sitePublishing = shouldPublishScheduledContent
    ? await processScheduledContent(20).catch((error) => {
        const message = error instanceof Error ? error.message : String(error);
        console.error("[background-jobs] Internal site publishing queue failed:", message);
        return { claimed: 0, published: 0, error: message };
      })
    : { claimed: 0, published: 0 };

  const social = target === "all" || target === "social"
    ? await processSocial(videoSettings)
    : { processed: 0, succeeded: 0, deferred: 0, authBlocked: 0, approvalBlocked: 0, failed: 0, enabled: false, insights: null };
  const insights = target === "insights" ? await syncSocialInsights() : null;

  const failed = videos.failed + social.failed + ("error" in sitePublishing ? 1 : 0);
  const queueAlerts = target === "insights"
    ? { alerts: 0, delivered: 0 }
    : await notifyNewQueueFailures(new Date(startedAt).toISOString()).catch((error) => {
        console.error("[background-jobs] Queue failure alert delivery unavailable:", error instanceof Error ? error.message : String(error));
        return { alerts: 0, delivered: 0 };
      });

  Object.assign(summary, {
    processed: videos.processed + social.processed,
    completed: videos.succeeded + social.succeeded,
    failed,
    socialProcessed: social.processed,
    socialSucceeded: social.succeeded,
    siteContentPublished: sitePublishing.published,
  });

  const insightsFailed = target === "insights" && insights
    ? Number(insights.failed ?? 0)
    : 0;

  const runSummary = {
    target,
    videos,
    sitePublishing,
    social,
    occasionReminders,
    insights,
    insightsFailed,
    queueAlerts,
    durationMs: Date.now() - startedAt,
  };
  console.log("[background-jobs] Summary:", JSON.stringify(runSummary, null, 2));
  // The same summary goes onto the run page. The log is 403 to anyone reading a run without a
  // token, so a red run used to cost a download to learn what it already knew, and a green run
  // carried nothing at all: on 2026-12-22 two insights runs said "3 provider failure(s)" and
  // neither the page nor the annotation could say which provider or what the reads returned.
  writeRunStepSummary(runSummary);

  if (insightsFailed > 0) {
    // The cause goes in the sentence. The run used to say the details were in the worker log,
    // which meant every reader of a red run opened the log to learn the same one thing
    // seventeen times - on 2026-12-17, seventeen copies of "(#12) singular statuses API is
    // deprecated". The count is the size of the problem; the cause is the thing to fix.
    const causes = describeInsightFailures(insights);
    throw new RunVerdictError(
      `Social insights sync completed with ${insightsFailed} provider failure(s)${causes ? `: ${causes}` : ""}.`,
    );
  }

  const outcome = evaluateBackgroundJobOutcome({
    videoSucceeded: videos.succeeded,
    videoFailed: videos.failed,
    videoRefused: (videos.failedItems ?? []).filter((item) => item.permanent === true).length,
    socialFailed: social.failed,
    sitePublishingFailed: "error" in sitePublishing,
  });
  if (outcome.hasPartialVideoFailures) {
    console.warn(
      `[background-jobs] ${videos.failed} video item(s) failed but ${videos.succeeded} passed QA and completed; preserving successful delivery and allowing the dependent social publisher to run.`,
    );
  }
  if (outcome.shouldFailRun) {
    // Every claimed row has already been written back by this point: this throw is the run's own
    // verdict on rows that failed, not an abandoned claim. It carries that meaning into the audit.
    throw new RunFailedAfterFinishingError(
      outcome.fatalFailureCount,
      formatFatalFailureVerdict(outcome.fatalFailureCount, videos.failedItems ?? []),
    );
  }
}

main().catch(error => {
  // A verdict gets its sentence; anything else keeps its stack, because there the stack is
  // the only thing that says where it broke.
  const isVerdict = error instanceof RunVerdictError || error instanceof RunFailedAfterFinishingError;
  const detail = isVerdict ? error.message : error;
  console.error("[background-jobs] Run failed:", detail);
  // console.error reaches the log and nothing else, and the log is the one place nobody opens.
  // The annotation is how the failure explains itself on the run page, where the next reader
  // actually looks: eight runs on 2026-12-18 died at a verdict and said only "exit code 1".
  console.log(formatRunFailureAnnotation(detail));
  process.exit(1);
});
