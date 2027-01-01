import type { FailedVideoItem } from "./run-failure-annotation";
import { createSkipRecorder, describeSeedingAccountingGap, isSeedingInfrastructureFault, type SkipCause } from "../../src/features/videos/services/seeding-accounting";
import { highestKidsEpisodeSequence, nextKidsEpisodeSequence } from "../../src/features/videos/services/kids-series-numbering";
import { retryAtNextWorkerWindow } from "../../src/features/videos/services/retry-window";
import { countsAsRunFailure, shouldRearmSlot } from "../../src/features/videos/services/video-run-outcome";
import { masterRecordFor } from "../../src/features/videos/services/master-record";
import { decideSlotRearm, MAX_SLOT_REARMS } from "../../src/features/videos/services/slot-rearm";
// The renderer spawns `ffmpeg` by name; this puts the pinned vendor binary on PATH. It used to
// happen as a side effect of importing src/lib/supabase/server, which the public Worker's handler
// loads - a PATH rewrite and a cwd resolve on every isolate init, for a binary a Worker cannot
// spawn. The renderer is the process that runs it, so the setup belongs here.
import "../../src/lib/ffmpeg-path";
import { mediaFallbackRecord, storeGeneratedFilm, uploadMediaReleaseAsset } from "../../src/features/videos/services/media-release-publish";
import { catalogSlugForRequestId, shouldPreserveReleaseMaster, splitAlreadyPublishedRequests } from "../../src/features/videos/services/published-film-guards";
import { attemptVideoQueueClaim, type ObserveClaim } from "./video-claim-audit";
import { appendRevalidationEntry, revalidationEntry } from "../lib/p08-revalidation";
import { releaseClaimedRowAfterThrow } from "@/features/videos/services/video-claim-release";
import { shouldTargetFacebookVideo } from "../../src/features/social/services/facebook-video-policy";
import { createStageTimer } from "../../src/features/videos/services/stage-timings";
import { resolveWorkerDailyTarget } from "../../src/features/videos/config/daily-target";
import { describeSlotCovered, isSlotDayConflict, type SlotCoveringRow } from "../../src/features/videos/services/slot-request-guard";
import { isRecitationAudioUrl } from "../../src/features/videos/services/recitation-approval";
import { ttsRecitationDeclaration } from "../../src/features/videos/services/recitation-declaration";
import { createHash } from "node:crypto";
import { HOOK_FRAME_POSTER_SECONDS, isHookFramePosterEnabled } from "../../src/features/videos/services/video-media-url";
import { assertPublishedMediaIsReleaseBacked, isMediaReleaseUrl } from "../../src/features/videos/services/video-media-contract";
import { growthOverlayCta } from "../../src/features/videos/services/video-cta";
import { classifyRequestRejection } from "../../src/features/videos/services/video-request-rejection";
import { aggregateHookStyleStats, chooseHookStyle, isHookExperimentEnabled, type HookExperimentInsightRow, type HookExperimentQueueRow, type HookExperimentRequestRow } from "../../src/features/videos/services/hook-experiment";
import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  supabaseServerAdminCount,
  supabaseServerAdminRequest,
} from "../../src/lib/supabase/admin-rest";
import { canonicalPublicOrigin } from "../../src/lib/site";
import { buildVerseCaption, parseVerseTitle, verseCaptionCredit } from "../../src/features/social/services/verse-caption";
import { buildNextRowVersionUpdatedAt } from "../../src/lib/supabase/row-version";
import { clearStaleApprovalVerdictOnRequeue } from "../../src/features/social/services/social-publish-recovery-policy";
import { hasSuspiciousReligiousAttribution } from "../../src/features/videos/services/religious-attribution-guard";
import { filmContentHash } from "../../src/features/videos/providers/film-content-hash";
import { resolveFilmIdentity } from "../../src/features/videos/services/film-identity";

/**
 * The film hash for a row this worker is about to write.
 *
 * #1425 put film_hash on the studio writer's path only, so every row the factory seeded came out
 * with it null - and those are exactly the rows the duplicate guard has to work on. The guard fell
 * back to its null-hash read for them, which is the hole this closes.
 *
 * It is computed from the payload the row is built from, through resolveFilmIdentity - the same
 * reader the writer, the guard and the backfill use - so the value stored here is the one a
 * recompute from the row produces. Reading `script` directly would hash a different film: the words
 * are taken from the first non-empty of textAr, text, script, prompt, narration.
 */
function filmHashFor(payload: Record<string, unknown>): string {
  const content = payload.content && typeof payload.content === "object" && !Array.isArray(payload.content)
    ? payload.content as Record<string, unknown>
    : {};
  return filmContentHash(resolveFilmIdentity({
    category: String(payload.category ?? ""),
    content,
    description: typeof payload.description === "string" ? payload.description : null,
  }));
}
import { containsKidsPersonalDataSolicitation } from "../../src/features/social/services/written-content";
import { getOptionalFacebookPageCredentials } from "../../src/features/social/services/facebook-credentials";
import { getYouTubeUploadRefreshToken } from "../../src/features/social/services/youtube-oauth-credentials";
import { listVideoSources, resolveQuranChapterSource, resolveQuranPerAyahSource, resolveQuranSourceDetail, resolveVideoSource } from "../../src/features/videos/services/video-sources";
import { ADHKAR_EDITORIAL_BRIEFS } from "../../src/features/videos/data/adhkar-editorial-briefs";
import { EDITORIAL_FRIDAY_DUAS, adhkarSlotCandidates, listCuratedVideoSources, resolveAdhkarCorpusItem, resolveAdhkarEntry, resolveCuratedVideoSource, validateStoryEntryForUse } from "../../src/features/videos/data/curated-content";
import { describeFilmSeedCollision, filmSeedCollision, filmSeedCollisionReason, isLiveFilmStatus, quranFilmAutomationKey, quranFilmKeySkipReason, rowsHoldingFilm, sameKeySkipReason, type SeedFilmRow, type UnhashedFilmRow } from "../../src/features/videos/services/film-seed-guard";
import { narrationMatchesSourceText, resolveComparableSourceText } from "../../src/features/videos/services/video-source-text-gate";
import {
  buildMushafCorpus,
  checkQuranCard,
  measureVerseCheck,
  MUSHAF_PUBLIC_PATH,
  type MushafCorpus,
  type VerseGateCheck,
} from "../../src/features/videos/services/verse-gate";
import {
  APPROVAL_AWAITING_PUBLICATION_QUEUE,
  holdApprovalForQueue,
  settleApprovalAfterQueue,
  type SocialQueueOutcome,
} from "../../src/features/videos/services/approval-publication";
import { planAutoApprovalRetry } from "../../src/features/videos/services/auto-approval-retry";
import { hadithCardText } from "../../src/features/videos/services/hadith-matn";
import { assertNotEditorialAdhkarSource, dropEditorialAdhkarSources } from "../../src/features/videos/services/adhkar-source-eligibility";
import { adhkarCardCaption, assertAdhkarCardText } from "../../src/features/videos/services/adhkar-card-text";
import { assertCompletableSourceText, refuseEmptyResolvedSource } from "../../src/features/videos/services/source-locked-text";
import { filterGeneralStorySources, resolveVideoSourceDisclosureLine } from "../../src/features/videos/services/video-source-contract";
import { buildKidsSeriesEpisode, validateCanonicalKidsEpisodeSnapshot, validateGeneratedKidsEpisode } from "../../src/features/videos/data/kids-story-factory";
import { buildKidsVideoProductionManifest, validateKidsVideoProductionManifest, buildKidsCharacterSceneSvg, type KidsVideoProductionManifest } from "../../src/features/videos/services/kids-video-production";
import { videoContentHash, sourceHash } from "../../src/features/videos/providers/content-hash";
import { buildDuplicateVideoOwnerRecoveryFilter, canRecoverDuplicateVideoRender, resolveUniqueDuplicateVideoSiteRecord } from "../../src/features/videos/services/duplicate-video-recovery";
import { buildMissingMediaQueueRecoveryPatch } from "../../src/features/social/services/platform-availability";
import { buildVideoSocialQueueUpdateFilter } from "../../src/features/social/services/social-queue-selection";
import { resolveSocialPublishCutoff } from "../../src/features/social/services/facebook-queue-recovery-policy";
import { calculateDailyVideoQuotaState, resolveZonedDailyVideoQuotaWindow } from "../../src/features/videos/services/video-automation-quota";
import { resolveAutomatedVideoMode } from "../../src/features/videos/services/video-content-distribution";
import {
  allTypeModes,
  countRequestsByType,
  dayModes,
  PROGRAMME_MODE_TYPES,
  programmeModeType,
  resolveProgrammeSlotTime,
  typedMinutesForWeekday,
} from "../../src/features/videos/services/studio-slot-schedule";
import {
  describeSlotTypeFallback,
  intendedModeForPublishMinute,
  slotTypeFallbackCandidates,
  type SlotTypeFallback,
} from "../../src/features/videos/services/slot-type-fallback";
import { ADHKAR_SOURCE_REUSE_DAYS, pickAdhkarWithReuse } from "../../src/features/videos/services/adhkar-reuse";
import { familyForMinute, familyForMode, gridForWeekday, gridMinutesForWeekday, gridModesForWeekday, modeForFamily } from "../../src/features/videos/services/video-day-grid";
import { quranPipelineAudioReciter, quranPipelineReciterNameAr, quranReciterArabicNameForCode, quranReciterAttribution, quranReciterAuditTrail, resolveQuranVideoReciter, writableQuranReciterSource, type QuranVideoReciter } from "../../src/features/videos/services/quran-reciter";
import { BUNDLED_QURAN_RECITER, BUNDLED_QURAN_SURAH_IDS, bundledQuranAudioUrl, bundledQuranAyahCount, bundledQuranCaptionCredit, bundledQuranCardText, bundledQuranDurationSeconds, bundledQuranLocalPath, bundledQuranSurahIdFromAudioUrl } from "../../src/features/videos/services/bundled-quran-audio";
import { BUNDLED_QURAN_AYAH_RECITER, bundledQuranAyahLocalPath, parseBundledQuranAyahUrl } from "../../src/features/videos/services/bundled-quran-ayah-audio";
import { APPROVED_BUNDLED_RECITATION_SOURCE_ID, recitationDeclarationForWrite } from "../../src/features/videos/services/recitation-approval";
import { assertApprovedAudioSource } from "../../src/features/media/services/video-audio-source";
import { verifyHadithAgainstCorpus } from "../../src/features/videos/services/source-verification";
import { planAyahPages, parseVideoClipSpec, planClipAyahPages, quranFilmBodyText } from "../../src/features/videos/services/quran-ayah-pages";
import { buildVideoApprovalSnapshotHashForRequest } from "../../src/features/videos/services/video-publish-approval";
import { clipPointerLine } from "../../src/features/videos/services/film-clip-hook";
import { queueFilmClipsForRequest } from "./film-clip-hook";
import { toArabicIndic } from "../../src/features/videos/services/arabic-numerals";
import { repairPublishedDescription, linkOriginsIn } from "../../src/features/social/services/published-link-repair";
import { reciterCodeFromAudioUrl } from "../../src/features/social/services/quran-credit";
import { parseVideoAudioDefaults, videoAudioDefaultReciterCode, videoAudioDefaultVoice } from "../../src/features/videos/services/video-audio-defaults";
import { buildGeneratedSceneRecord, isSceneCaptureRecorded, sceneCaptureSkipReason, shouldCaptureGeneratedScene } from "../../src/features/videos/services/scene-library-record";
import { captionBandFromContent, envelopeForRender } from "../../src/features/videos/services/legacy-render-envelope";
import { resolveQuranFilmBody } from "../../src/features/videos/services/quran-film-body";
import { QURAN_AUTO_MAX_SPAN_AYAHS, QURAN_MIN_NARRATION_SECONDS, QURAN_SPAN_JOIN_START_AYAHS, quranFilmFloorSeconds, quranSpanFitsFloor } from "../../src/features/videos/services/quran-verse-span";
import { AUTO_FILM_MAX_SECONDS, AUTO_FILM_MIN_SECONDS, declaredLengthClass } from "../../src/features/videos/services/video-auto-approval";
import {
  TRUE_PEAK_CEILING_DBFS,
  TRUE_PEAK_MEASUREMENT_MARGIN_DB,
  exceedsTruePeakCeiling,
  parseLoudnormTruePeakDbfs,
} from "../../src/features/videos/services/video-audio-peak";
import { textScreenForRender } from "../../src/features/videos/services/clip-library-text-screen-trust";
import { buildQuranVideoTitle, buildDuaVideoTitle } from "../../src/features/videos/services/video-seo";
import { cairoWallClockToUtc, canReserveVideoPublishAt, resolveNextVideoPublishAt, type VideoPublishScheduleRow } from "../../src/features/social/services/video-publishing-schedule";
import { loadVideoPublishSlots } from "../../src/features/social/services/video-publish-slots";
import { cairoDayKey, conflictingQuranWindowRow, describeQuranDayClash, nextCairoDayStart, sameSurahDifferentWindowRow, type QuranQueueRow } from "../../src/features/social/services/quran-day-uniqueness";
import {
  quranNextUnfilmedWindow,
  quranWindowFromContent,
  quranWindowId,
  type QuranWindow,
} from "../../src/features/videos/services/quran-window-identity";
import { planQuranFilm, quranWindowFilmsEnabled } from "../../src/features/videos/services/quran-window-films";
import type { QuranFilmAyah } from "../../src/features/videos/services/quran-ayah-pages";
import {
  applyCopyRepair,
  autoApprovalContentPatch,
  decideFromRender,
  factsFromRenderContent,
  videoAutoApprovalEnabled,
} from "../../src/features/videos/services/video-auto-approval-wiring";
import {
  assertCreditInkHeightsAcrossFrames,
  measureCreditInkHeightsBetween,
  END_CARD_MIN_INK_FRACTION,
  END_CARD_SECONDS,
  CREDIT_RULE_VERSION,
  creditFactsForQueue,
  endCardCreditAnchors,
  lastVerseFrameSeconds,
} from "../../src/features/videos/services/end-card-credit";
import {
  approvalAuthorship,
  automatedPassMayReplaceApproval,
  preservedApprovalNote,
} from "../../src/features/videos/services/approval-precedence";
import { captionLevels, differingPixels, evaluateClipCaption, type GrayFrame as ClipCaptionGrayFrame } from "../../src/features/videos/services/clip-caption-gate";
import { clipFrameLook, clipSafeBand, fullFrameCaptionMargin, fullFrameCaptionSize, fullFrameLook, fullFrameScrimBoxes, lookForFilmShape, lookMotionCycleExpression, type FullFrameLook } from "../../src/features/videos/services/full-frame-look";
import {
  measureFilmMotion,
  MOTION_LONG_FORM_STILL_RUN_LIMIT_SECONDS,
  MOTION_STILL_RUN_LIMIT_SECONDS,
} from "../../src/features/videos/services/film-motion";
import { pickFilmSequence, type BackgroundSequence, type BackgroundStore } from "../../src/features/videos/services/background-store";
import { QURAN_AYAH_TIMINGS, quranAyahWindowCardText, quranSpanSecondsFromTimings } from "../../src/features/videos/services/quran-ayah-windows";
import { buildProphetEpisodeCandidate, validateProphetEpisodeForQueue } from "../../src/features/videos/data/prophet-story-series";
import { HADY_SHOW } from "../../src/features/videos/shows/hady-show";
import { unpreparedSlotsAheadToday } from "../../src/features/videos/services/unprepared-slots";
import { SHOW_TOPIC_BACKGROUNDS, backgroundForTheme } from "../../src/features/videos/shows/topic-backgrounds";
import { hadyEpisodeSourceId, validateHadyEpisodeForProduction, type HadyEpisode } from "../../src/features/videos/shows/episode-contract";
import {
  buildContentPublishQueueRecoveryFilter,
  buildProcessingVideoRequestLeaseFilter,
  assertMasterWriteCarriesContent,
  buildUnpublishedVideoCatalogUpdateFilter,
  buildStaleVideoRequestRecoveryFilter,
  buildVideoRequestClaimFilter,
  buildVideoSocialQueueRecoveryClaimFilter,
  buildVideoSocialQueueRecoveryLeaseFilter,
  isPlacementOnlyRequest,
  resolveClaimedLeaseVideoUrl,
} from "../../src/features/videos/services/video-queue-claim";
import { mergePublishedCatalogRefresh } from "../../src/features/videos/services/video-publish-approval";
import { buildVideoFilmSpec } from "../../src/features/videos/services/video-film-spec";
import { createSerializedLeaseMutation, getVideoRequestLeaseHeartbeatIntervalMs, withVideoRequestLeaseHeartbeat } from "../../src/features/videos/services/video-lease-heartbeat";
import { getVideoEngineConfig } from "../../src/features/videos/providers/types";
import { isVideoAutomationEnabled } from "../../src/features/videos/services/background-job-settings";
import { describePurgeLease, purgeLeaseBlocksGeneration, readPurgeLease } from "../../src/features/videos/services/video-purge-lease";
import { getServerEnv } from "../../src/lib/env";
import { isVideoTemplateAssetAllowedForAudience, parseVideoTemplateConfig, videoTemplateAssetPath, videoTemplateScene, type VideoTemplateAudience, type VideoTemplateAsset } from "../../src/features/videos/services/template-config";
import { parseVideoCompositionOverrides } from "../../src/features/videos/services/video-composition";
import { resolveFilmBookends } from "../../src/features/videos/services/film-bookends";
import { checkCompositionAgainstSpec } from "../../src/features/videos/services/video-production-spec";
import { CURRENT_VIDEO_RENDERER_VERSION, versionedTemplateLabel } from "../../src/features/videos/services/video-template-version";
import { applyAutomatedVideoTemplateBinding, selectAutomatedVideoTemplate, type VideoTemplateCandidateInput, type VideoTemplateUsage } from "../../src/features/videos/services/video-template-selection";
import { buildVideoStoryboard, buildVideoStoryboardFilterGraph, type VideoStoryboard, type VideoStoryboardVisualBeat } from "../../src/features/videos/services/video-storyboard";
import { bindRenderAssetsToContent, renderAssetKeyFromTemplatePath, resolveRenderAssetBinding } from "../../src/features/videos/services/video-render-asset-binding";
import { assertQueueCaption, generatedVideoCatalogSlug, resolveSocialVideoMediaUrl } from "../../src/features/social/services/video-catalog-publication-policy";
import { resolveVideoAssetTopic } from "../../src/features/videos/services/video-asset-topic";
import {
  AI_VISUAL_POLICY_VERSION,
  aiDivineAttributionPromptLine,
  aiNoHedgingPromptLine,
  aiTafsirWordingPromptLine,
} from "../../src/features/videos/providers/ai-visual-policy";
import { detectBurnedInText, detectCaptionsInBand, type ExcludedBand, type TextArtifactFrame, type TextArtifactMode } from "../../src/features/videos/services/video-text-artifact-detection";
import { assertCaptionFontAvailable } from "../../src/features/videos/services/caption-font-availability";
import { scorePosterGlyphs } from "../../src/features/videos/services/poster-glyph-gate";
import { PNG } from "pngjs";
import { assertCaptionRendersArabic, assertEndCardHasText, buildCanonicalMarkProbeAss, canonicalMarkProbePosition, endCardTime, probeCaptionRendering } from "../../src/features/videos/services/caption-render-probe";
import { assertCaptionMarksAttached } from "../../src/features/videos/services/caption-mark-attachment";
import { captionMarkReferencesFor } from "../../src/features/videos/services/caption-mark-reference";
import { createVideoProviderRouter } from "../../src/features/videos/providers/provider-router";
import { isClipLibraryRightsSnapshotValid } from "../../src/features/videos/providers/clip-library";
import { buildClipSequence, shouldBuildClipSequence } from "../../src/features/videos/providers/clip-sequence";
import { SupabaseClipLibraryStore } from "../../src/features/videos/providers/clip-library-supabase-store";
import { MAX_PROVIDER_VIDEO_BYTES, ZIKR_MEDIA_FETCH_USER_AGENT, readBoundedMediaResponse } from "../../src/features/videos/providers/media-response";
import { assertCloudinaryVideoUrl } from "../../src/features/videos/services/video-media-url";
import { selectVideoVoiceProfile, resolveVideoAudioRenderPolicy, buildVerifiedVideoCaptionTrack, VIDEO_AUDIO_POLICY_VERSION } from "../../src/features/videos/services/video-audio-policy";
import { evaluateArabicNarrationText } from "../../src/features/videos/services/narration-quality";
import { pickUnusedReminder } from "../../src/features/videos/services/reminder-pool";
import { checkNarrationText } from "../../src/features/videos/services/narration-source";
import { checkNarrationSpeaksVerse, type NarrationVerseVerdict } from "../../src/features/videos/services/narration-verse-gate";
import { resolveCuratedNarration, type ResolveReaders } from "../../src/features/videos/services/curated-source-resolution";
import { assertQueueMasterMatches, queueMasterMismatch } from "../../src/features/videos/services/video-publish-approval";
import { planNextStoryEpisode, type PublishedState, type StoryVerse } from "../../src/features/videos/services/story-series";
import type { VideoSourceCategory } from "../../src/features/videos/services/video-sources";
import {
  createQaSnapshot,
  isVideoMediaFactsValid,
  MEDIA_MAX_DURATION_SECONDS,
  MEDIA_MAX_LONG_FORM_SECONDS,
  measureFrameDiversity,
  mediaMeasurements,
  parseVolumeDetectOutput,
  verifyQaSnapshot,
  mediaDurationLimitFor,
  VIDEO_FRAME_DIVERSITY_ENGINE,
  VIDEO_FRAME_DIVERSITY_VERSION,
  type SampledFrame,
  type QaSnapshot,
  type VideoMediaFacts,
} from "../../src/features/videos/services/video-frame-diversity";
import { formatTechnicalQaRejection } from "../../src/features/videos/services/video-technical-qa-report";
import { isReadyAdminNarrationAsset, resolveVideoAudioSource } from "../../src/features/media/services/video-audio-source";
import { GENERAL_VIDEO_SCENES, KIDS_VIDEO_SCENES, isVideoSceneAllowedForAudience, resolveVideoHookLine, resolveDeterministicVideoHook, resolveDeterministicVideoMotion, resolveDeterministicVideoScene, resolveDeterministicVideoVisualTheme, type VideoScene, type VideoHookStyle } from "../../src/features/videos/services/video-creative-variation";
import { clampCaptionBand, paginateCaptionText, resolveCaptionBandRatio, resolveVideoComposition, type VideoCompositionProfile } from "../../src/features/videos/services/video-composition";
import { MAX_AUTO_VIDEO_SECONDS, QURAN_MAX_VIDEO_SECONDS, RENDER_AUDIO_TAIL_SECONDS, assertFilmCarriesItsNarration, autoFilmMaxSeconds, estimatedNarrationSeconds, resolveRenderDuration, resolveRenderVideoBitrateCap } from "../../src/features/videos/services/render-duration";
import { AdhkarWindowRefusalError, adhkarNarrationText, adhkarRepetitionsForSeconds, adhkarRepetitionsInWindow, type AdhkarWindowRefusal } from "../../src/features/videos/services/adhkar-repetition";
import { HADY_MAX_VIDEO_SECONDS, renderEnvelopeSeconds, resolveVideoDurationClass, reviewedCeilingSeconds as reviewedCeilingFromTable } from "../../src/features/videos/services/duration-ceilings";
import { durationCeilingVersion } from "../../src/features/videos/services/qa-duration-rejudgement";
import { measuredRequestDurationSeconds, resolveVideoCatalogDuration, resolveVideoResolution } from "../../src/features/videos/services/video-render-contract";
import { hasCompleteKidsVideoSeriesMetadata, AUTOMATED_VIDEO_QA_ENGINE, AUTOMATED_VIDEO_QA_VERSION, REQUIRED_VIDEO_APPROVAL_CHECKS, createAutomatedVideoQaApproval, type VideoApprovalChecklist } from "../../src/features/videos/services/video-publish-approval";
import { sameCatalogueValue } from "../../src/lib/search/arabic-normalization";
import { countLaylNarrationWords, LAYL_EPISODES, LAYL_MAX_DURATION_SECONDS, LAYL_MAX_NARRATION_WORDS, LAYL_PROGRAM_ID, LAYL_PROGRAM_TITLE, LAYL_PROGRAM_TITLES, LAYL_VOICE_PROFILE, LAYL_VISUAL_THEME } from "../../src/features/videos/data/layl-program";
import { isoWeekKey, resolveNextScheduledLaylEpisode, laylSlotFor } from "../../src/features/videos/services/layl-program-schedule";
import { HADY_EPISODE_REVIEWS } from "../../src/features/videos/data/hady-episodes";
import { approveHadyEpisodeForRender, measureHadySeason, verifyHadyApprovalForRender } from "../../src/features/videos/services/hady-episode-approval";
import { resolveNextScheduledHadyEpisode } from "../../src/features/videos/services/hady-program-schedule";

const execFileAsync = promisify(execFile);
const BATCH_SIZE = Math.max(1, Number(process.env.AUTO_VIDEO_BATCH_SIZE ?? process.env.DAILY_VIDEO_TARGET ?? 13));
const TARGET_VIDEO_SECONDS = Math.min(45, Math.max(10, Number(process.env.AUTO_VIDEO_SECONDS ?? 18)));
/**
 * The factory writes its own rows, so it owes the same declaration the one writer makes.
 *
 * createVideoGenerationRequest runs every request through recitationDeclarationForWrite before it
 * inserts. This file does not call it: it POSTs to video_generation_requests itself, at four places,
 * and until 2026-12-23 none of them declared anything except the Quran branch, which names the
 * bundled source and its chapter. The database's before-insert guard reads exactly that question, so
 * installing the guard while the factory wrote nothing would have refused every hadith, dua, adhkar,
 * story and `other` seed in the batch - the writer and the guard land together or the guard breaks
 * the thing that fills it.
 *
 * One rule, called at each site rather than a hand-written boolean per branch: the declaration is
 * whatever recitationDeclarationForWrite says it is. A request that declares audio and no source is
 * refused here, in the writer, with a message naming the caller's own fields rather than by the
 * database with a message that cannot.
 */
function declareRecitationBeforeInsert(
  content: Record<string, unknown>,
  automationKey: string,
): Record<string, unknown> {
  const declared = recitationDeclarationForWrite(content);
  if ("refused" in declared) {
    throw new Error(`[video-worker] ${automationKey}: refused before insert - ${declared.refused}`);
  }
  return declared.content;
}

const VIDEO_TEMPLATE_VERSION = CURRENT_VIDEO_RENDERER_VERSION;
const VIDEO_OUTPUT_CRF = Math.min(23, Math.max(16, Number(process.env.VIDEO_OUTPUT_CRF ?? 18) || 18));
const VIDEO_AUDIO_BITRATE = process.env.VIDEO_AUDIO_BITRATE?.trim() || "192k";
const MAX_VIDEO_AUDIO_BYTES = 15 * 1024 * 1024;
/**
 * The Cairo wall-clock zone the daily quota window and the priority day-index are computed in.
 *
 * It used to be imported from the promo concept module. That module is gone (19 Dec 2026): a promo
 * is rendered from the library by tools/promo-renderer now, so nothing in this worker knows about a
 * promo cadence. The zone itself still matters, because the quota window is what it names, and the
 * operator's PROMO_VIDEO_TIMEZONE keeps overriding it.
 */
const DEFAULT_PUBLISH_TIME_ZONE = "Africa/Cairo";
const engineConfig = () => getVideoEngineConfig();

function throwIfVideoLeaseAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  const reason = signal.reason;
  if (reason instanceof Error) throw reason;
  throw new Error("Video processing lease was lost; operation aborted.");
}

function videoOperationSignal(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
}

async function isVideoGenerationPaused(signal?: AbortSignal): Promise<boolean> {
  try {
    const rows = await supabaseServerAdminRequest<Array<{ key: string; value: unknown; updated_at?: string; description?: string }>>(
      "/rest/v1/admin_settings?key=in.(video_automation_enabled,video_purge_in_progress)&select=key,value,updated_at,description",
      signal ? { signal } : undefined,
    );
    const settings = Object.fromEntries((rows ?? []).map(row => [row.key, row.value]));
    const lease = readPurgeLease((rows ?? []).filter(row => row.key === "video_purge_in_progress"));
    if (lease.state !== "clear") console.log("[video-worker] " + describePurgeLease(lease));
    return purgeLeaseBlocksGeneration(lease) || !isVideoAutomationEnabled(settings.video_automation_enabled);
  } catch (error) {
    throwIfVideoLeaseAborted(signal);
    console.error("[video-worker] Could not verify the production video-generation lock:", error);
    return true;
  }
}

/**
 * Upload completed MP4 bytes directly from the GitHub worker to Cloudinary.
 * Supabase remains the database/queue only; generated public videos are never
 * staged in Supabase Storage where Cloudinary and Meta reads consume Egress.
 */
/**
 * Store one rendered film and say where its bytes went.
 *
 * The release is the destination and Cloudinary is the fallback, and the order is the whole change:
 * this used to POST to Cloudinary first and unconditionally, so every film reached the metered
 * account before anything else was tried and a missing Cloudinary credential threw before the
 * release was ever attempted. The Cloudinary upload now lives inside the fallback, so a
 * release-only environment stores films with no Cloudinary configuration at all.
 */
async function storeGeneratedVideo(bytes: Uint8Array, storageKey: string, signal?: AbortSignal) {
  if (await isVideoGenerationPaused(signal)) throw new Error("Video generation is paused by the administrator; upload was blocked before storage.");
  throwIfVideoLeaseAborted(signal);
  if (bytes.byteLength <= 0 || bytes.byteLength > MAX_PROVIDER_VIDEO_BYTES) {
    throw new Error("Generated MP4 must be between 1 byte and 50 MiB before storage.");
  }
  const safeKey = storageKey.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "video";
  // One hash, taken once: its first sixteen hex are the publicId suffix and the whole of it is the
  // master record the catalog carries, so a later repair can say which file this is without
  // trusting a name. Recomputing it at the catalog write would hash every film a second time.
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const digest = sha256.slice(0, 16);
  const publicId = "auto-" + safeKey + "-" + digest;
  const stored = await storeGeneratedFilm({
    uploadToRelease: () => publishGeneratedFilmToMediaRelease(bytes, publicId, signal),
    uploadToCloudinary: () => uploadToCloudinary(bytes, publicId, signal),
    onReleaseFailure: (reason) => {
      console.error(
        "[video-worker] MEDIA RELEASE UPLOAD FAILED: this film is published on Cloudinary instead. Reason:",
        reason,
      );
    },
  });
  return {
    secureUrl: stored.secureUrl,
    publicId,
    bytes: stored.bytes,
    posterUrl: stored.posterUrl,
    releaseFallback: stored.releaseFallback,
    sha256,
  };
}

/** The fallback: the metered account, used only when the release could not take the film. */
async function uploadToCloudinary(bytes: Uint8Array, publicId: string, signal?: AbortSignal) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("Cloudinary video upload is not configured; refusing to use Supabase Storage as a fallback.");
  }
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(bytes)], { type: "video/mp4" }), publicId + ".mp4");
  form.append("public_id", publicId);
  form.append("overwrite", "true");
  form.append("unique_filename", "false");
  form.append("invalidate", "true");
  form.append("tags", "zikr-generated,automated");
  const authorization = "Basic " + Buffer.from(apiKey + ":" + apiSecret).toString("base64");
  const response = await fetch("https://api.cloudinary.com/v1_1/" + encodeURIComponent(cloudName) + "/video/upload", {
    method: "POST",
    headers: { Authorization: authorization },
    body: form,
    signal: videoOperationSignal(signal, 120_000),
  });
  const payload = await response.json().catch(() => ({})) as {
    secure_url?: string;
    public_id?: string;
    bytes?: number;
    error?: { message?: string };
  };
  if (!response.ok || !payload.secure_url || payload.public_id !== publicId) {
    throw new Error(payload.error?.message || "Cloudinary MP4 upload failed (HTTP " + response.status + ").");
  }
  const delivery = new URL(payload.secure_url);
  if (delivery.protocol !== "https:" || delivery.hostname !== "res.cloudinary.com" ||
      !delivery.pathname.includes("/" + cloudName + "/video/upload/")) {
    throw new Error("Cloudinary returned an unexpected generated-video delivery URL.");
  }
  return { secureUrl: payload.secure_url, bytes: payload.bytes ?? bytes.byteLength };
}
/**
 * The hook frame of a rendered film, cropped 16:9 from the top.
 *
 * Same frame the shelf already asks Cloudinary for (1.6s, after the fade-in, while the opening line
 * is on screen) and the same crop the archive posters use, so a poster from the release looks
 * exactly like the nine that were moved there: scale to 1080 wide, then take the top 608 rows.
 * Measured against the archived poster for auto-adhkar-evening-16, this filter reproduces it at
 * SSIM 1.000; cropping ih*9/16 off a 1080x1920 master takes a square 1080x1080 instead of a 16:9
 * band and squashes it, which is a visibly different cover.
 */
async function renderHookPosterFrame(bytes: Uint8Array, signal?: AbortSignal): Promise<Uint8Array | null> {
  const dir = await mkdtemp(path.join(tmpdir(), "zikr-poster-"));
  const input = path.join(dir, "master.mp4");
  const output = path.join(dir, "poster.jpg");
  try {
    await writeFile(input, bytes);
    await execFileAsync("ffmpeg", [
      "-y",
      "-ss", String(HOOK_FRAME_POSTER_SECONDS),
      "-i", input,
      "-frames:v", "1",
      "-vf", "scale=1080:-2,crop=1080:608:0:0",
      "-q:v", "3",
      output,
    ], { maxBuffer: 8 * 1024 * 1024, signal });
    return new Uint8Array(await readFile(output));
  } catch (error) {
    console.warn("[video-worker] Could not render a poster frame for the media release:", error);
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Put one rendered film - master and poster - on the media release.
 *
 * Throws on any failure; the caller falls back to the old host rather than holding the publish.
 */
async function publishGeneratedFilmToMediaRelease(
  bytes: Uint8Array,
  publicId: string,
  signal?: AbortSignal,
): Promise<{ videoUrl: string; posterUrl: string | null; bytes: number }> {
  const token = process.env.GH_TOKEN?.trim() || process.env.GITHUB_TOKEN?.trim();
  if (!token) throw new Error("No GH_TOKEN or GITHUB_TOKEN for the media release.");
  const assetName = publicId.split("/").join("_");
  const video = await uploadMediaReleaseAsset({
    token,
    name: assetName + ".mp4",
    bytes,
    contentType: "video/mp4",
  });
  let posterUrl: string | null = null;
  const poster = await renderHookPosterFrame(bytes, signal);
  if (poster) {
    const uploaded = await uploadMediaReleaseAsset({
      token,
      name: assetName + "-poster.jpg",
      bytes: poster,
      contentType: "image/jpeg",
    });
    posterUrl = uploaded.url;
  }
  return { videoUrl: video.url, posterUrl, bytes: video.bytes };
}

function getAiAttemptsPerRunLimit() {
  const configured = Number(process.env.VIDEO_AI_ATTEMPTS_PER_RUN ?? 4);
  return Number.isFinite(configured) ? Math.max(0, Math.min(4, Math.floor(configured))) : 4;
}
let aiAttemptsUsed = 0;

/**
 * The publish slot this run is preparing, when the scheduler dispatched it for one.
 *
 * A dispatch carries the slot id so the queue row can say which publish time it was made for; without
 * it the control centre could only guess a slot's state from timestamps. A run started by anything else
 * (a manual dispatch, the backstop cron) has no slot, and an empty value is left off the body rather
 * than written as null, so the column keeps meaning "made for a slot".
 */
const PUBLISH_SLOT_ID = (process.env.PUBLISH_SLOT_ID ?? "").trim();
/**
 * A Facebook Reel stops at 90 seconds. A film longer than this still publishes to the Page, as an
 * ordinary video: the surface changes, the publication does not. It is a constant here because it is
 * a fact about the destination, and the routing reads the film's own duration against it.
 */
const FACEBOOK_REEL_MAX_SECONDS = 90;

const PUBLISH_SLOT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * The mushaf the verse gate compares against, read once per process.
 *
 * It is `public/quran/mushaf-hafs.json` - the file the reader is served - and not the database's
 * `quran_ayahs`, because a gate that compares a row to the row it was copied from measures the copy
 * rather than the verse. Read here rather than in the service module: the module is imported by the
 * Worker build, and 8 MB of mushaf has no business in that bundle.
 */
let mushafCorpusCache: MushafCorpus | null = null;
function mushafCorpus(): MushafCorpus {
  if (!mushafCorpusCache) {
    mushafCorpusCache = buildMushafCorpus(
      JSON.parse(readFileSync(path.join(process.cwd(), MUSHAF_PUBLIC_PATH), "utf8")),
    );
  }
  return mushafCorpusCache;
}

/** The hadith row a film names, for the verse gate's hadith half. */
async function hadithRowForVerseGate(id: string) {
  const rows = await supabaseServerAdminRequest<Array<{ text_ar: string | null; ref: string | null; grade_ar: string | null }>>(
    `/rest/v1/hadiths?id=eq.${encodeURIComponent(id)}&select=text_ar,ref,grade_ar&limit=1`,
    { method: "GET" },
  );
  return rows?.[0] ?? null;
}

/**
 * Which reminder texts have already become a video.
 *
 * Read rather than remembered: the pool is small, the rows are the record, and a cache would drift the
 * first time someone deleted or re-ran one. Returns an empty set on a read failure so a transient error
 * costs a possible duplicate attempt (which the content hash still refuses) instead of stopping the run.
 */
async function usedReminderTexts(): Promise<Set<string>> {
  try {
    const rows = await supabaseServerAdminRequest<Array<{ text?: string | null }>>(
      "/rest/v1/video_generation_requests?select=content->>textAr&content->>type=eq.general_reminder&limit=500",
      { method: "GET" },
    );
    return new Set((rows ?? []).map((row) => row.text).filter((text): text is string => typeof text === "string" && text.length > 0));
  } catch (error) {
    console.warn("[template-video] Could not read used reminder texts; falling back to the rotation offset:", error instanceof Error ? error.message : error);
    return new Set();
  }
}

/**
 * The corpus readers the curated resolver needs. Each reads one row by reference, so a curated entry can
 * be narrated from the corpus instead of from a copy of the text that drifts.
 */
const curatedReaders: ResolveReaders = {
  // The bundled adhkar corpus, read the same way the card text is: by category and a distinctive
  // phrase. It throws when the phrase is gone, and a throw here is a refusal with a reason, not a
  // crash - the caller names the entry and moves on.
  corpus: async (category, includes) => {
    try {
      const item = resolveAdhkarCorpusItem({ category: category as never, includes });
      return {
        text: item.text,
        sourceLabel: item.source ?? null,
        sourceUrl: item.sourceUrl ?? null,
        rowId: `${category}:${includes}`,
      };
    } catch {
      return null;
    }
  },
  hadith: async (id) => {
    const rows = await supabaseServerAdminRequest<Array<{ text_ar: string | null; ref: string | null; grade_ar: string | null }>>(
      `/rest/v1/hadiths?id=eq.${encodeURIComponent(id)}&select=text_ar,ref,grade_ar&limit=1`,
      { method: "GET" },
    );
    const row = rows?.[0];
    return row && typeof row.text_ar === "string" ? { text: row.text_ar, ref: row.ref, grade: row.grade_ar } : null;
  },
  quran: async (surah, ayah) => {
    const rows = await supabaseServerAdminRequest<Array<{ text_ar: string | null }>>(
      `/rest/v1/quran_ayahs?surah_id=eq.${surah}&ayah_number=eq.${ayah}&select=text_ar&limit=1`,
      { method: "GET" },
    );
    const row = rows?.[0];
    return row && typeof row.text_ar === "string" ? { text: row.text_ar } : null;
  },
  quranRange: async (surah, fromAyah, toAyah) => {
    const rows = await supabaseServerAdminRequest<Array<{ ayah_number: number | null; text_ar: string | null }>>(
      `/rest/v1/quran_ayahs?surah_id=eq.${surah}&ayah_number=gte.${fromAyah}&ayah_number=lte.${toAyah}&select=ayah_number,text_ar&order=ayah_number.asc`,
      { method: "GET" },
    );
    if (!Array.isArray(rows)) return null;
    const texts = rows
      .filter((row) => typeof row.text_ar === "string" && row.text_ar.trim().length > 0)
      .map((row) => (row.text_ar as string).trim());
    if (!texts.length) return null;
    return { text: texts.join(" "), ayahCount: texts.length };
  },
  dua: async (id) => {
    const rows = await supabaseServerAdminRequest<Array<{ text_ar: string | null; source_ar: string | null; slug: string | null }>>(
      `/rest/v1/duas?id=eq.${encodeURIComponent(id)}&select=text_ar,source_ar,slug&limit=1`,
      { method: "GET" },
    );
    const row = rows?.[0];
    if (!row || typeof row.text_ar !== "string") return null;
    return {
      text: row.text_ar,
      sourceUrl: row.slug ? `${siteUrl()}/dua/${row.slug}` : null,
      sourceLabel: row.source_ar,
    };
  },
};

/**
 * Turn curated entries into narratable sources by resolving each one against the corpus.
 *
 * An entry that cannot resolve is dropped and named in the log. That is deliberate: narrating a brief is
 * worse than a quiet slot, and a silent drop is worse than both because nobody can fix what nobody sees.
 */
export async function narratableCuratedSources(
  category: VideoSourceCategory | "other",
  // The readers are a parameter so the refusal below can be proven with a reader that answers
  // nothing. The default is the live set; nothing in production passes one.
  readers: ResolveReaders = curatedReaders,
) {
  const entries = listCuratedVideoSources(category);
  const usable: Array<{ id: string; title: string; text: string; sourceUrl: string; sourceLabel: string; grade?: string | null; sourceId?: string; additionalSources?: Array<{ label: string; url: string }> }> = [];
  const refused: Array<{ id: string; reasonAr: string }> = [];
  for (const entry of entries) {
    const resolved = await resolveCuratedNarration({ id: entry.id, sourceRef: entry.sourceRef, sourceUrl: entry.sourceUrl, corpus: entry.corpus }, readers);
    if (!resolved.ok) {
      // The third accepted form, and the one #705/#706 use: an entry that carries the dhikr itself
      // needs no reference. The render-time guard is what decides - it refuses a production brief by
      // name - so an inline text it accepts is the card text, and an entry with no text at all is
      // still refused with the resolver's reason.
      const inline = typeof entry.text === "string" ? entry.text.trim() : "";
      if (inline) {
        try {
          assertAdhkarCardText(inline, `curated:${entry.id}`);
        } catch (error) {
          refused.push({ id: entry.id, reasonAr: error instanceof Error ? error.message : String(error) });
          continue;
        }
        usable.push({
          id: entry.id,
          title: entry.title,
          text: inline,
          sourceUrl: entry.sourceUrl ?? "",
          sourceLabel: entry.sourceLabel ?? "",
          additionalSources: entry.additionalSources,
        });
        continue;
      }
      refused.push({ id: entry.id, reasonAr: resolved.reasonAr });
      continue;
    }
    // A resolution that returns no words is a refusal, not a candidate. The resolver already refuses
    // one; this is the second lock on the same door, because the pool is what the rotation draws from
    // and a candidate with nothing in it costs a slot before anything further down looks at it.
    const emptyRefusal = refuseEmptyResolvedSource(resolved.narration.text, entry.id);
    if (emptyRefusal) {
      refused.push(emptyRefusal);
      continue;
    }
    const resolvedText = resolved.narration.text.trim();
    // The same check the inline branch makes, for the same reason: a source that resolved to a
    // sentence about the video is not the dhikr. Scoped to adhkar because the other categories carry
    // their own body gate - a story is measured against its span, a quran body against the mushaf -
    // and this predicate knows nothing about either.
    if (category === "adhkar") {
      try {
        assertAdhkarCardText(resolvedText, `curated:${entry.id}`);
      } catch (error) {
        refused.push({ id: entry.id, reasonAr: error instanceof Error ? error.message : String(error) });
        continue;
      }
    }
    usable.push({
      id: entry.id,
      title: entry.title,
      text: resolvedText,
      sourceUrl: resolved.narration.sourceUrl,
      sourceLabel: resolved.narration.sourceLabel,
      grade: resolved.narration.grade ?? undefined,
      sourceId: resolved.narration.sourceRowId,
      additionalSources: entry.additionalSources,
    });
  }
  if (refused.length) {
    console.warn(
      `[template-video] ${refused.length} curated ${category} entr(ies) have no usable corpus reference and were refused: ` +
        refused.map((item) => `${item.id} (${item.reasonAr})`).join(" | "),
    );
  }
  return { usable, refused };
}

/**
 * Which episodes of this story actually published, read from the published rows themselves.
 *
 * A failed read throws rather than returning "nothing published": an empty answer and an unreadable one
 * look the same as a list, and the first episode must start at the span's first verse while a series
 * halfway through must not restart. Rows that carry no span are a refusal for the same reason - the record
 * says something published but not what it covered.
 */
async function publishedStoryEpisodes(curatedSourceId: string): Promise<PublishedState> {
  const rows = await supabaseServerAdminRequest<Array<{ metadata: Record<string, unknown> | null }>>(
    `/rest/v1/videos?select=metadata&published=eq.true&metadata->>curatedSourceId=eq.${encodeURIComponent(curatedSourceId)}&limit=500`,
    { method: "GET" },
  );
  const episodes = (rows ?? [])
    .map((row) => ({
      fromAyah: Number(row.metadata?.seriesSpanFrom),
      toAyah: Number(row.metadata?.seriesSpanTo),
      episode: Number.isInteger(Number(row.metadata?.seriesEpisode)) ? Number(row.metadata?.seriesEpisode) : null,
    }))
    .filter((episode) => Number.isInteger(episode.fromAyah) && Number.isInteger(episode.toAyah));
  if ((rows ?? []).length > 0 && episodes.length === 0) {
    throw new Error(
      `${rows.length} published video(s) for ${curatedSourceId} record no verse span, so the series cursor cannot be derived from them.`,
    );
  }
  return { state: "published", episodes };
}

/** The verses of a span, in mushaf order, for planning one episode. */
async function quranVersesFor(surah: number, fromAyah: number, toAyah: number): Promise<StoryVerse[]> {
  const rows = await supabaseServerAdminRequest<Array<{ ayah_number: number | null; text_ar: string | null }>>(
    `/rest/v1/quran_ayahs?surah_id=eq.${surah}&ayah_number=gte.${fromAyah}&ayah_number=lte.${toAyah}&select=ayah_number,text_ar&order=ayah_number.asc`,
    { method: "GET" },
  );
  return (rows ?? [])
    .filter((row) => Number.isInteger(row.ayah_number) && typeof row.text_ar === "string" && row.text_ar.trim().length > 0)
    .map((row) => ({ ayah: Number(row.ayah_number), text: String(row.text_ar) }));
}

/**
 * Write why a branch skipped a slot. Quiet on any screen the owner reads, loud in the record: a branch
 * that skips for a week should be a query, not a mystery discovered by noticing nothing was made.
 */
async function recordBranchSkip(input: { branch: string; automationKey: string; cause: SkipCause; reasonAr: string; refusedIds: string[]; publishSlotId?: string | null }): Promise<void> {
  const slotId = input.publishSlotId ?? (PUBLISH_SLOT_UUID.test(PUBLISH_SLOT_ID) ? PUBLISH_SLOT_ID : null);
  try {
    await supabaseServerAdminRequest("/rest/v1/video_branch_skips", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        branch: input.branch,
        automation_key: input.automationKey,
        cause: input.cause,
        reason_ar: input.reasonAr,
        refused_ids: input.refusedIds,
        ...(slotId ? { publish_slot_id: slotId } : {}),
      }),
    });
  } catch (error) {
    console.warn("[template-video] Could not record the skipped branch:", error instanceof Error ? error.message : error);
  }
}

function publishSlotStamp(): { publish_slot_id?: string } {
  return PUBLISH_SLOT_UUID.test(PUBLISH_SLOT_ID) ? { publish_slot_id: PUBLISH_SLOT_ID } : {};
}

/** The publish slot a Cairo minute belongs to, resolved once per run. */
const publishSlotIdByMinute = new Map<number, string | null>();

async function resolvePublishSlotIdForMinute(minuteOfDay: number): Promise<string | null> {
  if (publishSlotIdByMinute.has(minuteOfDay)) return publishSlotIdByMinute.get(minuteOfDay) ?? null;
  try {
    const rows = await supabaseServerAdminRequest<Array<{ id: string }>>(
      `/rest/v1/video_publish_slots?minute_of_day=eq.${minuteOfDay}&select=id&limit=1`,
    );
    const id = rows?.[0]?.id ?? null;
    publishSlotIdByMinute.set(minuteOfDay, id);
    return id;
  } catch (error) {
    console.warn(
      "[template-video] Could not resolve the publish slot for minute " + minuteOfDay + ":",
      error instanceof Error ? error.message : error,
    );
    publishSlotIdByMinute.set(minuteOfDay, null);
    return null;
  }
}

/**
 * The publish slot the rows of this run are being made for.
 *
 * The scheduler hands over PUBLISH_SLOT_ID when it dispatches, but the four cron windows do not, and
 * those are what run today. A row with no publish_slot_id is invisible on the control centre's slot
 * cards, which read their rows through that foreign key: four films a day were being made while all
 * four cards said no row existed for the time. When the id is not handed over it is resolved from the
 * Cairo minute the row is scheduled to publish at, so the card describes the slot the row is for.
 */
async function publishSlotStampFor(minuteOfDay: number | null): Promise<{ publish_slot_id?: string }> {
  if (PUBLISH_SLOT_UUID.test(PUBLISH_SLOT_ID)) return { publish_slot_id: PUBLISH_SLOT_ID };
  if (minuteOfDay === null || !Number.isInteger(minuteOfDay)) return {};
  const id = await resolvePublishSlotIdForMinute(minuteOfDay);
  return id ? { publish_slot_id: id } : {};
}

/**
 * The slot a scheduler dispatch named, and the minute it publishes at.
 *
 * A dispatch used to be a label and nothing more: PUBLISH_SLOT_ID was stamped on every row the run
 * made, while the publish minute still came from the programme's own four minutes. A dispatch for a
 * 14:00 slot therefore seeded films at 08:00, 06:30 and 20:00, stamped all of them as that slot, and
 * then the scheduler's reconcile check saw rows for the slot and treated it as covered - a wrong film
 * at a wrong time, hidden behind a guard that said the slot was done.
 *
 * So the dispatch now decides the minute, and the batch is one film for that minute (see `budget`).
 * A slot id that does not resolve to a row is not a reason to fail the run: it falls back to the
 * programme's minute and says so, which is the behaviour before this existed.
 */
async function loadDispatchedSlot(): Promise<{ id: string; minuteOfDay: number } | null> {
  if (!PUBLISH_SLOT_UUID.test(PUBLISH_SLOT_ID)) return null;
  try {
    const rows = await supabaseServerAdminRequest<Array<{ minute_of_day: number | null }>>(
      `/rest/v1/video_publish_slots?id=eq.${encodeURIComponent(PUBLISH_SLOT_ID)}&select=minute_of_day&limit=1`,
    );
    const minute = rows?.[0]?.minute_of_day;
    if (typeof minute !== "number" || !Number.isInteger(minute) || minute < 0 || minute > 1439) {
      console.warn(
        `[video-worker] PUBLISH_SLOT_ID ${PUBLISH_SLOT_ID} did not resolve to a publish minute; the run keeps the programme's minute.`,
      );
      return null;
    }
    return { id: PUBLISH_SLOT_ID, minuteOfDay: minute };
  } catch (error) {
    console.warn(
      "[video-worker] Could not read the dispatched publish slot; the run keeps the programme's minute:",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

/** The rows already carrying one slot stamp, for the line that says which one covers it. */
async function requestsCoveringSlot(slotId: string): Promise<SlotCoveringRow[]> {
  try {
    const rows = await supabaseServerAdminRequest<SlotCoveringRow[]>(
      `/rest/v1/video_generation_requests?publish_slot_id=eq.${encodeURIComponent(slotId)}&select=id,status,created_at&order=created_at.desc&limit=5`,
    );
    return rows ?? [];
  } catch (error) {
    console.warn(
      "[video-worker] Could not read the rows already carrying this slot:",
      error instanceof Error ? error.message : error,
    );
  return [];
  }
}

function videoRetryDelayMinutes(attempt: number, requestId: string) {
  const seed = [...requestId].reduce((sum, character) => sum + character.charCodeAt(0), 0);
  return Math.min(240, 2 ** Math.min(Math.max(0, attempt - 1), 7) * 5 + (seed % 7));
}

/**
 * Joins the recitation files of a verse span into one narration track, in order, without
 * re-encoding. A span is whole ayahs of one reciter, so a stream copy is lossless and keeps
 * the reciter's own timing; nothing is padded, slowed or looped to reach a length. The join
 * carries each file's own encoder padding, which reads as the natural pause between two
 * ayahs; the mp3 muxer warns about the timestamps it rebuilds and the output length is the
 * sum of the parts (measured: 3.0s + 4.0s -> 7.03s).
 */
export async function concatAudioFiles(parts: string[], outPath: string, signal?: AbortSignal) {
  if (parts.length === 0) throw new Error("A verse span needs at least one recitation file.");
  if (parts.length === 1) {
    await execFileAsync("ffmpeg", ["-y", "-i", parts[0], "-c", "copy", outPath], { signal });
    return outPath;
  }
  const listPath = outPath + ".concat.txt";
  await writeFile(listPath, parts.map((part) => "file '" + part.replace(/'/g, "'\\''") + "'").join("\n") + "\n", "utf8");
  await execFileAsync(
    "ffmpeg",
    ["-y", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", outPath],
    { maxBuffer: 8 * 1024 * 1024, signal },
  );
  await rm(listPath, { force: true });
  return outPath;
}

/**
 * Keeps a generated scene instead of dropping it with the render that paid for it.
 *
 * The clip is uploaded once, hashed, and written to the clip library with the register and
 * topic it was made in, so the composer can prefer a scene that already exists. This is
 * best-effort by design: a library write must never fail a render that has already succeeded,
 * so every failure here is logged and swallowed.
 */
async function captureGeneratedScene(input: {
  bytes: Uint8Array;
  clipPath: string;
  request: GeneratedRequest;
  title: string;
  /** The theme the request asked for. It is the scene's tag; nothing is inferred from pixels. */
  visualTheme?: string;
  planScene?: string;
  signal?: AbortSignal;
}) {
  try {
    const media = await probeMedia(input.clipPath, videoOperationSignal(input.signal, 30_000));
    const stream = media.streams?.find((entry) => entry.codec_type === "video");
    const width = Number(stream?.width ?? 0);
    const height = Number(stream?.height ?? 0);
    const durationSeconds = Number(media.format?.duration ?? 0);
    const record = buildGeneratedSceneRecord({
      category: input.request.category,
      audience: input.request.content?.audience,
      bytes: input.bytes,
      width,
      height,
      durationSeconds,
      requestId: input.request.id,
      visualTheme: input.visualTheme,
      planScene: input.planScene,
      title: input.title,
    });
    if (!record) {
      console.warn("[video-worker] Scene capture skipped: the clip did not meet the library shape, or the request carried no theme to tag it with.");
      return;
    }
    const uploaded = await storeGeneratedVideo(input.bytes, "scene-" + record.topic + "-" + record.content_hash.slice(0, 12), input.signal);
    // The hash is the identity: the same scene regenerated twice stays one row.
    await supabaseServerAdminRequest("/rest/v1/video_clip_library?on_conflict=content_hash", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify({
        ...record,
        video_url: uploaded.secureUrl,
        cloudinary_public_id: uploaded.publicId,
        rights_reviewed_at: new Date().toISOString(),
      }),
    });
    input.request.content = {
      ...(input.request.content ?? {}),
      sceneCapture: {
        outcome: "stored",
        topic: record.topic,
        mood: record.mood,
        public_id: uploaded.publicId,
        at: new Date().toISOString(),
      },
    };
    console.log("[video-worker] Scene captured: " + record.topic + "/" + record.mood + " (" + record.duration_seconds + "s)");
  } catch (error) {
    // Still not fatal - a render that succeeded must not be failed by the shelf - but no longer silent:
    // the reason lands on the request row, where the queue shows it instead of only the job log.
    const reason = error instanceof Error ? error.message : String(error);
    input.request.content = {
      ...(input.request.content ?? {}),
      sceneCapture: { outcome: "failed", reason: reason.slice(0, 300), at: new Date().toISOString() },
    };
    console.warn("[video-worker] Scene capture failed: " + reason);
  }
}

function getArabicTtsPython() {
  return process.env.ARABIC_TTS_PYTHON?.trim() || "python3";
}

/**
 * The operator's saved audio defaults, read once per process. Invalid JSON or a row the
 * parser rejects falls back to the code defaults rather than failing a run.
 */
let videoAudioDefaultsCache: ReturnType<typeof parseVideoAudioDefaults> | undefined;
function videoAudioDefaults() {
  if (videoAudioDefaultsCache !== undefined) return videoAudioDefaultsCache;
  videoAudioDefaultsCache = null;
  if (process.env.VIDEO_AUDIO_DEFAULTS) {
    try {
      videoAudioDefaultsCache = parseVideoAudioDefaults(JSON.parse(process.env.VIDEO_AUDIO_DEFAULTS));
    } catch {
      console.warn("[video-worker] VIDEO_AUDIO_DEFAULTS is not valid JSON; the code defaults are used.");
    }
  }
  return videoAudioDefaultsCache;
}

/**
 * The reciter the quran slot may film with.
 *
 * The admin can still pin a reciter in the audio defaults and the setting is still honoured - but
 * only inside the one source the rights record allows. A pinned CDN reciter is refused out loud
 * rather than silently ignored, and rather than reaching a row that would name a reciter whose
 * audio is not what plays.
 */
function bundledQuranReciterForRender(): QuranVideoReciter {
  const pinned = videoAudioDefaultReciterCode(videoAudioDefaults());
  if (pinned) {
    const candidate = resolveQuranVideoReciter(pinned);
    if (candidate.source === "wikimedia-commons-bundled") return candidate;
    console.warn(
      `[video-worker] pinned quran reciter "${pinned}" is not the bundled CC0 recitation; the quran slot films ${BUNDLED_QURAN_RECITER.code}.`,
    );
  }
  return resolveQuranVideoReciter(BUNDLED_QURAN_RECITER.code);
}


function narrationProfileForRequest(request: GeneratedRequest) {
  const configured = typeof request.content?.voiceProfile === "string"
    ? request.content.voiceProfile
    : undefined;
  const isLaylRequest =
    request.content?.programId === LAYL_PROGRAM_ID ||
    request.content?.workflow === "layl-program" ||
    configured === LAYL_VOICE_PROFILE;
  const isHadyRequest = request.content?.workflow === "hady-program";

  // Precedence: the request's own voice, then the operator's saved default for this
  // category, then the code default the policy picks. A default never overwrites a
  // deliberate choice, and the saved value was validated against this same policy.
  const savedDefault = isLaylRequest || isHadyRequest
    ? undefined
    : videoAudioDefaultVoice(videoAudioDefaults(), request.category);
  return selectVideoVoiceProfile({
    category: isLaylRequest || isHadyRequest ? "story" : request.category,
    audience: isLaylRequest || isHadyRequest ? "general" : request.content?.audience,
    requestedProfileId: isLaylRequest
      ? LAYL_VOICE_PROFILE
      : isHadyRequest
        ? configured ?? "documentary_male_msa"
        : configured ?? savedDefault,
  });
}

function resolveKidsProductionManifest(request: GeneratedRequest): KidsVideoProductionManifest | null {
  const content = request.content ?? {};
  if (content.audience !== "kids" || content.sourceType !== "original_kids_fiction") return null;

  const sequence = Number(content.factorySequence);
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new Error("Kids video request is missing its canonical factory sequence.");
  }
  const requestTexts = [content.textAr, content.text, content.script]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0);
  const normalize = (value: string) => value.normalize("NFC").replace(/\\s+/gu, " ").trim();
  const requestText = requestTexts[0] ?? "";
  const episode = [
    buildKidsSeriesEpisode(sequence),
    buildKidsSeriesEpisode(sequence, "legacy_msa"),
  ].find((candidate) => candidate.sourceId === content.sourceId && normalize(candidate.text) === normalize(requestText));
  if (!episode || requestTexts.some((value) => normalize(value) !== normalize(episode.text))) {
    throw new Error("Kids video request does not match either canonical Egyptian or legacy episode text.");
  }

  const canonicalCheck = validateCanonicalKidsEpisodeSnapshot({
    factorySequence: sequence,
    sourceId: content.sourceId,
    text: requestText,
    seriesId: content.seriesId,
    seasonNumber: content.seasonNumber,
    episodeNumber: content.episodeNumber,
    learningObjective: content.learningObjective,
  });
  if (!canonicalCheck.ok) {
    throw new Error("Kids video request does not match its canonical episode: " + canonicalCheck.errors.join(" | "));
  }

  const storedManifest = content.kidsProductionManifest;
  if (storedManifest == null) {
    const generated = buildKidsVideoProductionManifest(episode, sequence);
    const validation = validateKidsVideoProductionManifest(generated, episode, sequence);
    if (!validation.ok) {
      throw new Error("New Kids production manifest failed validation: " + validation.errors.join(" | "));
    }
    content.kidsProductionManifest = generated;
    content.kidsProductionManifestSha256 = generated.manifestSha256;
    return generated;
  }

  const validation = validateKidsVideoProductionManifest(storedManifest, episode, sequence);
  if (!validation.ok) {
    throw new Error("Stored Kids production manifest is stale or invalid: " + validation.errors.join(" | "));
  }
  const manifest = storedManifest as KidsVideoProductionManifest;
  if (content.kidsProductionManifestSha256 !== manifest.manifestSha256) {
    throw new Error("Kids production manifest fingerprint does not match the request metadata.");
  }
  return manifest;
}

type QuranRow = {
  surah_id: number;
  ayah_number: number;
  text_ar: string;
  text_uthmani: string | null;
};

type HadithRow = {
  id: string;
  book_id?: string | null;
  hadith_number: string | null;
  text_ar: string;
  grade_ar: string | null;
  /**
   * A human label ("صحيح مسلم — hadith-api (عن sunnah.com)") in every one of the 36,370 published rows,
   * never a path. It is safe to show and unsafe to build a URL from: https://sunnah.com/<ref> resolves to
   * nothing, and on a site whose promise is that the hadith are sourced, a citation that does not resolve
   * is worse than no citation. Build links from book_id and hadith_number instead.
   */
  ref: string | null;
};

type DuaRow = {
  id: string;
  slug: string;
  title_ar: string;
  text_ar: string;
  occasion_ar: string | null;
  source_ar: string | null;
};

type ExistingRow = { id: string; status: string; automation_key: string | null };
type SocialQueueRow = {
  id: string;
  status: string;
  target_platforms: string[] | null;
  metadata: Record<string, unknown> | null;
  updated_at: string | null;
  /** The master this row will publish. Compared with the request's, because they drifted once and it cost a slot. */
  video_url?: string | null;
};
export type GeneratedRequest = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  content: Record<string, unknown>;
  status: string;
  created_at?: string | null;
  automation_key: string | null;
  error_message?: string | null;
  error_details?: string | null;
  video_url?: string | null;
  generation_attempts?: number | null;
  next_retry_at?: string | null;
  updated_at?: string | null;
  duration?: number | null;
  source_hash?: string | null;
  content_hash?: string | null;
  template_version?: string | null;
  scene?: string | null;
  render_duration_ms?: number | null;
};

type TemplateSelectionCatalog = {
  candidates: VideoTemplateCandidateInput[];
  usage: VideoTemplateUsage[];
};

async function loadTemplateSelectionCatalog(now: Date): Promise<TemplateSelectionCatalog> {
  const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const [templates, versions, recentRequests] = await Promise.all([
    supabaseServerAdminRequest<Array<{
      id: string;
      slug: string;
      audience: string;
    }>>(
      "/rest/v1/video_templates?select=id,slug,audience&order=slug.asc&limit=500",
    ),
    supabaseServerAdminRequest<Array<{
      id: string;
      template_id: string;
      version: number;
      config: unknown;
    }>>(
      "/rest/v1/video_template_versions?status=eq.active&select=id,template_id,version,config&order=template_id.asc&limit=1000",
    ),
    supabaseServerAdminRequest<Array<{
      category: string;
      content: unknown;
    }>>(
      "/rest/v1/video_generation_requests?created_at=gte." +
        encodeURIComponent(cutoff) +
        "&select=category,content&order=created_at.desc&limit=1000",
    ),
  ]);

  if ((templates ?? []).length >= 500 || (versions ?? []).length >= 1000) {
    throw new Error("Template Studio catalogue exceeded its bounded read limit; refusing to create unpinned automated requests.");
  }
  if ((recentRequests ?? []).length >= 1000) {
    throw new Error("Template usage history exceeded 1,000 rows; refusing to select a template from truncated balancing data.");
  }

  const templateById = new Map((templates ?? []).map((template) => [template.id, template]));
  const candidates: VideoTemplateCandidateInput[] = [];
  for (const version of versions ?? []) {
    const template = templateById.get(version.template_id);
    if (!template || (template.audience !== "general" && template.audience !== "kids")) continue;
    candidates.push({
      templateId: template.id,
      slug: template.slug,
      audience: template.audience,
      versionId: version.id,
      version: version.version,
      config: version.config,
    });
  }
  if (!candidates.length) {
    throw new Error("No active, audience-valid Template Studio versions are available; refusing to create unpinned automated video requests.");
  }

  const templateIdBySlug = new Map(candidates.map((candidate) => [candidate.slug, candidate.templateId]));
  const activeTemplateIds = new Set(candidates.map((candidate) => candidate.templateId));
  const usage: VideoTemplateUsage[] = [];
  for (const row of recentRequests ?? []) {
    const value = row.content;
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const requestContent = value as Record<string, unknown>;
    if (requestContent.templateBindingMode === "specialized") continue;
    const explicitId = typeof requestContent.templateId === "string" ? requestContent.templateId : "";
    const slug = typeof requestContent.templateSlug === "string" ? requestContent.templateSlug : "";
    const templateId = activeTemplateIds.has(explicitId) ? explicitId : (templateIdBySlug.get(slug) ?? "");
    if (!templateId) continue;
    usage.push({
      templateId,
      category: typeof row.category === "string" ? row.category : "other",
    });
  }

  return { candidates, usage };
}

function bindAutomatedVideoContent(
  catalog: TemplateSelectionCatalog,
  content: Record<string, unknown>,
  category: string,
  automationKey: string,
  preferredTemplateSlug: string | null = null,
): Record<string, unknown> {
  const audience = content.audience === "kids" ? "kids" : "general";
  const assetTopic = resolveVideoAssetTopic({
    category,
    audience,
    contentType: content.type,
    sourceType: content.sourceType,
    aiMode: content.aiMode,
  });
  const selection = selectAutomatedVideoTemplate({
    candidates: catalog.candidates,
    usage: catalog.usage,
    audience,
    category,
    automationKey,
    assetTopic,
    preferredTemplateSlug,
  });
  if (!selection) {
    throw new Error("No active Template Studio version matches category " + category + " and audience " + audience + ".");
  }

  const boundContent = applyAutomatedVideoTemplateBinding(content, selection);
  catalog.usage.push({ templateId: selection.templateId, category });
  return boundContent;
}

type AiVideoPlan = {
  reflection: string;
  socialCaption: string;
  scene: VideoScene;
  motion: "fade" | "slow";
};

const DEFAULT_AI_VIDEO_PLAN: AiVideoPlan = {
  reflection: "",
  socialCaption: "",
  scene: "calm",
  motion: "slow",
};

function siteUrl() {
  // Reader-visible origin for captions, overlays and CTA links. The canonical
  // public host wins: a stale NEXT_PUBLIC_SITE_URL in CI published links to the
  // retired Vercel host on every video (owner report 88081601), so drift is
  // reported instead of silently shipped.
  const configured = (getServerEnv().NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  const canonical = canonicalPublicOrigin();
  if (configured && configured !== canonical) {
    console.warn("[video-worker] NEXT_PUBLIC_SITE_URL names " + configured + "; publishing the canonical origin " + canonical + " instead.");
  }
  return canonical;
}

type BoundTemplateVersion = {
  label: string;
  config: NonNullable<ReturnType<typeof parseVideoTemplateConfig>>;
  audience: VideoTemplateAudience;
};

async function bindTemplateVersion(request: GeneratedRequest): Promise<BoundTemplateVersion | null> {
  const versionId = request.content?.templateVersionId;
  if (typeof versionId !== "string" || !versionId.trim()) return null;

  const preview = request.content.templatePreview === true;
  if (preview && request.content.skipSocialPublish !== true) {
    throw new Error("Template previews must remain excluded from public social publishing.");
  }

  const versions = await supabaseServerAdminRequest<Array<{
    id: string; template_id: string; version: number; config: unknown; status: string;
  }>>(
    `/rest/v1/video_template_versions?id=eq.${encodeURIComponent(versionId)}&select=id,template_id,version,config,status&limit=1`,
  );
  const version = versions?.[0];
  if (!version) throw new Error("Pinned video template version was not found.");
  if (!preview && version.status !== "active" && version.status !== "retired") {
    throw new Error("Video generation can only use an active or previously pinned approved template version.");
  }

  const templates = await supabaseServerAdminRequest<Array<{
    id: string; slug: string; audience: VideoTemplateAudience;
  }>>(
    `/rest/v1/video_templates?id=eq.${encodeURIComponent(version.template_id)}&select=id,slug,audience&limit=1`,
  );
  const template = templates?.[0];
  if (!template) throw new Error("Pinned video template definition was not found.");

  const config = parseVideoTemplateConfig(version.config);
  if (!config || !isVideoTemplateAssetAllowedForAudience(config.assetKey, template.audience)) {
    throw new Error("Pinned video template configuration failed renderer validation.");
  }

  const label = versionedTemplateLabel(template.slug, version.version);
  const requestedLabel = request.content.templateVersion;
  const templateIdentity = `${template.slug}@${version.version}`;
  if (
    typeof requestedLabel === "string" &&
    requestedLabel.trim() &&
    requestedLabel !== templateIdentity &&
    !requestedLabel.startsWith(templateIdentity + "+renderer:")
  ) {
    throw new Error("Pinned template version label does not match the immutable database version.");
  }

  request.content = {
    ...request.content,
    templateVersion: label,
    templateAssetKey: config.assetKey,
    templateAudience: template.audience,
    templateMotion: config.motion,
    templateConfigSnapshot: config,
    videoFormat: config.defaultFormat,
    resolution: config.defaultFormat === "vertical" ? "1080x1920" : "1920x1080",
  };

  return { label, config, audience: template.audience };
}

function backgroundAsset(scene: AiVideoPlan["scene"], content?: Record<string, unknown>) {
  const audience: VideoTemplateAudience = content?.audience === "kids" ? "kids" : "general";
  if (content?.workflow === "hady-program" && content.hadyShowId === HADY_SHOW.id) {
    const requested = typeof content.visualBackground === "string" ? content.visualBackground : "";
    const approved = new Set(Object.values(SHOW_TOPIC_BACKGROUNDS).flatMap((entry) => [entry.primary, ...entry.alternates]));
    if (approved.has(requested as never)) return "public/video/templates/" + requested + ".svg";
    return "public/video/templates/calm.svg";
  }
  if (content?.workflow === "layl-program" && content.programId === LAYL_PROGRAM_ID) {
    const episodeBackground = typeof content.visualBackground === "string" ? content.visualBackground : "";
    if (episodeBackground && isVideoTemplateAssetAllowedForAudience(episodeBackground as VideoTemplateAsset, audience)) {
      const episodeAssetPath = videoTemplateAssetPath(episodeBackground as VideoTemplateAsset, audience);
      if (episodeAssetPath) return episodeAssetPath;
    }
    return "public/video/templates/night.svg";
  }
  const pinnedConfig = parseVideoTemplateConfig(content?.templateConfigSnapshot);
  const pinnedAudience: VideoTemplateAudience | null =
    content?.templateAudience === "kids" ? "kids" :
    content?.templateAudience === "general" ? "general" : null;
  if (pinnedConfig && pinnedAudience && isVideoTemplateAssetAllowedForAudience(pinnedConfig.assetKey, pinnedAudience)) {
    const assetPath = videoTemplateAssetPath(pinnedConfig.assetKey, pinnedAudience);
    if (assetPath) return assetPath;
  }
  const requestedTheme = typeof content?.visualTheme === "string" ? content.visualTheme : "";
  if (requestedTheme && isVideoTemplateAssetAllowedForAudience(requestedTheme as VideoTemplateAsset, audience)) {
    const assetPath = videoTemplateAssetPath(requestedTheme as VideoTemplateAsset, audience);
    if (assetPath) return assetPath;
  }
  const legacySceneAssets: Record<AiVideoPlan["scene"], VideoTemplateAsset> = {
    calm: "calm", dawn: "dawn", night: "night", gold: "gold",
    emerald: "emerald", paper: "paper", rose: "rose",
  };
  const fallbackAsset = legacySceneAssets[scene] ?? "calm";
  const fallbackPath = videoTemplateAssetPath(fallbackAsset, audience);
  return fallbackPath ?? "public/video/templates/calm.svg";
}

async function renderBackground(temp: string, scene: AiVideoPlan["scene"], width: number, height: number, content?: Record<string, unknown>, signal?: AbortSignal) {
  const source = path.join(process.cwd(), backgroundAsset(scene, content));
  const output = path.join(temp, "background.png");
  await execFileAsync("rsvg-convert", ["-w", String(width), "-h", String(height), source, "-o", output], { maxBuffer: 2 * 1024 * 1024, signal });
  if (content?.workflow === "hady-program" && content.hadyShowId === HADY_SHOW.id) {
    const closedSource = path.join(process.cwd(), HADY_SHOW.host.artwork.closed);
    const openSource = path.join(process.cwd(), HADY_SHOW.host.artwork.open);
    const closedOutput = path.join(temp, "hady-mouth-closed.png");
    const openOutput = path.join(temp, "hady-mouth-open.png");
    const animatedOutput = path.join(temp, "hady-host-loop.mp4");
    await Promise.all([
      execFileAsync("rsvg-convert", ["-w", String(width), "-h", String(height), closedSource, "-o", closedOutput], { maxBuffer: 2 * 1024 * 1024, signal }),
      execFileAsync("rsvg-convert", ["-w", String(width), "-h", String(height), openSource, "-o", openOutput], { maxBuffer: 2 * 1024 * 1024, signal }),
    ]);
    const duration = Math.max(105, Math.min(135, Number(content.maxDurationSeconds) || 120));
    await execFileAsync("ffmpeg", [
      "-y",
      "-loop", "1", "-framerate", "30", "-i", output,
      "-loop", "1", "-framerate", "30", "-i", closedOutput,
      "-loop", "1", "-framerate", "30", "-i", openOutput,
      "-filter_complex", "[0:v][1:v]overlay=0:0:format=auto[closed];[closed][2:v]overlay=0:0:format=auto:enable='lt(mod(t,0.36),0.18)'[v]",
      "-map", "[v]", "-t", String(duration), "-r", "30",
      "-an", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-pix_fmt", "yuv420p",
      animatedOutput,
    ], { maxBuffer: 8 * 1024 * 1024, signal });
    return animatedOutput;
  }
  if (content?.workflow === "layl-program" && content.programId === LAYL_PROGRAM_ID) {
    const characterSource = path.join(process.cwd(), "public/video/templates/layl-character.svg");
    const characterOutput = path.join(temp, "layl-character.png");
    const composedOutput = path.join(temp, "layl-composed-background.png");
    await execFileAsync("rsvg-convert", ["-w", String(width), "-h", String(height), characterSource, "-o", characterOutput], { maxBuffer: 2 * 1024 * 1024, signal });
    await execFileAsync("ffmpeg", [
      "-y", "-i", output, "-i", characterOutput,
      "-filter_complex", "[0:v][1:v]overlay=0:0:format=auto",
      "-frames:v", "1", "-update", "1", composedOutput,
    ], { maxBuffer: 8 * 1024 * 1024, signal });
    return composedOutput;
  }
  return output;
}


/**
 * The background store, read once per process.
 *
 * It is a file rather than a table because it has to be reviewable: every plate in it carries its measured
 * motion score and the licence line its provenance supports, and a plate that does not move is refused by
 * the rule rather than by whoever happens to look.
 */
let backgroundStoreCache: BackgroundStore | null = null;
/** The family the previous film drew from, so two films in a row cannot repeat a style. */
let lastBackgroundFamily: string | null = null;
function loadBackgroundStore(): BackgroundStore {
  if (backgroundStoreCache) return backgroundStoreCache;
  const raw = readFileSync(path.join(process.cwd(), "src/features/videos/data/background-store.json"), "utf8");
  backgroundStoreCache = JSON.parse(raw) as BackgroundStore;
  return backgroundStoreCache;
}

/** The store's topic for a request: the category, except that a kids audience wins. */
function backgroundTopicFor(request: GeneratedRequest): string {
  if (request.content?.audience === "kids") return "kids";
  return String(request.category ?? "general");
}

/** The studio types a request can name, which are the slugs studio_type_settings is keyed by. */
const STUDIO_TYPE_SLUGS = new Set(["quran", "khatmah", "adhkar", "dua", "hadith", "story", "promo", "advice"]);

/** The studio type this request belongs to, or null when it names none. Null changes nothing. */
function studioTypeForRequest(request: GeneratedRequest): string | null {
  if (request.content?.audience === "kids") return null;
  const category = String(request.category ?? "").trim();
  return STUDIO_TYPE_SLUGS.has(category) ? category : null;
}

/**
 * The background family each video type asks for, read once per run.
 *
 * studio_type_settings is the row the types screen writes. A family set there wins when it is eligible for
 * the film's topic; a family that is not eligible falls back to the rotation and pickFilmSequence records
 * why. A failed read is an empty map and never a throw: a settings row that cannot be read must not stop a
 * film that would otherwise be made.
 */
let typeBackgroundFamilies: Map<string, string> | null = null;

/**
 * The template slug each video type asks for, read once per run, and the slug for one request's type.
 *
 * Same contract as the background families: a failed read is an empty map and never a throw, and null
 * means "no setting", which is the behaviour this worker had before the types screen existed.
 */
let typeTemplateSlugs: Map<string, string> | null = null;

async function loadTypeTemplateSlugs(): Promise<Map<string, string>> {
  if (typeTemplateSlugs) return typeTemplateSlugs;
  try {
    const rows = await supabaseServerAdminRequest<Array<{ type_slug: string; template_slug: string | null }>>(
      "/rest/v1/studio_type_settings?select=type_slug,template_slug",
    );
    const map = new Map<string, string>();
    for (const row of rows ?? []) {
      if (row.template_slug) map.set(row.type_slug, row.template_slug);
    }
    typeTemplateSlugs = map;
    if (map.size > 0) {
      console.log(
        "[video-worker] type templates: " +
          [...map.entries()].map(([type, slug]) => `${type}=${slug}`).join(", "),
      );
    }
  } catch (error) {
    console.log(
      "[video-worker] type templates unreadable, the ranking decides: " +
        (error instanceof Error ? error.message : String(error)),
    );
    typeTemplateSlugs = new Map();
  }
  return typeTemplateSlugs;
}

/** The template slug the request's own type names, or null when it names none. */
async function typeTemplateSlugFor(category: string, content: Record<string, unknown>): Promise<string | null> {
  if (content.audience === "kids") return null;
  const type = STUDIO_TYPE_SLUGS.has(category.trim()) ? category.trim() : null;
  if (!type) return null;
  return (await loadTypeTemplateSlugs()).get(type) ?? null;
}

async function loadTypeBackgroundFamilies(): Promise<Map<string, string>> {
  if (typeBackgroundFamilies) return typeBackgroundFamilies;
  try {
    const rows = await supabaseServerAdminRequest<Array<{ type_slug: string; background_family: string | null }>>(
      "/rest/v1/studio_type_settings?select=type_slug,background_family",
    );
    const map = new Map<string, string>();
    for (const row of rows ?? []) {
      if (row.background_family) map.set(row.type_slug, row.background_family);
    }
    typeBackgroundFamilies = map;
    if (map.size > 0) {
      console.log(
        "[video-worker] type background families: " +
          [...map.entries()].map(([type, family]) => `${type}=${family}`).join(", "),
      );
    }
  } catch (error) {
    console.log(
      "[video-worker] type background families unreadable, the rotation decides: " +
        (error instanceof Error ? error.message : String(error)),
    );
    typeBackgroundFamilies = new Map();
  }
  return typeBackgroundFamilies;
}

/**
 * The background of a full-frame film: three or four plates crossfading, so the drift has something to
 * travel across for the whole film instead of running out of picture after ten seconds.
 *
 * The plates are joined with a one-second crossfade each and the result is looped by the caller's own
 * `-stream_loop -1`, so the film's length does not have to match the sequence's.
 */
export async function renderSequenceBackground(
  temp: string,
  platePaths: readonly string[],
  width: number,
  height: number,
  signal?: AbortSignal,
): Promise<string> {
  if (platePaths.length < 2) throw new Error("A background sequence needs at least two plates.");
  const perPlate = 8;
  const fade = 1;
  const args: string[] = ["-y", "-loglevel", "error"];
  for (const platePath of platePaths) {
    args.push("-loop", "1", "-t", String(perPlate), "-i", platePath);
  }
  const chain: string[] = [];
  platePaths.forEach((_, index) => {
    chain.push(`[${index}:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=30[v${index}]`);
  });
  let last = "v0";
  for (let index = 1; index < platePaths.length; index += 1) {
    const offset = index * (perPlate - fade);
    chain.push(`[${last}][v${index}]xfade=transition=fade:duration=${fade}:offset=${offset}[x${index}]`);
    last = `x${index}`;
  }
  chain.push(`[${last}]format=yuv420p[out]`);
  const output = path.join(temp, "sequence-background.mp4");
  args.push("-filter_complex", chain.join(";"), "-map", "[out]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-r", "30", output);
  await execFileAsync("ffmpeg", args, { maxBuffer: 32 * 1024 * 1024, signal });
  return output;
}

async function renderStoryboardBackground(
  temp: string,
  storyboard: VideoStoryboard,
  width: number,
  height: number,
  signal?: AbortSignal,
): Promise<string> {
  if (storyboard.scenes.length < 2 || storyboard.scenes.length > 6) {
    throw new Error("Storyboard renderer accepts between two and six visual scenes.");
  }
  const scenePaths: string[] = [];
  for (const scene of storyboard.scenes) {
    throwIfVideoLeaseAborted(signal);
    const relativeAssetPath = videoTemplateAssetPath(scene.assetKey, storyboard.audience);
    if (!relativeAssetPath) {
      throw new Error("Storyboard scene asset is not approved for the requested audience: " + scene.assetKey);
    }
    const source = path.join(process.cwd(), relativeAssetPath);
    const output = path.join(temp, "storyboard-scene-" + String(scene.index + 1) + ".png");
    await execFileAsync(
      "rsvg-convert",
      ["-w", String(width), "-h", String(height), source, "-o", output],
      { maxBuffer: 2 * 1024 * 1024, signal },
    );
    if (scene.characterCues?.length) {
      const characterSvgPath = path.join(temp, "kids-character-scene-" + String(scene.index + 1) + ".svg");
      const characterPngPath = path.join(temp, "kids-character-scene-" + String(scene.index + 1) + ".png");
      const composedScenePath = path.join(temp, "storyboard-scene-composed-" + String(scene.index + 1) + ".png");
      await writeFile(characterSvgPath, buildKidsCharacterSceneSvg(scene.characterCues), "utf8");
      await execFileAsync(
        "rsvg-convert",
        ["-w", String(width), "-h", String(height), characterSvgPath, "-o", characterPngPath],
        { maxBuffer: 2 * 1024 * 1024, signal },
      );
      await execFileAsync("ffmpeg", [
        "-y", "-i", output, "-i", characterPngPath,
        "-filter_complex", "[0:v][1:v]overlay=0:0:format=auto",
        "-frames:v", "1", "-update", "1", composedScenePath,
      ], { maxBuffer: 8 * 1024 * 1024, signal });
      scenePaths.push(composedScenePath);
    } else {
      scenePaths.push(output);
    }
  }

  const outputPath = path.join(temp, "storyboard-background.mp4");
  const filterGraph = buildVideoStoryboardFilterGraph(storyboard, width, height);
  const args = [
    "-y",
    ...scenePaths.flatMap((scenePath) => ["-loop", "1", "-framerate", "30", "-i", scenePath]),
    "-filter_complex", filterGraph,
    "-map", "[storyboard_v]",
    "-t", storyboard.totalDurationSeconds.toFixed(3),
    "-an",
    "-c:v", "libx264",
    "-preset", "ultrafast",
    "-crf", "24",
    "-pix_fmt", "yuv420p",
    "-r", "30",
    "-movflags", "+faststart",
    outputPath,
  ];
  await execFileAsync("ffmpeg", args, { maxBuffer: 8 * 1024 * 1024, signal });
  throwIfVideoLeaseAborted(signal);

  const probe = await probeMedia(outputPath, signal);
  const video = probe.streams?.find((stream) => stream.codec_type === "video");
  const renderedDuration = Number(probe.format?.duration ?? 0);
  if (
    !video ||
    video.width !== width ||
    video.height !== height ||
    !Number.isFinite(renderedDuration) ||
    Math.abs(renderedDuration - storyboard.totalDurationSeconds) > 0.55
  ) {
    throw new Error("Storyboard MP4 failed its duration or frame-dimension verification.");
  }
  return outputPath;
}

async function probeMedia(pathname: string, signal?: AbortSignal) {
  const { stdout } = await execFileAsync("ffprobe", [
    "-v", "error",
    "-show_entries",
    "format=format_name,duration,size:stream=codec_type,codec_name,width,height,bit_rate,sample_rate,channels,avg_frame_rate,r_frame_rate",
    "-of", "json",
    pathname,
  ], { maxBuffer: 2 * 1024 * 1024, signal });
  return JSON.parse(stdout) as {
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      bit_rate?: string;
      sample_rate?: string;
      channels?: number;
      avg_frame_rate?: string;
      r_frame_rate?: string;
    }>;
    format?: { format_name?: string; duration?: string; size?: string };
  };
}

/**
 * P08 render-time technical and frame-diversity gate. This runs against the
 * locally rendered MP4 before any Cloudinary write, so invalid files never
 * enter durable media storage or the publishing queue.
 */
export type TechnicalQaOptions = {
  /** The screen a render was screened with at render time; the revalidation path passes the same. */
  visualMode?: TextArtifactMode;
  excludedTextBands?: readonly ExcludedBand[];
  /** 135 for ordinary renders, the long-form limit for a long-form film, never more. */
  maxDurationSeconds?: number;
  /** The class the row declared, so the snapshot records a measurement and not an assumption. */
  lengthClass?: "short" | "long" | "unknown";
  /**
   * Which text screen applies, decided once by renderProvenance/textScreenFor. Third-party footage
   * keeps the negative screen; our own art asserts that its captions are present and in the band.
   */
  textScreen?: "provider-negative" | "own-caption-positive";
  /** The band our own render draws its captions into, required by the positive screen. */
  captionBand?: ExcludedBand;
};

export async function createVideoTechnicalQaSnapshot(
  videoPath: string,
  canaryId: string,
  tempDirectory: string,
  signal?: AbortSignal,
  options: TechnicalQaOptions = {},
): Promise<QaSnapshot> {
  const visualMode: TextArtifactMode = options.visualMode ?? "provider";
  const excludedTextBands = options.excludedTextBands;
  const maxDurationSeconds = Math.min(
    MEDIA_MAX_LONG_FORM_SECONDS,
    Number.isFinite(options.maxDurationSeconds) && Number(options.maxDurationSeconds) > 0
      ? Number(options.maxDurationSeconds)
      : MEDIA_MAX_DURATION_SECONDS,
  );
  throwIfVideoLeaseAborted(signal);
  // A rejection must leave a durable record: the gate runs before any render state is
  // written, so without this the row keeps only a sentence and the review screen reads
  // "no P08 report", as if the render had predated the gate.
  const reject: (stage: string, message: string, facts: Record<string, unknown>, reasons: string[]) => never = (stage, message, facts, reasons) => {
    throw new Error(message + " " + formatTechnicalQaRejection({ stage, at: new Date().toISOString(), reasons, facts }));
  };
  const [probe, fileStats] = await Promise.all([probeMedia(videoPath, signal), stat(videoPath)]);
  const videoStream = probe.streams?.find((stream) => stream.codec_type === "video");
  const audioStream = probe.streams?.find((stream) => stream.codec_type === "audio");
  if (!videoStream || !audioStream) {
    reject("streams", "P08 technical QA rejected the render: MP4 must contain both video and audio streams.", { videoStream: Boolean(videoStream), audioStream: Boolean(audioStream) }, ["missing video or audio stream"]);
  }

  const frameRateValue = videoStream.avg_frame_rate || videoStream.r_frame_rate || "0/1";
  const frameRateParts = frameRateValue.split("/");
  const frameRateNumerator = Number(frameRateParts[0]);
  const frameRateDenominator = Number(frameRateParts[1]);
  const frameRate = frameRateDenominator > 0 ? frameRateNumerator / frameRateDenominator : Number.NaN;
  const volumeProbe = await execFileAsync("ffmpeg", [
    "-hide_banner", "-nostats", "-i", videoPath, "-vn", "-af", "volumedetect", "-f", "null", "-",
  ], { maxBuffer: 2 * 1024 * 1024, signal });
  const volume = parseVolumeDetectOutput(String(volumeProbe.stderr ?? ""));
  if (!volume) {
    reject("audio-levels", "P08 technical QA rejected the render: FFmpeg did not return finite mean and peak audio levels.", {}, ["audio levels unavailable"]);
  }

  const media: VideoMediaFacts = {
    videoCodec: String(videoStream.codec_name ?? ""),
    audioCodec: String(audioStream.codec_name ?? ""),
    width: Number(videoStream.width ?? 0),
    height: Number(videoStream.height ?? 0),
    frameRate,
    durationSeconds: Number(probe.format?.duration),
    sizeBytes: Number(probe.format?.size ?? fileStats.size),
    audioMeanVolumeDb: volume.meanVolumeDb,
    audioPeakVolumeDb: volume.peakVolumeDb,
    containerFormat: String(probe.format?.format_name ?? ""),
  };
  const detectedMediaDescription = media.videoCodec + "/" + media.audioCodec + " " +
    String(media.width) + "x" + String(media.height) + " at " + String(media.frameRate) + " FPS, " +
    String(media.durationSeconds) + "s and " + String(media.sizeBytes) + " bytes (" + media.containerFormat + ").";
  if (!isVideoMediaFactsValid(media, maxDurationSeconds)) {
    reject(
      "media-facts",
      "P08 technical QA rejected the render: expected MP4/MOV H.264 + AAC, at least 720p, 15–60 FPS, " +
      "1 KiB–50 MiB, at most " + String(maxDurationSeconds) + " seconds, mean audio above -55 dBFS and peak below -0.1 dBFS. Detected " +
      detectedMediaDescription,
      { media },
      ["media facts outside the accepted envelope"],
    );
  }

  const sampleCount = Math.max(6, Math.min(24, Math.round(media.durationSeconds / 2)));
  const frames: SampledFrame[] = [];
  for (let index = 0; index < sampleCount; index++) {
    throwIfVideoLeaseAborted(signal);
    const timestamp = Number(((media.durationSeconds * (index + 0.5)) / sampleCount).toFixed(3));
    const framePath = path.join(tempDirectory, "p08-frame-" + String(index).padStart(2, "0") + ".gray");
    await execFileAsync("ffmpeg", [
      "-v", "error",
      "-ss", String(timestamp),
      "-i", videoPath,
      "-frames:v", "1",
      "-vf", "scale=16:16:force_original_aspect_ratio=decrease,pad=16:16:(ow-iw)/2:(oh-ih)/2,format=gray",
      "-pix_fmt", "gray",
      "-f", "rawvideo",
      framePath,
    ], { maxBuffer: 1024 * 1024, signal });
    const raw = await readFile(framePath);
    await rm(framePath, { force: true });
    if (raw.byteLength !== 256) {
      reject(
        "frame-sample",
        "P08 visual QA rejected the render: frame sample " + String(index + 1) + " at " +
        String(timestamp) + "s returned " + String(raw.byteLength) + " bytes instead of 256.",
        { frameIndex: index + 1, timestampSeconds: timestamp, bytes: raw.byteLength },
        ["frame sample could not be read"],
      );
    }
    frames.push({ timeSeconds: timestamp, pixels: Array.from(raw) });
  }

  // Burned-in / garbled text screen: the owner never wants to see lettering behind
  // a verse again, and approved clip-library footage can carry burned-in captions,
  // so the screen runs on every render regardless of which provider supplied it.
  const textFrames: TextArtifactFrame[] = [];
  for (let index = 0; index < sampleCount; index += 1) {
    throwIfVideoLeaseAborted(signal);
    const timestamp = Number(((media.durationSeconds * (index + 0.5)) / sampleCount).toFixed(3));
    const framePath = path.join(tempDirectory, "p08-text-frame-" + String(index).padStart(2, "0") + ".gray");
    await execFileAsync("ffmpeg", [
      "-v", "error",
      "-ss", String(timestamp),
      "-i", videoPath,
      "-frames:v", "1",
      "-vf", "scale=96:54:force_original_aspect_ratio=decrease,pad=96:54:(ow-iw)/2:(oh-ih)/2,format=gray",
      "-pix_fmt", "gray",
      "-f", "rawvideo",
      framePath,
    ], { maxBuffer: 1024 * 1024, signal });
    const rawText = await readFile(framePath);
    await rm(framePath, { force: true });
    if (rawText.byteLength !== 96 * 54) continue;
    textFrames.push({ timeSeconds: timestamp, width: 96, height: 54, pixels: Array.from(rawText) });
  }
  const textScreen = options.textScreen ?? "provider-negative";
  if (textScreen === "own-caption-positive") {
    // Our own film: the meaningful assertion is that the captions are there and inside the band we
    // recorded. Absence outside the band is not evidence of anything on our own generated art.
    if (!options.captionBand) {
      // «I have nothing to assert against» is not «this film is bad». A missing band is a pipeline gap:
      // the render did not record the geometry its own QA needs, so the film was never measured. Naming it
      // as a caption-band rejection sent two Badr films to the wrong investigation on 2026-12-18 - the
      // films were fine and the artefact was absent.
      reject(
        "caption-band-missing",
        "P08 caption band QA could not run: the render recorded no caption band, so this film was never measured. " +
          "That is a pipeline gap rather than a content failure - the band is written into the request at render time " +
          "and this row has none, which means it was rendered before the band was recorded or by a path that skipped it.",
        { canaryId },
        ["no caption band recorded"],
      );
    }
    const captionReport = detectCaptionsInBand(textFrames, options.captionBand);
    if (!captionReport.passed) {
      reject("caption-band", "P08 caption band QA rejected the render: " + captionReport.reasons.join("; "), { captionReport }, captionReport.reasons);
    }
  } else {
    const textReport = detectBurnedInText(textFrames, { mode: visualMode, excludedBands: excludedTextBands });
    if (!textReport.passed) {
      reject("burned-in-text", "P08 burned-in text QA rejected the render: " + textReport.reasons.join("; "), { textReport }, textReport.reasons);
    }
    if (textReport.warnings.length > 0) {
      console.warn("[template-video] P08 text warnings for " + canaryId + ": " + textReport.warnings.join("; "));
    }
  }
  const report = measureFrameDiversity(frames, { mode: "template" });
  if (report.warnings?.length) {
    console.warn("[template-video] P08 visual warnings for " + canaryId + ": " + report.warnings.join("; "));
  }
  if (!report.passed) {
    reject("frame-diversity", "P08 visual diversity QA rejected the render: " + report.reasons.join("; "), { report, media }, report.reasons);
  }
  // The two numbers the media gate approves a film by, recorded where they are measured. They are
  // written on every render, whether or not VIDEO_AUTO_APPROVAL is on, because a gate that only starts
  // collecting evidence the day it is trusted has no evidence on that day. A number that could not be
  // measured is left out rather than written as zero: zero luma is a black first frame, which is a
  // finding, and the gate has to be able to tell a finding from a gap.
  //
  // The luminance is the first frame the diversity screen sampled, at duration/(2*sampleCount) - 1.2
  // seconds into a 28-second film. That is the measurement the gate's floor of 12 was derived from, so
  // it is the one it has to be fed. It is not the frame at 0s: a card film fades up from black, and
  // measured on a published chapter film the frame at 0s reads 0.0 against 9.3 once the fade is over.
  // Whether a fade from black is itself a poster a viewer swipes past is a threshold question, not a
  // measurement question, and it is not answered here.
  const firstFramePixels = frames[0]?.pixels;
  const firstFrameMean = Array.isArray(firstFramePixels) && firstFramePixels.length
    ? firstFramePixels.reduce((sum, value) => sum + value, 0) / firstFramePixels.length
    : null;
  const measurements = mediaMeasurements(report, firstFrameMean);
  const snapshot: QaSnapshot = {
    ...createQaSnapshot(canaryId, report, new Date().toISOString(), media),
    envelope: { maxDurationSeconds, ...(options.lengthClass ? { lengthClass: options.lengthClass } : {}) },
    textScreen,
    ...(Object.keys(measurements).length ? { measurements } : {}),
  };
  if (!verifyQaSnapshot(snapshot)) {
    reject("snapshot", "P08 technical QA could not verify its own versioned SHA-256 snapshot.", { canaryId }, ["snapshot verification failed"]);
  }
  return snapshot;
}

function dayIndex(date = new Date()) {
  return Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / 86400000);
}
const RLM = "\u200F";

/** Cleans spacing/punctuation so on-screen Arabic is tidy and shapes correctly in libass. */
function normalizeArabicText(value: string) {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/[\u200B-\u200E\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    .replace(/\u0640+/g, "")
    .replace(/\s*([،؛؟!:.])\s*/g, "$1 ")
    .replace(/\s*\(\s*/g, " (")
    .replace(/\s*\)\s*/g, ") ")
    .replace(/\s+/g, " ")
    .trim();
}

function displaySource(label: string) {
  const trimmed = label.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      return "\u200E" + new URL(trimmed).hostname.replace(/^www\./, "") + "\u200E";
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

function assEscape(value: string) {
  // Keep the ASS line breaks created by the caption paginator, but strip user-supplied overrides.
  return value.split("\\N").map((part) => part.replace(/[{}\\]/g, "")).join("\\N");
}
function categoryLabel(category: string, audience?: unknown) {
  if (audience === "kids") return "قصص أطفال";
  const labels: Record<string, string> = {
    quran: "القرآن الكريم",
    hadith: "الحديث الشريف",
    dua: "دعاء",
    adhkar: "أذكار",
    story: "قصة",
    stories: "قصص",
    other: "رسالة إيمانية",
  };
  return labels[category] || "ذِكر";
}
function audienceHook(category: string, audience?: unknown, seed = "", style: VideoHookStyle = "balanced") {
  return resolveDeterministicVideoHook({ id: seed, category, audience, style });
}
function audienceCta(category: string, audience?: unknown, seed = "") {
  if (audience === "kids") return "اكتشفوا الحلقة القادمة معًا • تابعوا ذِكر";
  const growth = growthOverlayCta({ seed, audience, siteUrl: siteUrl() });
  if (growth) return growth;
  const labels: Record<string, string> = {
    quran: "تدبّر الآية واحفظها وشاركها",
    hadith: "تأمّل الحديث وطبّقه اليوم",
    dua: "احفظ الدعاء وكرّره",
    adhkar: "اجعل الذكر جزءًا من يومك",
    story: "تعلّم من القصة وشارك العبرة",
    stories: "تعلّم من القصة وشارك العبرة",
    other: "احفظ الرسالة وشاركها",
  };
  return (labels[category] ?? labels.other) + " • تابع ذِكر للمزيد";
}
function deterministicScene(request: GeneratedRequest): AiVideoPlan["scene"] {
  return resolveDeterministicVideoScene({
    id: request.id,
    category: request.category,
    audience: request.content?.audience,
  });
}

function paginateArabic(value: string, lineChars: number, linesPerPage: number) {
  return paginateCaptionText(normalizeArabicText(value), lineChars, linesPerPage);
}

function assTimestamp(seconds: number) {
  const totalCentiseconds = Math.max(0, Math.round(seconds * 100));
  const centiseconds = totalCentiseconds % 100;
  const totalSeconds = Math.floor(totalCentiseconds / 100);
  const wholeSeconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  return hours + ":" + String(minutes).padStart(2, "0") + ":" +
    String(wholeSeconds).padStart(2, "0") + "." + String(centiseconds).padStart(2, "0");
}

export function makeAss(
  text: string,
  title: string,
  sourceUrl: string,
  reflection: string | null | undefined,
  duration: number,
  audioDuration: number,
  composition: VideoCompositionProfile,
  category: string,
  audience?: unknown,
  openingSeed = "",
  hookStyle: VideoHookStyle = "balanced",
  hookLine?: string,
  // The row, for the one thing the composition cannot know: the ayahs of a quran film, so its
  // pages break between verses. Optional, because every other category has no ayah list and a
  // quran row seeded before this carries none either.
  request?: { id?: string; content?: Record<string, unknown> | null },
  // The film's own duration ceiling, so the caption builder measures the audio against the limit
  // this film was given rather than a constant that predates long chapters.
  maxDurationSeconds?: number,
  // The look this render draws with, when the caller has already resolved one. A clip resolves its own
  // and passes it here so the caption and the scrim cannot disagree about which band the words are in.
  lookOverride?: FullFrameLook,
) {
  const { width, height } = composition;
  const playResX = width;
  const playResY = height;
  const titleSize = composition.titleFontSize;
  // The look the films that got watched actually have: a small caption at the bottom instead of a big
  // block in the middle of a card. Switched off, this is the size the template has always drawn.
  // The look follows the film's own shape: a vertical film at or under a minute is watched in the Shorts
  // feed, so its caption is drawn in the band that feed leaves clear. A clip is always the clip band.
  const look =
    lookOverride ??
    lookForFilmShape({
      width,
      height,
      durationSeconds: duration,
      clip: Boolean(request?.content?.clip),
    });
  // A category may name its own caption size; the quran verse does, because the look's 1.8% of the
  // height is about half what a phone wants for a verse that is the whole point of the film.
  const verseSize = look.enabled
    ? composition.captionHeightFraction != null
      ? Math.max(18, Math.round(height * composition.captionHeightFraction))
      : fullFrameCaptionSize(height, look)
    : composition.bodyFontSize;
  const verseAlignment = look.enabled ? 2 : 5;
  const verseMarginV = look.enabled ? fullFrameCaptionMargin(height, look) : 190;
  const sourceSize = composition.sourceCardStyle === "compact"
    ? (composition.isVertical ? 18 : 16)
    : (composition.isVertical ? 23 : 20);
  const brandSize = composition.isVertical ? 27 : 23;
  const reflectionSize = composition.isVertical ? 31 : 27;
  const baseFont = composition.fontFamily;
  const captionBorderStyle = composition.captionStyle === "boxed" ? 3 : 1;
  const captionOutline = composition.captionStyle === "minimal" ? 1 : 3;
  const captionShadow = composition.captionStyle === "minimal" ? 1 : 2;
  const captionBack = composition.captionStyle === "boxed" ? "&H9007110E" : "&H9A07110E";
  const sourceBorderStyle = composition.sourceCardStyle === "standard" ? 3 : 1;
  const sourceOutline = composition.sourceCardStyle === "standard" ? 8 : 1;
  const sourceOutlineColour = composition.sourceCardStyle === "standard" ? "&H7007110E" : "&H00101513";
  const sourceShadow = composition.sourceCardStyle === "standard" ? 0 : 1;
  // A quran film breaks its pages between ayahs, so no verse is cut in two. The ayahs travel on the row; a
  // row that carries none (every other category, and any quran row seeded before this) falls back to the
  // word-count paginator, which is what it always did.
  const rowAyahs = Array.isArray(request?.content?.quranAyahs)
    ? (request.content.quranAyahs as Array<{ ayahNumber?: unknown; text?: unknown }>)
        .map((ayah) => ({ ayahNumber: Number(ayah.ayahNumber) || 0, text: typeof ayah.text === "string" ? ayah.text : "" }))
        .filter((ayah) => ayah.text.trim().length > 0)
    : [];
  // A clip is a window of the film, and its caption track has to be laid out over that window. Planning
  // the pages from the whole chapter and timing them against a fifteen-second clip squeezes thirteen cards
  // into fifteen seconds, and the card either side of the cut survives for a fraction of a second at the
  // clip's edge - which is what four of the eleven trial clips did. Clip mode plans the clip's own ayahs and
  // times them over the clip's own audio, so the neighbouring card is never in the plan to be drawn.
  const clipSpec = parseVideoClipSpec(request?.content?.clip);
  const clipPagePlan = clipSpec && rowAyahs.length
    ? planClipAyahPages(rowAyahs, clipSpec, { lineChars: composition.lineChars, linesPerPage: composition.linesPerPage })
    : null;
  const ayahPagePlan = clipPagePlan ?? (rowAyahs.length
    ? planAyahPages(rowAyahs, { lineChars: composition.lineChars, linesPerPage: composition.linesPerPage })
    : null);
  if (ayahPagePlan?.splitAyahs.length) {
    // Not fatal, and not silent: an ayah too long for a page is drawn across two, and the row says so.
    console.warn(
      `[template-video] ${request?.id} splits ayah(s) ${ayahPagePlan.splitAyahs.join(", ")} of surah ${String(request?.content?.surahId ?? "?")} across pages: the verse is longer than one page at this size.`,
    );
  }
  // An adhkar clip has no title card, so the card has to carry the dhikr itself.
  //
  // For adhkar the card caption is not the dhikr: `adhkarCardCaption` draws the count and the reference, and the
  // dhikr is the headline that the title card used to hold. Clip mode drops the title card - correctly, those
  // lines sit under the player's own header - so on a clip the only words left on the frame were the citation.
  // Measured on the 2026-12-21 master (auto-adhkar-morning-17): ten seconds of a dhikr film whose whole frame
  // read «صحيح مسلم ٢٧٢٦ — باب التسبيح». The dhikr goes in the band, and the citation it used to share the card
  // with moves to a line of its own beneath it, anchored on the same safe line.
  const adhkarClipDhikr = look.clip && category === "adhkar" && request
    ? contentText(request as GeneratedRequest).trim()
    : "";
  const clipReferenceLine = adhkarClipDhikr ? text.trim() : "";
  // The citation is the smallest thing on screen and it carries the authority of the reference, so it
  // needs the full 4.5:1 rather than the large-text allowance. Measured on rendered frames 2026-12-21:
  // at 0.62 of the verse size it read 5.15:1 on the night plate and 3.63:1 on the shore plate - under
  // the floor on the plate a viewer actually squints at. Size before black: the scrim is a picture and
  // the citation is text.
  const referenceSize = Math.max(24, Math.round(verseSize * 0.85));
  // The dhikr sits above the citation rather than beside it: the citation is what the band's bottom edge is
  // for, and the dhikr has 900 px of clear frame above it to grow into.
  const referenceLineHeight = clipReferenceLine ? Math.round(referenceSize * 1.7) : 0;
  // In clip mode the words are the clip's, not the film's: same ayahs, same breaks, same font, but the
  // plan above holds only the verses this clip covers.
  const captionText = clipPagePlan ? clipPagePlan.text : adhkarClipDhikr || text;
  const captionTrack = buildVerifiedVideoCaptionTrack({
    approvedText: captionText,
    audioDurationSeconds: audioDuration,
    composition,
    pages: ayahPagePlan?.pages,
    maxDurationSeconds,
  });
  const textPages = captionTrack.pages;
  // Whether this film has an end card - a stretch of its last seconds that belongs to the card and not to the
  // verse. Today the only card is the quran licence block, so the category is the only proxy for it; it is
  // named once, here, so that a card added for another category moves the caption timing and the credits
  // together instead of leaving a guard that says "quran" while a film collides anyway.
  const endCardPresent = category === "quran";
  // The last page holds until the film's last frame that belongs to the verse. The panel is the verse's
  // backdrop, not an end card, so a page that ended before the video did left the master finishing on an
  // empty box: measured on the 2026-12-13 master, ink inside the panel at 24.3s and none at 24.5s against
  // a 25.71s runtime. Scripture should not leave the screen before the verse does.
  //
  // On a quran film the last frame that belongs to the verse is where the end card begins, not where the
  // film ends. Holding the page to `duration` stretched the closing ayah across the three-second card and
  // onto the licence lines: on the 2026-12-21 master the recitation's last word lands at 41.4s, the audio
  // is digitally silent from 43.5s, and the verse was still drawn at 44.2s on top of "Quran data provided
  // by Quran Foundation", because the caption block and `creditY` share the safe band's bottom. The card
  // is a different moment in the film, and the verse does not belong on it.
  const captionCues = captionTrack.cues.map((cue, index, cues) =>
    index === cues.length - 1
      ? { ...cue, end: Math.max(cue.end, lastVerseFrameSeconds({ durationSeconds: duration, endCardPresent })) }
      : cue);
  const bodyFont = composition.fontFamily;
  // A continuation page has to say which ayah it continues, the way a mushaf marks the verse on the
  // page it runs onto. Without it, page ten of a long ayah reads as the start of a new verse.
  const continuationEvents = (ayahPagePlan?.pageAyahs ?? []).flatMap((page, index) => {
    const cue = captionCues[index];
    if (!page.continuation || !cue) return [];
    return [
      "Dialogue: 7," + assTimestamp(cue.start) + "," + assTimestamp(cue.end) +
      ",Continuation,,0,0,0,,{\\fad(180,180)\\an5\\pos(" + composition.bodyX + "," +
      Math.round(composition.bodyAnchorY - verseSize * 1.9) + ")}" +
      assEscape(RLM + "تكملة الآية " + toArabicIndic(page.ayahNumber)),
    ];
  });
  // The verse is placed by the look, not by the style alone: an explicit \an5\pos overrides the style's
  // alignment and margin, which is why the full-frame look's caption placement never took effect - the
  // motion half of it did, the caption half was defeated by this line. With the look on, the block is
  // anchored to the bottom and sits at the look's own margin, so the picture keeps its top two thirds.
  // Where the caption block's bottom edge lands, in pixels. On a clip that is the safe line itself, lifted by
  // CLIP_BLOCK_GUARD_PX: the anchor puts the line BOX on 1248 and only the font's own descent keeps the glyphs
  // above it - 8 px on the first film measured, inside the band by the letter and by almost nothing in practice.
  const captionBottomY = look.enabled
    ? height - fullFrameCaptionMargin(height, look) - (look.clip ? CLIP_BLOCK_GUARD_PX : 0)
    : composition.bodyAnchorY;
  const verseAnchor = look.enabled
    ? "\\an2\\pos(" + composition.bodyX + "," + (captionBottomY - referenceLineHeight) + ")"
    : "\\an5\\pos(" + composition.bodyX + "," + composition.bodyAnchorY + ")";
  const textEvents = captionCues.map((cue) =>
    "Dialogue: 1," + assTimestamp(cue.start) + "," + assTimestamp(cue.end) +
    ",Verse,,0,0,0,,{\\fad(180,180)" + verseAnchor + "}" + assEscape(cue.text),
  );
  // Clip mode draws the verse and the licence, and nothing else.
  //
  // The badge, the hook and the title sit in the top 14% of the frame - rows 60 to 260 on a 1920 frame - which is
  // exactly the strip Reels and the Shorts player cover with their own header. On a film those lines are the
  // first thing a viewer reads; on a clip they are text under someone else's interface, and the band gate
  // refuses a frame whose text starts above 269 for that reason. So a clip carries its verse, and the caption
  // under the video carries what the film's title card was doing.
  const clipMode = look.clip;
  const badge = assEscape(categoryLabel(category, audience));
  const source = assEscape(RLM + "المصدر: " + displaySource(sourceUrl));
  const reflectionText = reflection ? assEscape(RLM + normalizeArabicText(reflection)) : "";
  const normalizedTitle = normalizeArabicText(title);
  const hookEnd = Math.min(2.4, Math.max(0.8, duration * 0.16));
  // The bookends and the spec, before a single line is drawn. A film that would open on nothing, close on
  // nothing, or draw a panel outside the band is refused here rather than published and noticed afterwards.
  const bookends = resolveFilmBookends({
    category,
    audience,
    durationSeconds: duration,
    hasEndCard: endCardPresent,
    closingLineAr: displaySource(sourceUrl),
  });
  const specViolations = checkCompositionAgainstSpec(composition, { bookends, durationSeconds: duration });
  if (specViolations.length > 0) {
    throw new Error(
      `[video-spec] refused before render: ${specViolations.map((violation) => `${violation.rule} (${violation.detail})`).join("; ")}`,
    );
  }
  const events = [
    ...(clipMode ? [] : [
      "Dialogue: 5,0:00:00.00," + assTimestamp(duration) + ",Badge,,0,0,0,," + badge,
      "Dialogue: 6,0:00:00.20," + assTimestamp(hookEnd) + ",Hook,,0,0,0,,{\\fad(180,260)}" + assEscape(resolveVideoHookLine({ id: openingSeed, category, audience, style: hookStyle, line: hookLine })),
      "Dialogue: 0,0:00:00.12," + assTimestamp(duration) + ",Title,,0,0,0,,{\\fad(220,420)\\an8\\pos(" + composition.bodyX + "," + composition.titleY + ")}" + assEscape(normalizedTitle),
      "Dialogue: 3,0:00:00.00," + assTimestamp(duration) + ",Brand,,0,0,0,,ZIKR • ذِكرٌ",
    ]),
    ...textEvents,
    // The citation under the dhikr, on the safe line the dhikr itself no longer occupies.
    ...(clipReferenceLine ? ["Dialogue: 2," + assTimestamp(0) + "," + assTimestamp(duration) +
      ",Source,,0,0,0,,{\\an2\\fs" + referenceSize + "\\pos(" + composition.bodyX + "," + captionBottomY + ")}" +
      assEscape(clipReferenceLine)] : []),
    ...continuationEvents,
    // A quran film names its source twice on the end card - Tanzil for the text, Quran Foundation
    // for the recording - and the line here would name a third party: the host the verse link points
    // at, labelled «المصدر». Naming the route as the source is the same mistake as crediting the audio
    // host for the text, and three attributions for one ayah make a card read like a legal document.
    // Every other category keeps it: for a hadith, sunnah.com is the source in the plain sense.
    // The source line sits at 84% of the height, which is under the platform's caption on a clip, so a clip
    // does not draw it: its description names the source instead.
    ...(category === "quran" || clipMode ? [] : ["Dialogue: 2," + assTimestamp(Math.max(0.6, duration - 3)) + "," + assTimestamp(duration) + ",Source,,0,0,0,,{\\an2\\pos(" + composition.bodyX + "," + Math.round(height * 0.84) + ")}" + source]),
  ];
  if (reflectionText) {
    events.push(
      "Dialogue: 4," + assTimestamp(Math.max(0.9, duration - 4.5)) + "," +
      assTimestamp(Math.max(1.4, duration - 1.8)) +
      ",Reflection,,0,0,0,,{\\an5\\pos(" + composition.bodyX + "," + Math.round(height * 0.77) + ")}" + reflectionText,
    );
  }
  // The call to action is not drawn on a clip. At 92% of the height it lands 501 px below the band, under the
  // player's own caption and buttons - measured at rows 1749-1760 on the 2026-12-21 short - which is a line
  // nobody can read. Moving it into the band would stack a third element over the words the film exists for,
  // on a block that already ends 8 px above the safe line, and the ask it carries (follow the account) is
  // where the platform's own caption is read on a Short anyway. So a clip drops it and the ask travels in the
  // platform caption; the watch page keeps it, where nothing covers that row.
  if (!clipMode) {
    events.push(
      "Dialogue: 7," + assTimestamp(Math.max(0.8, duration - 3.2)) + "," + assTimestamp(duration) +
      ",CTA,,0,0,0,,{\\fad(220,300)\\an2\\pos(" + composition.bodyX + "," + Math.round(height * 0.92) + ")}" + assEscape(audienceCta(category, audience, openingSeed)),
    );
  }
  // The end card. A published video is content shared outside the app, so the attribution has
  // to travel with it: Quran Foundation's terms accept the video itself, its caption, its
  // description or its credits, and the description is collapsed on a phone. The sentence is
  // the one Connected Apps v1.1 prescribes, word for word, and the reciter is the separate
  // credit §3.1 asks for. Only Quran content carries it.
  if (endCardPresent) {
    const endCardCredit = assEscape(
      "Quran data provided by Quran Foundation",
    );
    // The credits are licence terms, so a feed film keeps them on the frame - but not where the platform's
    // caption bar sits. In clip mode the block moves to the bottom of the safe band, which is clear picture
    // and still inside the band the gate measures; see creditY for the two anchors.
    events.push(
      "Dialogue: 8," + assTimestamp(Math.max(0.6, duration - END_CARD_SECONDS)) + "," + assTimestamp(duration) +
      ",EndCard,,0,0,0,,{\\fad(200,300)\\an2\\pos(" + composition.bodyX + "," + creditY(height, clipMode, 0) + ")}" + endCardCredit,
    );
    // The credit above names the audio host. The text on the card is Tanzil's, under CC BY 3.0, which
    // asks for the source and a link wherever the text travels - and a frame travels without its
    // caption when someone re-uploads it. One line, above the audio credit, so both owners are named
    // on the surface that leaves the app. See docs/quran/TEXT_RIGHTS_RECORD_2026-12-18.md.
    // Latin only, deliberately. An Arabic label beside Latin text makes the line's layout depend on
    // bidi, which renders correctly in one font at one size and breaks quietly when either changes.
    // A licence notice should be the least ambiguous line in the film, not the most finely tuned.
    const textCredit = assEscape(
      "Tanzil Quran Text (Uthmani) 1.1 — tanzil.net — CC BY 3.0",
    );
    events.push(
      "Dialogue: 9," + assTimestamp(Math.max(0.6, duration - END_CARD_SECONDS)) + "," + assTimestamp(duration) +
      ",EndCard,,0,0,0,,{\\fad(200,300)\\an2\\pos(" + composition.bodyX + "," + creditY(height, clipMode, 1) + ")}" + textCredit,
    );
  }
  // The two cards, drawn from the same value the check approved. A family whose end card already carries the
  // credits keeps it; every other family closes on its own source line, and every film opens on the mark.
  // They are pushed last so they sit above every other event: the opening card has to survive a title drawn
  // at 0.12s, and the closing card is the last thing a viewer reads.
  for (const bookend of [bookends.opening, bookends.closing]) {
    if (bookend.drawnBy === "end-card-style") continue;
    const lines = bookend.linesAr.filter((line) => line.trim().length > 0);
    if (!lines.length) continue;
    events.push(
      "Dialogue: 10," + assTimestamp(bookend.startSeconds) + "," + assTimestamp(bookend.endSeconds) +
      ",Brand,,0,0,0,,{\\fad(200,300)\\an2\\pos(" + composition.bodyX + "," + Math.round(height * bookend.anchorY) + ")}" +
      assEscape(lines.join("\\N")),
    );
  }
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: " + playResX,
    "PlayResY: " + playResY,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "YCbCr Matrix: TV.709",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Badge," + baseFont + ",24," + composition.accentAss + ",&H00000000,&H00101513,&H9807110E,1,0,0,0,100,100,0,0,1,2,2,8,60,60,120,1",
    "Style: Hook," + baseFont + "," + (composition.isVertical ? 29 : 24) + ",&H00FFFFFF,&H00000000,&H00101513,&H6A07110E,1,0,0,0,100,100,0,0,1,1,1,8,70,70,165,1",
    "Style: Title," + baseFont + "," + titleSize + "," + composition.accentAss + ",&H00000000,&H00101513,&H7007110E,1,0,0,0,100,100,0,0,1,2,2,8,70,70,215,1",
    "Style: Verse," + bodyFont + "," + verseSize + ",&H00FFFFFF,&H00000000,&H00101513," + captionBack + "," + composition.captionBold + ",0,0,0,100,100,0,0," + captionBorderStyle + "," + captionOutline + "," + captionShadow + "," + verseAlignment + ",100,100," + verseMarginV + ",1",
    // Small and quiet, above the verse block: it says which ayah a continuation page is carrying.
    "Style: Continuation," + bodyFont + "," + Math.max(22, Math.round(verseSize * 0.7)) + "," + composition.accentAss + ",&H00000000,&H00101513,&H7407110E,0,0,0,0,100,100,0,0,1,2,1,5,90,90,0,1",
    "Style: Source," + baseFont + "," + sourceSize + ",&H00D8C8A6,&H00000000," + sourceOutlineColour + ",&H00000000,0,0,0,0,100,100,0,0," + sourceBorderStyle + "," + sourceOutline + "," + sourceShadow + ",2,70,70,105,1",
    "Style: Reflection," + baseFont + "," + reflectionSize + "," + composition.accentAss + ",&H00000000,&H00101513,&H7407110E,0,0,0,0,100,100,0,0,1,2,1,5,85,85,300,1",
    "Style: Brand," + baseFont + "," + brandSize + ",&H00E8D8B4,&H00000000,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,0,0,9,55,55,60,1",
    "Style: CTA," + baseFont + "," + (composition.isVertical ? 27 : 22) + "," + composition.accentAss + ",&H00000000,&H00101513,&H7A07110E,1,0,0,0,100,100,0,0,1,2,1,2,70,70,95,1",
    // Legible on a phone, which it was not: 10 px of ink on a 1920-tall frame is 0.52% of the height,
    // 0.76 mm of letter on a 6.1" screen, and the dark BorderStyle 3 box it sat in was the only thing
    // a viewer could see. The floor is 1.25% of the frame - 24 px at 1080x1920, 14 px at 1920x1080 -
    // and libass draws ink at 0.44 of the ASS font size, so the sizes are 54 and 32. No plate:
    // BorderStyle 1 with a single outline pixel in the film's own dark tone, warm sand lettering at
    // 10.2:1 measured on the published master. A film whose last frames measure under 4.5:1 gets the
    // soft radial scrim instead, never a box.
    "Style: EndCard," + baseFont + "," + (composition.isVertical ? END_CARD_FONT_SIZE_VERTICAL : END_CARD_FONT_SIZE_LANDSCAPE) + ",&H00A6C8D8,&H00000000,&H00101513,&H00000000,0,0,0,0,100,100,0,0,1,1,0,2,50,50,44,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...events,
    "",
  ].join("\n");
}


/**
 * The end card's two anchors, and why they are where they are.
 *
 * The credits are a licence obligation, so they have to be readable rather than merely present. On a
 * watch page the two lines sit at the very bottom of the frame - 0.985 for the lower line, 0.955 for
 * the one above it, both measured as the bottom of the text. In the feed the platform's own caption
 * covers the bottom 35% of the frame, so the block moves up to the bottom of the band that interface
 * leaves clear; a credit placed there and left at the bottom edge is not small, it is hidden.
 */
/**
 * How far above the safe line a clip's caption block is anchored.
 *
 * The band's bottom edge is a platform fact (1248 on a 1920 frame, the top of the caption a Shorts or Reels
 * player draws), so the band is not what moves. The anchor places the line BOX on that edge, and the gap
 * between the box and the lowest ink is the font's descent - 8 px measured on the first short rendered with
 * the band, on two lines whose last glyphs carry no deep descender. A line that ends in one (ج, ي, ر, or a
 * mark under the baseline) spends that 8 px and lands on the edge. Twelve pixels buys the descent back and
 * costs nothing: the block still ends inside the band, and the frame above it is empty for 900 px.
 */
const CLIP_BLOCK_GUARD_PX = 12;
const END_CARD_FONT_SIZE_VERTICAL = 54;
const END_CARD_FONT_SIZE_LANDSCAPE = 32;
function creditY(height: number, clipMode: boolean, line: 0 | 1): number {
  if (clipMode) return clipSafeBand(height).bottom - Math.round(height * 0.03) * line;
  return Math.round(height * (line === 0 ? 0.985 : 0.955));
}

function resolveSeriesDayIndex(now: Date, fallback: number): number {
  const start = process.env.QURAN_SERIES_START_DATE?.trim();
  if (!start || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return fallback;
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
  const elapsed = Math.floor((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000);
  return Math.max(0, elapsed);
}
async function getSurahName(surahId: number) {
  const rows = await supabaseServerAdminRequest<Array<{ name_ar: string }>>(
    `/rest/v1/quran_surahs?id=eq.${surahId}&select=name_ar&limit=1`,
  );
  return rows?.[0]?.name_ar || `السورة ${surahId}`;
}

/**
 * The next bundled surah with no film yet, or null when the set is fully filmed.
 *
 * The quran category used to walk the whole mushaf by coverage and then, once every ayah
 * had a film, fall through to an ordinal walk that cycled forever. That walk cannot survive
 * the swap to the bundled recitation: only twelve surahs have audio now, so the ceiling is
 * twelve films and it is deliberate. Returning null is the honest end of the category
 * rather than a repeat of it, and the caller skips the quran slot without failing the run.
 */
/**
 * The next bundled surah with no film yet, or null when every bundled surah is filmed.
 *
 * A row is not a film. This counted every request whose sourceId named a surah, whatever its status, so a
 * render that failed burned that surah permanently: the surah was never offered again, nothing was made for
 * it, and the only trace was a failed row nobody was looking at. The identity used here is now the one the
 * publishing gates already use - a completed render that produced a file - so a failed render is a surah
 * that still needs a film rather than one that is finished.
 */
async function nextBundledQuranSurah(reserved: readonly QuranWindow[] = []): Promise<number | null> {
  const window = await nextBundledQuranWindow(reserved);
  return window?.surahId ?? null;
}

/**
 * The next passage to film, as a window rather than a chapter.
 *
 * This used to answer "which chapter", and it decided by looking for the id `quran:N:1`. That id is only
 * ever written by the whole-chapter path, so the moment one chapter is filmed in parts the inventory stops
 * seeing it and re-films a chapter that is already out. The inventory now reads what each finished film
 * actually covers and answers with the ayahs that are still unfilmed, which is the same answer for every
 * row written before windows existed - those rows are whole chapters, and they read as whole chapters.
 */
async function nextBundledQuranWindow(reserved: readonly QuranWindow[] = []): Promise<QuranWindow | null> {
  const FILM_PAGE = 2000;
  try {
    const rows = await supabaseServerAdminRequest<
      Array<{ status?: string | null; video_url?: string | null; content?: Record<string, unknown> | null }>
    >(`/rest/v1/video_generation_requests?category=eq.quran&select=content,status,video_url&limit=${FILM_PAGE}`);
    if ((rows ?? []).length >= FILM_PAGE) {
      console.warn("[video-worker] quran film inventory hit its page limit; not guessing which bundled surahs are unfilmed.");
      return null;
    }
    const filmed: QuranWindow[] = [];
    for (const row of rows ?? []) {
      const completed = String(row.status ?? "") === "completed";
      const hasFile = typeof row.video_url === "string" && row.video_url.trim().length > 0;
      if (!completed || !hasFile) continue;
      const window = quranWindowFromContent(row.content, bundledQuranAyahCount);
      if (window) filmed.push(window);
    }
    // One window at a time, the widest the splitter will accept without the operator's acceptance. The
    // planner and the alignment gate decide what the recording can really be cut into; this only says
    // which ayahs are not filmed yet.
    return quranNextUnfilmedWindow({
      surahIds: BUNDLED_QURAN_SURAH_IDS,
      ayahCountOf: bundledQuranAyahCount,
      filmed,
      // The ceiling is the shared constant, not a literal: a second number here is a number that
      // drifts from the one the gate reads, and scripts/tests/quran-span-floor.test.ts fails if the
      // two ever part company.
      maxAyahsPerWindow: QURAN_AUTO_MAX_SPAN_AYAHS,
      joinStartAyahs: QURAN_SPAN_JOIN_START_AYAHS,
      floorSeconds: QURAN_MIN_NARRATION_SECONDS,
      // Extension happens only on a measured shortfall, and the measurement is the bundled
      // recording's own ayah timings - the same numbers the splitter cuts on. No timing for this
      // chapter means no measurement, and no measurement means no extension.
      secondsForWidth: (width, fromAyah, surahId) =>
        quranSpanSecondsFromTimings(QURAN_AYAH_TIMINGS.get(surahId), fromAyah, width),
      // The windows already spoken for on the day this film will publish, so the second film of a day is
      // the next passage of the same chapter rather than a repeat or a jump.
      reserved,
    });
  } catch (error) {
    console.warn("[video-worker] bundled quran inventory unavailable:", error instanceof Error ? error.message : error);
    return null;
  }
}

/** Windows this run has already seeded for a Cairo day, before their queue rows exist. */
const seededWindowsByDay = new Map<string, QuranWindow[]>();

/**
 * The windows already spoken for on one Cairo day: the rows queued for it, and the films this run has
 * seeded for it but not yet queued.
 */
async function quranWindowsSpokenFor(dayKey: string, signal?: AbortSignal): Promise<QuranWindow[]> {
  const queued = (await quranQueueRowsForDay(dayKey, signal))
    .map((row) => row.window ?? null)
    .filter((window): window is QuranWindow => window !== null);
  return [...queued, ...(seededWindowsByDay.get(dayKey) ?? [])];
}

/**
 * The name, ayah count, card text and the surah's own words for one bundled surah.
 *
 * `bodyText` is what the film draws. The card text (name and range) was the whole of it from 2026-12-15,
 * when a verse drawn with detached marks was refused and the body was removed rather than fixed; the mark
 * gate now seats marks and measures every render, so the words come back. `ayahs` travels with the row so
 * the render can break pages between verses instead of counting words.
 */
async function bundledQuranSurahContent(
  surahId: number,
): Promise<{
  surahName: string;
  ayahCount: number;
  cardText: string;
  bodyText: string;
  ayahs: Array<{ ayahNumber: number; text: string }>;
} | null> {
  if (!bundledQuranAudioUrl(surahId)) return null;
  const surahName = await getSurahName(surahId);
  const rows = await supabaseServerAdminRequest<QuranRow[]>(
    `/rest/v1/quran_ayahs?select=surah_id,ayah_number,text_ar,text_uthmani&surah_id=eq.${surahId}&order=ayah_number.asc&limit=300`,
  );
  const ayahs = (rows ?? [])
    .map((row) => ({
      ayahNumber: Number(row.ayah_number) || 0,
      text: (row.text_uthmani || row.text_ar || "").replace(/\s+/gu, " ").trim(),
    }))
    .filter((ayah) => ayah.text.length > 0);
  const ayahCount = ayahs.length || bundledQuranAyahCount(surahId) || 0;
  return {
    surahName,
    ayahCount,
    cardText: bundledQuranCardText({ surahNameAr: surahName, ayahCount }),
    bodyText: quranFilmBodyText(ayahs),
    ayahs,
  };
}

/** True when a row's audio is the bundled CC0 recitation rather than a per-ayah CDN file. */
function isBundledQuranAudio(content: Record<string, unknown>): boolean {
  return content.audioSource === "bundled_quran_recitation" || bundledQuranSurahIdFromAudioUrl(content.audioUrl) !== null || parseBundledQuranAyahUrl(content.audioUrl) !== null;
}

async function getHadithRow(index: number): Promise<HadithRow> {
  const rows = await supabaseServerAdminRequest<HadithRow[]>(
    "/rest/v1/hadiths?select=id,book_id,hadith_number,text_ar,grade_ar,ref&published=is.true&grade_ar=not.is.null&order=created_at.asc&limit=500",
  );
  const eligible = (rows ?? []).filter((row) => row.text_ar.trim().length >= 12 && row.text_ar.length <= 360 && row.grade_ar?.trim());
  if (!eligible.length) throw new Error("No short published hadith with a recorded grade is available.");
  return eligible[index % eligible.length];
}

async function getDuaRow(index: number): Promise<DuaRow> {
  const rows = await supabaseServerAdminRequest<DuaRow[]>(
    "/rest/v1/duas?select=id,slug,title_ar,text_ar,occasion_ar,source_ar&published=eq.true&source_ar=not.is.null&order=created_at.asc&limit=500",
  );
  const eligible = (rows ?? []).filter((row) => row.text_ar.trim().length >= 8 && row.text_ar.length <= 360 && row.source_ar?.trim());
  if (!eligible.length) throw new Error("No short published dua with a recorded source is available.");
  return eligible[index % eligible.length];
}

async function getFridayQuranRow(): Promise<QuranRow> {
  const rows = await supabaseServerAdminRequest<QuranRow[]>(
    "/rest/v1/quran_ayahs?surah_id=eq.62&ayah_number=in.(9,10,11)&select=surah_id,ayah_number,text_ar,text_uthmani&order=ayah_number.asc&limit=3",
  );
  const row = rows?.[0];
  if (!row) throw new Error("No verified Friday Quran ayah is available.");
  return row;
}

/**
 * How long a source filmed for a Friday slot stays out of the pool.
 *
 * The Friday programme used to pick by position: the hadith was always `eligible[0]`, and the two dua
 * slots were `slot - 2`, so the same hadith was filmed on 4, 11 and 18 December and the same two duas
 * on 4 and 11. The content-hash guard then refused the repeats, which is it doing its job - the pick was
 * the defect. A source is now out of the pool for three Fridays after it has been filmed.
 */
const FRIDAY_SOURCE_REUSE_DAYS = 21;

/**
 * The narration a film can carry, in characters, from the render's own ceiling.
 *
 * The picker used a flat 360-character bound that was never calibrated to it: on 2026-12-18 a
 * 334-character Friday hadith needed 30.6 seconds with the tail against a 30.0-second ceiling and the
 * render refused it. That is 11.2 characters a second, and this uses 11 - the pessimistic side - so a
 * candidate that passes the picker is not then refused by the render. It reads autoFilmMaxSeconds(),
 * so it follows AUTO_VIDEO_MAX_SECONDS rather than a copy of the number.
 */
function narrationCharacterBudget(): number {
  return Math.floor(Math.max(1, autoFilmMaxSeconds() - 0.8) * 11);
}

type FridayPick<T> =
  | { row: T; reasonAr?: undefined; detail?: undefined }
  | { row: null; reasonAr: string; detail: string };

/** The source ids a Friday branch has filmed inside the reuse window. */
async function fridaySourcesFilmedRecently(branch: "dua" | "hadith"): Promise<Set<string>> {
  const since = new Date(Date.now() - FRIDAY_SOURCE_REUSE_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const rows = await supabaseServerAdminRequest<Array<{ content?: { sourceId?: string; curatedSourceId?: string } | null }>>(
    `/rest/v1/video_generation_requests?select=content&automation_key=like.${branch === "dua" ? "friday-dua" : "friday-hadith"}*&created_at=gte.${encodeURIComponent(since)}&limit=200`,
  );
  const filmed = new Set<string>();
  for (const row of rows ?? []) {
    const id = row.content?.sourceId ?? row.content?.curatedSourceId;
    if (typeof id === "string" && id) filmed.add(id);
  }
  return filmed;
}

async function getFridayHadithRow(dayIndex: number): Promise<FridayPick<HadithRow>> {
  // Search the library server-side: the Friday hadiths are a handful among thousands,
  // so scanning only the oldest rows never reached them and the whole run failed.
  //
  // This is a substring match, so it is served by hadiths_text_ar_trgm_idx (migration
  // 20261218070000) and by nothing else. Before that index the statement was a sequential scan of
  // all 36,370 rows: 8,648 ms warm and 35,603 ms cold, against the 8 s statement_timeout the REST
  // role carries. On 2026-12-18 it was cancelled with 57014 at 03:22:05Z and 03:54:00Z, seeding
  // threw on it, and both of the day's runs produced zero films. It is now 17 ms.
  const fridayFilter = encodeURIComponent("(text_ar.ilike.*الجمعة*,text_ar.ilike.*جمعة*)");
  let rows: HadithRow[];
  try {
    rows = await supabaseServerAdminRequest<HadithRow[]>(
      `/rest/v1/hadiths?select=id,book_id,hadith_number,text_ar,grade_ar,ref&published=is.true&grade_ar=not.is.null&or=${fridayFilter}&order=created_at.asc&limit=200`,
    );
  } catch (error) {
    // A failed Friday search costs the slot its Friday-specific hadith, not the day its films. The
    // slot is skipped with the reason recorded against it, and the failure is named on the run as an
    // annotation so a slow or broken query stays visible instead of being absorbed: this is a
    // recorded refusal, not a swallowed error. Zero films on 2026-12-18 is what the other shape cost.
    const reason = error instanceof Error ? error.message : String(error);
    return { row: null, reasonAr: "تعذّر البحث عن حديث الجمعة في المكتبة؛ الفتحة تُتخطى ولا يُنشر حديث عام مكانها.", detail: `the Friday hadith search failed (${reason})` };
  }
  const eligible = (rows ?? []).filter((row) =>
    row.text_ar.trim().length >= 12 && row.text_ar.length <= 360 && row.grade_ar?.trim() &&
    /(الجمعة|جمعة|يوم الجمعة|ساعة الإجابة|الصلاة على النبي)/.test(row.text_ar),
  );
  if (!eligible.length) {
    return { row: null, reasonAr: "لا يوجد حديث منشور عن يوم الجمعة بدرجة مسجّلة في المكتبة.", detail: "no published Friday hadith with a recorded grade is in the library" };
  }
  // Least recently filmed first, then rotated by the day, so the slot does not open on the same
  // hadith every Friday the way it did on 4, 11 and 18 December.
  const filmed = await fridaySourcesFilmedRecently("hadith");
  const ordered = [...eligible].sort((a, b) => Number(filmed.has(a.id)) - Number(filmed.has(b.id)));
  const offset = ((dayIndex % ordered.length) + ordered.length) % ordered.length;
  const rotated = [...ordered.slice(offset), ...ordered.slice(0, offset)];
  const budget = narrationCharacterBudget();
  const fits = rotated.find((row) => row.text_ar.trim().length <= budget);
  if (!fits) {
    // Refusing is the point: the ceiling is a measurement, not something to widen to fit the content.
    const shortest = rotated.reduce((best, row) => (row.text_ar.trim().length < best.text_ar.trim().length ? row : best), rotated[0]);
    return {
      row: null,
      reasonAr: `لا يوجد حديث جمعة يناسب مدة الفيديو: أقصر حديث متاح ${shortest.text_ar.trim().length} حرفًا والميزانية ${budget} حرفًا عند سقف ${autoFilmMaxSeconds()} ثانية. تحتاج المكتبة حديثًا أقصر أو قرارًا بمدة أطول.`,
      detail: `no Friday hadith fits the slot: the shortest of ${rotated.length} is ${shortest.text_ar.trim().length} characters against a ${budget}-character budget at the ${autoFilmMaxSeconds()}-second ceiling`,
    };
  }
  return { row: fits };
}

async function getFridayDuaRow(slotIndex: number): Promise<FridayPick<DuaRow>> {
  const rows = await supabaseServerAdminRequest<DuaRow[]>(
    "/rest/v1/duas?select=id,slug,title_ar,text_ar,occasion_ar,source_ar&published=eq.true&source_ar=not.is.null&order=created_at.asc&limit=500",
  );
  const eligible = (rows ?? []).filter((row) =>
    row.text_ar.trim().length >= 8 && row.text_ar.length <= 360 && row.source_ar?.trim() &&
    /(الجمعة|جمعة|يوم الجمعة|ساعة الإجابة)/.test([row.title_ar, row.occasion_ar, row.text_ar].filter(Boolean).join(" ")),
  );
  if (eligible.length) {
    const filmed = await fridaySourcesFilmedRecently("dua");
    const fresh = eligible.filter((row) => !filmed.has(row.id));
    if (!fresh.length) {
      return {
        row: null,
        reasonAr: `كل أدعية الجمعة في المكتبة (${eligible.length}) صُوّرت خلال ${FRIDAY_SOURCE_REUSE_DAYS} يومًا، والفتحة لا تعيد المحتوى نفسه. تحتاج المكتبة دعاء جمعة جديدًا.`,
        detail: `all ${eligible.length} Friday duas in the library were filmed within the last ${FRIDAY_SOURCE_REUSE_DAYS} days`,
      };
    }
    return { row: fresh[slotIndex % fresh.length] };
  }
  // These are explicitly editorial, general supplications—not attributed hadith.
  const editorialFridayDuas: DuaRow[] = EDITORIAL_FRIDAY_DUAS.map((item) => ({
    id: item.id,
    slug: item.slug,
    title_ar: item.titleAr,
    text_ar: item.textAr,
    occasion_ar: item.occasionAr,
    source_ar: item.sourceAr,
  }));
  // The library holds no Friday dua at all - all 48 published duas with a source mention nothing of
  // the day - so these two editorial entries are the whole pool. They are still picked by what has not
  // been filmed recently, and when both have been, the slot is skipped and named rather than repeating
  // a film the content-hash guard is going to refuse anyway.
  const filmed = await fridaySourcesFilmedRecently("dua");
  const fresh = editorialFridayDuas.filter((row) => !filmed.has(row.id));
  if (!fresh.length) {
    return {
      row: null,
      reasonAr: `لا يوجد دعاء جمعة جديد: المكتبة لا تحتوي أي دعاء ليوم الجمعة، والبديلان التحريريان صُوّرا خلال ${FRIDAY_SOURCE_REUSE_DAYS} يومًا. تحتاج المكتبة أدعية جمعة حقيقية بمصدر.`,
      detail: `the duas library has no Friday dua and both editorial stand-ins were filmed within the last ${FRIDAY_SOURCE_REUSE_DAYS} days`,
    };
  }
  return { row: fresh[slotIndex % fresh.length] };
}

async function findByAutomationKey(table: string, key: string) {
  const rows = await supabaseServerAdminRequest<ExistingRow[]>(
    `/rest/v1/${table}?automation_key=eq.${encodeURIComponent(key)}&select=id,status,automation_key&limit=1`,
  );
  return rows?.[0] ?? null;
}
function isContentHashConflict(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("video_generation_requests_content_hash_unique") ||
    message.includes("duplicate key value violates unique constraint") && message.includes("content_hash");
}

/**
 * Burn the captions with the ass filter and ask libass for complex shaping.
 *
 * Complex shaping runs HarfBuzz and applies the GPOS offsets that seat each mark on its base letter.
 * Simple shaping does not: it leaves every diacritic at the height the font designs it for
 * unpositioned fallback, which is the detached-row defect, in every Arabic category and in every
 * face. It is not a library version problem. A libass built from master with HarfBuzz 15.2.0 and
 * proven to load produces byte-identical output to the stock one, because the mode never changed.
 *
 * ffmpeg 8.0.1 exposes the shaping option on the ass filter only; its subtitles filter has no such
 * option and therefore calls ass_set_shaper(SIMPLE) itself. Both filters share init(), so fontsdir
 * resolves the vendored face exactly as before.
 */
const CAPTION_SHAPING = ":shaping=complex";

class VideoRequestLeaseLostError extends Error {
  constructor(requestId: string, detail?: string) {
    super(
      detail
        ? `Video request ${requestId} lost the compare-and-set. ${detail}`
        : `Video request ${requestId} no longer owns the processing lease.`,
    );
    this.name = "VideoRequestLeaseLostError";
  }
}

export const KIDS_SERIES_START_DAY_INDEX = dayIndex(new Date("2026-10-21T00:00:00.000Z"));

async function seedWeeklyLaylEpisodeRequest(now: Date): Promise<number> {
  // Sunday and Wednesday, one episode per slot. The key carries the slot, so the two runs in a week
  // cannot collide with each other and a rerun of either cannot mint a second row.
  const slot = laylSlotFor(now);
  if (!slot) return 0;
  const week = isoWeekKey(now);
  if (!week) return 0;

  const automationKey = "layl-weekly:season-1:" + week + ":" + slot.id;
  if (await findByAutomationKey("video_generation_requests", automationKey)) return 0;

  const latestRows = await supabaseServerAdminRequest<Array<{
    id: string;
    status: string;
    content: unknown;
    created_at: string;
  }>>(
    "/rest/v1/video_generation_requests?content->>seriesId=eq." +
      encodeURIComponent(LAYL_PROGRAM_ID) +
      "&content->>seasonNumber=eq.1&select=id,status,content,created_at&order=created_at.desc&limit=20",
  );
  const latestRow = latestRows?.[0] ?? null;
  const latestContent = latestRow?.content && typeof latestRow.content === "object" && !Array.isArray(latestRow.content)
    ? latestRow.content as Record<string, unknown>
    : {};
  const latestEpisodeNumber = Number(latestContent.episodeNumber);
  const latest = latestRow && Number.isInteger(latestEpisodeNumber)
    ? {
        episodeNumber: latestEpisodeNumber,
        status: latestRow.status,
        createdAt: latestRow.created_at,
      }
    : null;

  const episode = resolveNextScheduledLaylEpisode(now, latest);
  if (!episode) return 0;

  const narration = episode.script.trim();
  const narrationWords = countLaylNarrationWords(narration);
  if (narrationWords > LAYL_MAX_NARRATION_WORDS) {
    throw new Error(`Layl episode ${episode.number} exceeds its preflight narration budget (${narrationWords}/${LAYL_MAX_NARRATION_WORDS} words); shorten or split it before queueing.`);
  }
  const content: Record<string, unknown> = {
    renderer: "template",
    type: "layl_program_episode",
    workflow: "layl-program",
    programId: LAYL_PROGRAM_ID,
    seriesId: LAYL_PROGRAM_ID,
    seriesTitle: LAYL_PROGRAM_TITLE,
    seasonNumber: 1,
    episodeNumber: episode.number,
    episodeTitle: episode.title,
    sourceType: "editorial",
    sourceLabel: episode.referenceLabel,
    sourceUrl: episode.referenceUrl,
    editorialNote: episode.editorialNote,
    textAr: narration,
    text: narration,
    script: narration,
    prompt: narration,
    narration,
    audience: "general",
    language: "ar-EG",
    voiceProfile: LAYL_VOICE_PROFILE,
    visualTheme: LAYL_VISUAL_THEME,
    visualBackground: episode.visualBackground,
    videoFormat: "vertical",
    resolution: "1080x1920",
    maxDurationSeconds: LAYL_MAX_DURATION_SECONDS,
    platformAudience: "general",
    approvalStatus: "awaiting_automated_review",
    automationKey,
    templateBindingMode: "specialized",
    templateBindingReason: "dedicated-layl-program-renderer",
    aiMode: "layl-scripted",
    contentFormat: "weekly_program_episode",
  };
  const payload: Record<string, unknown> = {
    title: LAYL_PROGRAM_TITLE + " — الحلقة " + episode.number + ": " + episode.title,
    description: episode.description,
    category: "other",
    content,
    duration: 120,
    status: "pending",
    automation_key: automationKey,
  };
  const contentHash = videoContentHash({
    category: "other",
    sourceId: LAYL_PROGRAM_ID + ":season-1:episode-" + episode.number,
    text: narration,
    format: "vertical",
    templateVersion: VIDEO_TEMPLATE_VERSION,
    language: "ar-EG",
    style: LAYL_VISUAL_THEME,
  });
  const sourceHashValue = sourceHash({
    sourceId: LAYL_PROGRAM_ID + ":season-1:episode-" + episode.number,
    sourceUrl: episode.referenceUrl,
    text: narration,
  });
  // The length class, declared at the writer like every other row's. An episode that says nothing about its
  // length is measured against the 25-30 shorts envelope and refused for being the film it is.
  const laylLengthClass = declaredLengthClass(
    Math.max(Number(payload.duration) || 0, estimatedNarrationSeconds(narration) + 0.8),
    "other",
  );
  if (!laylLengthClass) {
    console.log("[template-video] Layl episode " + episode.number + " states no length, so it declares no length class; not seeded.");
    return 0;
  }
  payload.content = {
    ...content,
    contentHash,
    sourceHash: sourceHashValue,
    templateVersion: VIDEO_TEMPLATE_VERSION,
    longForm: laylLengthClass === "long",
  };

  if (engineConfig().dryRun) {
    console.log("[template-video] dry-run planned " + automationKey + " (" + contentHash.slice(0, 12) + ")");
    return 1;
  }

  // One film, one row - the same rule the daily loop applies at its own insert.
  //
  // This path sits outside that loop. It checked the automation key and wrote film_hash, and never
  // read it back, so two weeks that resolve to the same episode minted a second row for one film.
  // The key is per week; the film is per episode, and only the film hash can tell them apart.
  const laylFilmHash = filmHashFor(payload);
  const laylCollision = filmSeedCollision(await requestsHoldingFilm(laylFilmHash, String(payload.category ?? ""), undefined), { automationKey });
  if (laylCollision) {
    await recordBranchSkip({
      branch: String(payload.category ?? "other"),
      automationKey,
      cause: "duplicate",
      reasonAr: filmSeedCollisionReason(laylCollision, { automationKey, filmHash: laylFilmHash }),
      refusedIds: [],
      publishSlotId: null,
    });
    console.log(`[template-video] ${automationKey}: ${describeFilmSeedCollision(laylCollision, laylFilmHash)}.`);
    return 0;
  }

  try {
    await supabaseServerAdminRequest("/rest/v1/video_generation_requests", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        ...payload,
        content: declareRecitationBeforeInsert(payload.content as Record<string, unknown>, String(payload.automation_key ?? "weekly-layl")),
        ...publishSlotStamp(),
        content_hash: contentHash,
        source_hash: sourceHashValue,
        film_hash: laylFilmHash,
        provider: "template",
        template_version: VIDEO_TEMPLATE_VERSION,
      }),
    });
    console.log("[template-video] Seeded weekly Layl episode " + episode.number + " for " + week + "; social publishing is disabled.");
    return 1;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const duplicateAutomationKey =
      message.includes("duplicate key value violates unique constraint") &&
      message.toLowerCase().includes("automation_key");
    if (isContentHashConflict(error) || duplicateAutomationKey) {
      console.info("[template-video] Weekly Layl request already exists for " + week + "; skipped duplicate.");
      return 0;
    }
    console.error("[template-video] Weekly Layl scheduling failed safely:", message.slice(0, 500));
    return 0;
  }
}

// Exported so the weekly path can be exercised directly: a schedule that fires once a week cannot be
// proved by reading it, and running the whole seeder to reach this function drags in every other branch.
export async function seedWeeklyHadyEpisodeRequest(now: Date): Promise<number> {
  if (now.getUTCDay() !== 4) return 0;
  const week = isoWeekKey(now);
  if (!week) return 0;
  const automationKey = "hady-weekly:season-1:" + week;
  if (await findByAutomationKey("video_generation_requests", automationKey)) return 0;

  const latestRows = await supabaseServerAdminRequest<Array<{ status: string; content: unknown; created_at: string }>>(
    "/rest/v1/video_generation_requests?content->>hadyShowId=eq." + encodeURIComponent(HADY_SHOW.id) +
      "&select=status,content,created_at&order=created_at.desc&limit=1",
  );
  const latestRow = latestRows?.[0] ?? null;
  const latestContent = latestRow?.content && typeof latestRow.content === "object" && !Array.isArray(latestRow.content)
    ? latestRow.content as Record<string, unknown> : {};
  const latestWeek = Number(latestContent.week);
  const latest = latestRow && Number.isInteger(latestWeek)
    ? { episodeNumber: latestWeek, status: latestRow.status, createdAt: latestRow.created_at } : null;
  const episode = resolveNextScheduledHadyEpisode(now, latest);
  if (!episode) return 0;

  const source = await resolveVideoSource(episode.sourceKind, episode.sourceId);
  if (!source) {
    console.error("[template-video] Hady source " + episode.sourceId + " is missing or unpublished; episode not seeded.");
    return 0;
  }
  const background = backgroundForTheme(episode.theme);
  const ids = ["hook", "advice", "story", "reflection", "closing"] as const;
  const segments = ids.map((id, index) => ({
    id,
    text: episode[id],
    ...(index === 2 ? { sourceRefs: [{ kind: episode.sourceKind, reference: source.id, verified: true }] } : {}),
  }));
  // The approval is produced here, per episode, and it carries what the gate measured and what it
  // could not. A week with a segment resting on nothing refuses on its own record and no other
  // week is affected.
  const approval = approveHadyEpisodeForRender({
    week: episode.week,
    sourceId: hadyEpisodeSourceId(segments),
    segments,
    corpus: mushafCorpus(),
    humanReviews: HADY_EPISODE_REVIEWS,
    season: measureHadySeason(mushafCorpus()),
    now,
  });
  if (!approval.approved) {
    // A refusal is written down, not only logged. Returning here used to leave no row at all, so a
    // refused Thursday looked exactly like a Thursday on which nothing ran - and the seed runs with
    // nobody watching. The row carries the gate's own refusal record, so the admin can show which
    // week refused and why, and the row is 'cancelled' so nothing downstream can pick it up: the
    // worker claims 'pending', the publisher reads the queue, and neither ever selects this status.
    console.log("[template-video] Hady week " + episode.week + " is not approved for rendering: " + approval.reason);
    if (engineConfig().dryRun) {
      console.log("[template-video] dry-run planned refusal record " + automationKey + ":refused");
      return 1;
    }
    try {
      const script = segments.map((segment) => segment.text).join("\n\n");
      const refusalDescription = approval.reason.slice(0, 900);
      // The refusal row carries the film's own text, so it carries the film's hash for the same reason
      // every other seed does: a row without one is invisible to the duplicate guard, which reads
      // film_hash and treats a null as "no film here".
      const refusalContent = {
        renderer: "template",
        type: "hady_episode",
        workflow: "hady-program",
        hadyShowId: HADY_SHOW.id,
        hadyRefused: true,
        hadyReview: approval.record,
        week: episode.week,
        theme: episode.theme,
        sourceType: "editorial",
        sourceLabel: "برنامج دقيقتين مع هادي — نص محرر راجع مصدره",
        sourceUrl: source.sourceUrl,
        sourceId: source.id,
        textAr: script,
        text: script,
        script,
        prompt: script,
        aiMode: "hady_program",
        audience: "general",
        visualTheme: "calm",
        visualBackground: background,
        videoFormat: "vertical",
        resolution: "1080x1920",
        publicPath: "/videos",
        language: "ar-EG",
        automationKey: automationKey + ":refused",
      };
      await supabaseServerAdminRequest("/rest/v1/video_generation_requests", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          title: episode.titleAr + " (مرفوضة من فحص المصدر)",
          description: refusalDescription,
          category: "other",
          content: declareRecitationBeforeInsert(refusalContent, automationKey + ":refused"),
          film_hash: filmHashFor({ category: "other", description: refusalDescription, content: refusalContent }),
          duration: 120,
          status: "cancelled",
          automation_key: automationKey + ":refused",
          provider: "template",
          template_version: VIDEO_TEMPLATE_VERSION,
          error_message: refusalDescription,
        }),
      });
      console.log("[template-video] Recorded the refusal of Hady week " + episode.week + " as a cancelled row.");
      return 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("duplicate key value violates unique constraint") && message.toLowerCase().includes("automation_key")) return 0;
      console.error("[template-video] Recording the Hady refusal failed; the refusal is still in this log:", message.slice(0, 500));
      return 0;
    }
  }
  const review = approval.record;
  console.log("[template-video] Hady week " + episode.week + " approved by " + review.approvedBy.kind + ": " + review.measured.summary);
  console.log("[template-video] Hady week " + episode.week + " limits: " + review.measured.limits);
  const hadyEpisode = {
    week: episode.week,
    titleAr: episode.titleAr,
    theme: episode.theme,
    background,
    segments,
    review,
  } as HadyEpisode;
  const known = new Set(Object.values(SHOW_TOPIC_BACKGROUNDS).flatMap((entry) => [entry.primary, ...entry.alternates]));
  const check = validateHadyEpisodeForProduction(hadyEpisode, known);
  if (!check.ok) {
    console.error("[template-video] Hady episode " + episode.week + " failed validation; not seeded: " + check.errors.join(" | "));
    return 0;
  }
  const script = hadyEpisode.segments.map((segment) => segment.text).join("\n\n");
  const content: Record<string, unknown> = {
    renderer: "template",
    type: "hady_episode",
    workflow: "hady-program",
    hadyShowId: HADY_SHOW.id,
    hadyEpisode,
    hadySourceReference: { category: episode.sourceKind, id: source.id, label: source.sourceLabel, url: source.sourceUrl },
    hadyReview: review,
    week: episode.week,
    theme: episode.theme,
    sourceType: "editorial",
    sourceLabel: "برنامج دقيقتين مع هادي — نص محرر راجع مصدره",
    sourceUrl: source.sourceUrl,
    sourceId: source.id,
    textAr: script,
    text: script,
    script,
    prompt: script,
    aiMode: "hady_program",
    voiceProfile: HADY_SHOW.host.hostVoiceProfile,
    audience: "general",
    visualTheme: "calm",
    visualBackground: background,
    maxDurationSeconds: HADY_MAX_VIDEO_SECONDS,
    videoFormat: "vertical",
    resolution: "1080x1920",
    publicPath: "/videos",
    language: "ar-EG",
    automationKey,
    templateBindingMode: "specialized",
    templateBindingReason: "dedicated-hady-program-renderer",
  };
  // Declared here for the same reason as every other row: a Hady episode is minutes long, and a row that says
  // nothing is measured against the 25-30 shorts envelope and refused for being an episode.
  const hadyLengthClass = declaredLengthClass(
    Math.max(120, estimatedNarrationSeconds(script) + 0.8),
    "other",
  );
  if (!hadyLengthClass) {
    console.log("[template-video] Hady week " + episode.week + " states no length, so it declares no length class; not seeded.");
    return 0;
  }
  const contentHash = videoContentHash({ category: "other", sourceId: source.id, text: script, format: "vertical", templateVersion: VIDEO_TEMPLATE_VERSION, language: "ar-EG", style: "calm" });
  const sourceHashValue = sourceHash({ sourceId: source.id, sourceUrl: source.sourceUrl, text: script });
  if (engineConfig().dryRun) {
    console.log("[template-video] dry-run planned " + automationKey);
    return 1;
  }

  // One film, one row - the same rule the daily loop applies at its own insert, and the same gap the
  // Layl path had: this function checked the automation key, wrote film_hash, and never read it back.
  // A week that resolves to an episode already filmed is not a second film.
  const hadyFilmContent = {
    ...content,
    contentHash,
    sourceHash: sourceHashValue,
    templateVersion: VIDEO_TEMPLATE_VERSION,
    longForm: hadyLengthClass === "long",
  };
  const hadyFilmHash = filmHashFor({ category: "other", description: episode.descriptionAr, content: hadyFilmContent });
  const hadyCollision = filmSeedCollision(await requestsHoldingFilm(hadyFilmHash, "other", undefined), { automationKey });
  if (hadyCollision) {
    await recordBranchSkip({
      branch: "other",
      automationKey,
      cause: "duplicate",
      reasonAr: filmSeedCollisionReason(hadyCollision, { automationKey, filmHash: hadyFilmHash }),
      refusedIds: [],
      publishSlotId: null,
    });
    console.log(`[template-video] ${automationKey}: ${describeFilmSeedCollision(hadyCollision, hadyFilmHash)}.`);
    return 0;
  }
  try {
    await supabaseServerAdminRequest("/rest/v1/video_generation_requests", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        title: episode.titleAr,
        description: episode.descriptionAr,
        category: "other",
        content: declareRecitationBeforeInsert(
          { ...content, contentHash, sourceHash: sourceHashValue, templateVersion: VIDEO_TEMPLATE_VERSION, longForm: hadyLengthClass === "long" },
          automationKey,
        ),
        film_hash: hadyFilmHash,
        ...publishSlotStamp(),
        duration: 120,
        status: "pending",
        automation_key: automationKey,
        content_hash: contentHash,
        source_hash: sourceHashValue,
        provider: "template",
        template_version: VIDEO_TEMPLATE_VERSION,
      }),
    });
    console.log("[template-video] Seeded weekly Hady episode " + episode.week + " for " + week + ".");
    return 1;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (isContentHashConflict(error) || (message.includes("duplicate key value violates unique constraint") && message.toLowerCase().includes("automation_key"))) return 0;
    console.error("[template-video] Weekly Hady scheduling failed safely:", message.slice(0, 500));
    return 0;
  }
}

/**
 * A batch run must cover every video type we ship, not one rotating category
 * (2026-12-02 owner instruction). The order is fixed so a batch always produces
 * Quran, Hadith, Dua, Adhkar, a verified story and a kids episode.
 */
/**
 * How many times the social handoff may fail before the row stops being retried.
 *
 * A transient failure - a fetch that timed out, a provider that answered 5xx - deserves a few tries.
 * A deterministic one does not: "spawn ffmpeg ENOENT" cannot become true on the same runner, and a
 * render whose caption font was substituted will draw the same boxes every time. Those stop after
 * one attempt, with the reason recorded once, instead of spending five attempts on a gate that
 * cannot pass.
 */
const SOCIAL_QUEUE_ENQUEUE_MAX_ATTEMPTS = 5;
const SOCIAL_QUEUE_ENQUEUE_DETERMINISTIC = /ENOENT|ENOTFOUND|not found|drew boxes|substitut/i;

/**
 * The modes an all-types batch may draw from - the vocabulary, not a day's plan.
 *
 * This used to be read by position (`ALL_TYPE_VIDEO_MODES[i]`) to decide which type the i-th film of a
 * batch would make, which is the mapping the grid replaced: a position is not a family, and the same film
 * was a different family depending on which side counted. Nothing indexes it now; the day's plan comes from
 * `gridModesForWeekday`. It stays exported because it is the set of types the studio has rows for, and a
 * test holds that set together.
 */
export const ALL_TYPE_VIDEO_MODES = allTypeModes(process.env.DAILY_VIDEO_PROGRAM === "quran-adhkar-series");


function cairoDateKeyFor(value: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(value);
}

/**
 * The Cairo wall-clock minute of an instant.
 *
 * Used to ask whether a time a row names is a time the schedule actually holds. The timezone database
 * answers, not an offset constant: Egypt observes daylight saving again, so a flat +2h reads every summer
 * hour wrong and would make a correct schedule look like one that does not contain its own slots.
 */
function cairoMinuteOfDayFor(value: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(value);
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
  // Some engines answer "24" at midnight when hourCycle is h23.
  return (pick("hour") % 24) * 60 + pick("minute");
}

/**
 * The slots a person has already filled, keyed by Cairo date and minute.
 *
 * The seeder and a placement write to the same schedule and never consulted each other: nothing asked
 * whether the minute it was about to fill already held a row. On 2026-12-26 that was three posts inside
 * five minutes, and a clay episode placed by hand at 20:00 on 28 December sat where the seeder would put
 * a quran film the same minute - two rows due together, racing for one channel.
 *
 * Published counts as taken. A slot whose film already went out is more clearly occupied than one that
 * is waiting, and re-seeding it would produce a second film for a minute that has had its post.
 */
async function takenSlotKeys(now: Date): Promise<Set<string>> {
  const midnight = new Date(now.getTime() - cairoMinuteOfDayFor(now) * 60_000);
  const from = new Date(midnight.getTime() - 24 * 60 * 60_000).toISOString();
  const to = new Date(midnight.getTime() + 3 * 24 * 60 * 60_000).toISOString();
  const rows = await supabaseServerAdminRequest<Array<{ scheduled_at: string | null }>>(
    `/rest/v1/social_publish_queue?scheduled_at=gte.${encodeURIComponent(from)}&scheduled_at=lt.${encodeURIComponent(to)}&status=in.(queued,processing,partial,published)&select=scheduled_at&limit=200`,
  ).catch((error) => {
    // A read that failed is not an empty schedule. Seeding on top of an unread queue is the collision
    // this function exists to prevent, so the caller is told and the run keeps the behaviour it had.
    console.warn("[video-worker] could not read the filled slots; the collision check is off for this run: " + (error instanceof Error ? error.message : String(error)));
    return null;
  });
  if (!rows) return new Set();
  const taken = new Set<string>();
  for (const row of rows) {
    if (!row.scheduled_at) continue;
    const at = new Date(row.scheduled_at);
    if (Number.isNaN(at.getTime())) continue;
    taken.add(cairoDateKeyFor(at) + ":" + cairoMinuteOfDayFor(at));
  }
  return taken;
}

function isCairoFriday(value: Date): boolean {
  return new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Cairo", weekday: "short" }).format(value) === "Fri";
}

/**
 * The requests that already hold a film with this hash.
 *
 * A read, not a write: the guard needs the rows before it can refuse, and the seeder's own insert is
 * the only place a request is created on this path. Bounded to five because the refusal names one
 * film and four others cannot change the answer.
 */
async function requestsHoldingFilm(filmHash: string, category: string, signal?: AbortSignal): Promise<SeedFilmRow[]> {
  throwIfVideoLeaseAborted(signal);
  const rows = await supabaseServerAdminRequest<SeedFilmRow[]>(
    `/rest/v1/video_generation_requests?film_hash=eq.${encodeURIComponent(filmHash)}&select=id,title,status,automation_key&limit=5`,
    signal ? { signal } : undefined,
  );
  const hashed = Array.isArray(rows) ? rows : [];
  // The rows the hash cannot see: seeded before the factory wrote film_hash (#1446, 2026-12-20), or
  // written by a path that never set it. The studio guard reads them and recomputes their identity
  // (#1425); this one read the hash alone, so a film that predates the column was invisible to it and
  // the second seed was allowed. Same reader, same answer, both paths.
  const unhashed = category
    ? await supabaseServerAdminRequest<UnhashedFilmRow[]>(
        `/rest/v1/video_generation_requests?film_hash=is.null&category=eq.${encodeURIComponent(category)}&select=id,title,status,automation_key,category,content&order=created_at.desc&limit=200`,
        signal ? { signal } : undefined,
      )
    : null;
  const recomputed = rowsHoldingFilm(Array.isArray(unhashed) ? unhashed : [], filmHash);
  const seen = new Set(hashed.map((row) => row.id));
  return [...hashed, ...recomputed.filter((row) => !seen.has(row.id))];
}

/**
 * The films a category already holds, as film hashes, for the pool walk.
 *
 * One read per slot rather than one per candidate: the adhkar pool is a few dozen rows and each
 * candidate's hash is computed here from the same reader the insert uses, so the walk costs one
 * bounded query instead of a query per dhikr. A failed film is not in the set - it may be seeded again.
 */
async function filmedFilmHashes(category: string, signal?: AbortSignal): Promise<Set<string>> {
  return new Set((await filmedFilmDates(category, signal)).keys());
}

/**
 * Every film a category already has, keyed by film hash, with the day it was filmed.
 *
 * A set answers "has this been filmed"; the queue needs "when". Two dhikr both filmed is not the
 * same state as two dhikr filmed yesterday and two filmed three weeks ago, and the channel shows
 * the difference: a repeat three weeks old is invisible, yesterday's is glaring. The date kept here
 * is the newest request that carries the hash, because that is the film a viewer would have seen
 * most recently.
 */
async function filmedFilmDates(category: string, signal?: AbortSignal): Promise<Map<string, string>> {
  throwIfVideoLeaseAborted(signal);
  const rows = await supabaseServerAdminRequest<Array<{ film_hash: string | null; status: string | null; created_at: string | null }>>(
    `/rest/v1/video_generation_requests?category=eq.${encodeURIComponent(category)}&film_hash=not.is.null&select=film_hash,status,created_at&order=created_at.desc&limit=1000`,
    signal ? { signal } : undefined,
  );
  const filmed = new Map<string, string>();
  for (const row of rows ?? []) {
    const hash = typeof row.film_hash === "string" ? row.film_hash.trim() : "";
    if (!hash || !isLiveFilmStatus(row.status)) continue;
    const at = typeof row.created_at === "string" ? row.created_at : "";
    if (!filmed.has(hash) || (at && at > (filmed.get(hash) ?? ""))) filmed.set(hash, at);
  }
  return filmed;
}

/**
 * How long a dhikr rests before it may be filmed again.
 *
 * The pool is small and the channel wants two adhkar films a day, so a repeat is going to happen.
 * The question is which repeat: the same dhikr three weeks apart reads as a series, the same dhikr
 * two days apart reads as a mistake. Fourteen days is the owner's line, set on 30 December 2026
 * when he ruled out lowering the media gate's floor and ruled out back-to-back repeats in the same
 * breath - the pool had to be widened, and until it was, the queue had to choose better from what
 * it already had rather than open on yesterday's film.
 */

/**
 * The film an adhkar candidate would become, read the way the request itself will be read.
 *
 * The words live in `textAr` and the source in `sourceId` (a corpus row) or `curatedSourceId` (a
 * curated entry) - the same split the payload below writes, so the walk and the insert cannot
 * disagree about which film a dhikr is.
 */
function adhkarCandidateFilmHash(row: { id?: unknown; text?: unknown }): string {
  const id = typeof row.id === "string" ? row.id.trim() : "";
  const isCorpusRow = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
  return filmHashFor({
    category: "adhkar",
    description: "",
    content: {
      ...(isCorpusRow ? { sourceId: id } : { curatedSourceId: id }),
      textAr: String(row.text ?? ""),
    },
  });
}

function programScheduledAtForSlot(slot: number, friday = false): string {
  const date = cairoDateKeyFor(new Date());
  const [year, month, day] = date.split("-").map(Number);
  // The day's times come from the grid, so the slot this names and the minute the grid publishes at are the
  // same fact. Friday's 11:30 and 13:30 are grid rows now rather than an array only this file held.
  const times = gridMinutesForWeekday(friday ? 5 : cairoWeekdayFor(new Date()));
  const minuteOfDay = times[slot] ?? times[0] ?? 0;
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;
  // Egypt observes daylight saving again, so Cairo is UTC+03:00 from the last Friday of April to the
  // last Thursday of October. This used to subtract a flat two hours, which put every programme row an
  // hour late in summer; the slot matcher then accepted it as the same slot, so nothing reported it.
  // The conversion is the publisher's own, so the worker and the publisher cannot disagree.
  return cairoWallClockToUtc({ year, month, day, hour, minute }).toISOString();
}

/** The Cairo weekday, 0 = Sunday, which is the column studio_publish_slots stores. */
function cairoWeekdayFor(value: Date): number {
  const short = new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Cairo", weekday: "short" }).format(value);
  return Math.max(0, ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(short));
}

/** A Cairo minute of the day as HH:MM, for a log line a person can read. */
function minuteLabel(minuteOfDay: number): string {
  const minute = ((Math.round(minuteOfDay) % 1440) + 1440) % 1440;
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

/**
 * What the owner set for today: which types make the day, and the publish times each type set.
 *
 * Two reads, both failing to an empty answer rather than a throw. A failed read here must leave the day
 * exactly as it was - the factory ran four films a day for weeks before these tables existed, and a
 * misconfigured studio read is not a reason for it to stop.
 */
async function loadStudioDayPlan(now: Date): Promise<{
  dayTypes: string[] | null;
  typedMinutes: Map<string, number[]>;
  targets: Map<string, number>;
}> {
  try {
    const [dayRows, slotRows, settingRows] = await Promise.all([
      supabaseServerAdminRequest<Array<{ type_slugs: string[] | null }>>(
        `/rest/v1/studio_programme_days?day=eq.${cairoDateKeyFor(now)}&select=type_slugs&limit=1`,
      ),
      supabaseServerAdminRequest<Array<{ type_slug: string | null; weekday: number | null; time_local: string | null; active: boolean | null }>>(
        "/rest/v1/studio_publish_slots?select=type_slug,weekday,time_local,active&active=eq.true",
      ),
      supabaseServerAdminRequest<Array<{ type_slug: string; daily_target: number | null; active: boolean | null }>>(
        "/rest/v1/studio_type_settings?select=type_slug,daily_target,active",
      ),
    ]);
    const targets = new Map<string, number>();
    for (const row of settingRows ?? []) {
      if (row.active === false) continue;
      if (typeof row.daily_target === "number") targets.set(row.type_slug, row.daily_target);
    }
    return {
      dayTypes: dayRows?.[0]?.type_slugs ?? null,
      targets,
      typedMinutes: typedMinutesForWeekday(
        (slotRows ?? []).map((row) => ({
          type_slug: row.type_slug ?? "",
          weekday: row.weekday,
          time_local: row.time_local,
          active: row.active,
        })),
        cairoWeekdayFor(now),
      ),
    };
  } catch (error) {
    console.warn(
      "[video-worker] could not read the studio day plan; the programme runs exactly as it did:",
      error instanceof Error ? error.message : error,
    );
    return { dayTypes: null, typedMinutes: new Map(), targets: new Map() };
  }
}

/**
 * The studio type a dispatch declared, when the scheduler sent one.
 *
 * The scheduler already knows which type each of the programme's positions makes, because it uses that
 * to pick the position's generation lead. It now sends the slug with the dispatch, so the worker does not
 * have to infer the type from a minute and the two cannot disagree about what a slot is for.
 */
function declaredSlotContentMode(): number | null {
  const slug = (process.env.SLOT_CONTENT_TYPE ?? "").trim();
  if (!slug) return null;
  for (const [mode, value] of Object.entries(PROGRAMME_MODE_TYPES)) {
    if (value === slug) return Number(mode);
  }
  // The scheduler sends the grid's family name, and kids has no studio type row to find it by. Without
  // this line a kids slot's declared type was dropped and the run fell back to the minute - which now
  // answers the same thing, but only by luck, and a dispatch that carries a type should be obeyed.
  for (const candidate of [0, 1, 2, 3, 4, 5]) {
    if (familyForMode(candidate) === slug) return candidate;
  }
  return null;
}

/**
 * What an empty adhkar slot says about why it is empty.
 *
 * "N dhikr are too short" was the whole sentence until 2027-01-01, and it named one side of the window
 * only. A dhikr that is past the ceiling at every count its own text states is not short, and the person
 * reading a skipped slot needs to know which side the pool ran out of - the two call for different
 * answers, one about the corpus and one about the envelope.
 */
export function adhkarWindowShortageSentence(
  total: number,
  refusals: Partial<Record<AdhkarWindowRefusal, number>>,
): string {
  const parts: string[] = [];
  const below = refusals["cannot-reach-floor"] ?? 0;
  const above = refusals["overshoots-ceiling"] ?? 0;
  const noCount = refusals["no-stated-count"] ?? 0;
  const noText = refusals["no-text"] ?? 0;
  if (below > 0) parts.push(`${below} لا يبلغ حد الفيلم ولو بتكراره العدد الذي يذكره نصه`);
  if (above > 0) parts.push(`${above} يتجاوز سقف الفيلم بأول تكرار يبلغ حده`);
  if (noCount > 0) parts.push(`${noCount} قصير ولا يذكر عددًا يُكرَّر به`);
  if (noText > 0) parts.push(`${noText} بلا نص`);
  const opening = `${total} ذكر لا يصير فيلمًا داخل نافذة ${AUTO_FILM_MIN_SECONDS}-${AUTO_FILM_MAX_SECONDS} ثانية`;
  return parts.length > 0 ? `${opening}: ${parts.join("، و")}` : opening;
}

/**
 * The first dhikr in the rotation that can become a film: unfilmed, and long enough after the repetitions
 * its own text states.
 *
 * Shared by the adhkar branch and the supply probe so the two cannot answer differently: a probe that
 * said "there is a dhikr" while the branch refused every candidate would fill nothing and record nothing.
 */
export function pickAdhkarCandidate<T>(
  pool: readonly T[],
  filmed: ReadonlySet<string>,
  candidates: readonly number[],
  options: { filmedAt?: ReadonlyMap<string, string>; reuseAfterDays?: number; now?: Date } = {},
) {
  // The decision itself lives in adhkar-reuse.ts, where it can be tested on its boundary. This
  // wrapper supplies the two things only the worker knows: which film a dhikr becomes, and whether
  // its stated count lands inside the media gate's window - the floor and the ceiling both, because a
  // count chosen only to clear the floor is the count that overshoots the ceiling.
  const filmedAt = options.filmedAt ?? new Map([...filmed].map((hash) => [hash, new Date().toISOString()] as const));
  return pickAdhkarWithReuse(pool, candidates, {
    filmHash: (row) => adhkarCandidateFilmHash(row as { id?: unknown; text?: unknown }),
    filmedAt,
    repetitionsFor: (row) =>
      adhkarRepetitionsInWindow({
        text: String((row as { text?: unknown }).text ?? ""),
        statedCount: Number((row as { count?: number }).count ?? 1),
        floorSeconds: AUTO_FILM_MIN_SECONDS,
        ceilingSeconds: AUTO_FILM_MAX_SECONDS,
      }),
    ...(options.reuseAfterDays === undefined ? {} : { reuseAfterDays: options.reuseAfterDays }),
    ...(options.now === undefined ? {} : { now: options.now }),
  });
}

/**
 * Whether the type a slot is scheduled to make still has anything to film.
 *
 * The question is asked before the slot is made, because the branch that answers it also records a skip
 * and gives the slot up. The reads are the branch's own reads - the next unfilmed chapter, the next
 * unspoken window, the adhkar pool walked by the same picker - so an answer of "nothing" here is the
 * answer the branch would have reached one step later.
 */
async function slotTypeSupply(input: {
  mode: number;
  day: number;
  slotPosition: number;
  publishMinuteOfDay: number;
  signal?: AbortSignal;
}): Promise<{ available: boolean | null; reasonAr: string }> {
  const seriesProgram = process.env.DAILY_VIDEO_PROGRAM === "quran-adhkar-series";
  if (input.mode === 0) {
    const fridayProgram = seriesProgram && isCairoFriday(new Date());
    const seedDayKey = cairoDayKey(programScheduledAtForSlot(input.slotPosition)) ?? cairoDateKeyFor(new Date());
    const spokenFor = await quranWindowsSpokenFor(seedDayKey, input.signal);
    const window = !fridayProgram && quranWindowFilmsEnabled()
      ? await nextBundledQuranWindow(spokenFor)
      : null;
    const surahId = fridayProgram ? (await getFridayQuranRow()).surah_id : window?.surahId ?? (await nextBundledQuranSurah(spokenFor));
    if (surahId === null) {
      return {
        available: false,
        reasonAr: `لا توجد سورة متاحة: السور المحفوظة في المستودع (${BUNDLED_QURAN_SURAH_IDS.length}) صُوّرت كلها مرة واحدة`,
      };
    }
    const surahContent = await bundledQuranSurahContent(surahId);
    if (!surahContent) {
      return { available: false, reasonAr: `لا توجد تلاوة محفوظة لسورة رقم ${surahId} في المستودع` };
    }
    return { available: true, reasonAr: "" };
  }
  if (input.mode === 3) {
    const adhkarType = seriesProgram ? (input.publishMinuteOfDay < 12 * 60 ? "morning" : "evening") : "general";
    const probeKey = `adhkar-probe:${input.day}:${input.slotPosition}`;
    const sources = await listVideoSources("adhkar");
    const curated = sources.length ? null : await narratableCuratedSources("adhkar");
    const pool: Array<{ id?: unknown; text?: unknown; title?: string; sourceUrl?: string; sourceLabel?: string; grade?: string | null }> =
      sources.length
        ? dropEditorialAdhkarSources(sources.map((entry) => resolveAdhkarEntry(entry)), ADHKAR_EDITORIAL_BRIEFS, probeKey)
        : dropEditorialAdhkarSources(curated!.usable, ADHKAR_EDITORIAL_BRIEFS, probeKey);
    if (!pool.length) {
      return {
        available: false,
        reasonAr: curated && curated.refused.length
          ? "كل مصادر الأذكار المتاحة بلا مرجع في المكتبة"
          : "مكتبة المصادر فارغة لهذا الفرع",
      };
    }
    let candidates: number[];
    try {
      candidates = adhkarSlotCandidates(pool as never, input.day, input.slotPosition, adhkarType);
    } catch {
      return { available: false, reasonAr: `لا يوجد ذكر في المكتبة صالح لوقت ${adhkarType}` };
    }
    const pick = pickAdhkarCandidate(pool, await filmedFilmHashes("adhkar", input.signal), candidates);
    if (pick.row) return { available: true, reasonAr: "" };
    return {
      available: false,
      reasonAr: pick.tooShortForFloor > 0
        ? adhkarWindowShortageSentence(pick.tooShortForFloor, pick.refusals)
        : `كل أذكار هذه الفتحة (${candidates.length}) لها فيلم بالفعل`,
    };
  }
  // Hadith, dua and story are asked the one question this worker can answer for them without copying
  // their branch's rules: does the family still hold a pool with an entry in it? Their branches pick by
  // rotation rather than by film hash, so "has anything left to film" is not something a probe here can
  // answer without being a second copy of the branch - and the branch records its own skip when it finds
  // nothing, so an optimistic answer costs a recorded skip rather than a silent empty slot.
  const probeCategory = input.mode === 1 ? "hadith" : input.mode === 2 ? "dua" : input.mode === 4 ? "story" : null;
  if (probeCategory) {
    const sources = await listVideoSources(probeCategory);
    const curated = sources.length ? null : await narratableCuratedSources(probeCategory);
    const rows = sources.length ? sources : (curated?.usable ?? []);
    const pool = probeCategory === "story" ? filterGeneralStorySources(rows as never) : rows;
    if (!pool.length) {
      return {
        available: false,
        reasonAr: curated && curated.refused.length
          ? `كل مداخل ${probeCategory} المتاحة لا تصلح لفيلم (${curated.refused.length} مرفوض)`
          : `مكتبة ${probeCategory} فارغة`,
      };
    }
    return { available: true, reasonAr: "" };
  }
  // Kids has no probe here, and "I cannot tell" is its own answer: the branch makes the film or records
  // why it could not, and nothing is invented to fill the slot. Null means exactly that - not "no".
  return { available: null, reasonAr: "" };
}

/**
 * The type this slot is made as, and the record of the substitution when it is not the one it was for.
 *
 * Null means the slot keeps its own type - either because that type has something to film, or because
 * nothing else does and the branch itself will record the shortage on the slot's card.
 */
async function resolveSlotTypeFallback(input: {
  intendedMode: number;
  day: number;
  slotPosition: number;
  publishMinuteOfDay: number;
  signal?: AbortSignal;
}): Promise<SlotTypeFallback | null> {
  const supply = await slotTypeSupply({ ...input, mode: input.intendedMode });
  // "No" is the only answer that moves the slot. A family whose supply this worker cannot establish keeps
  // its slot: its own branch will make the film or record why it could not, and a substitute chosen on a
  // guess would change what the channel publishes without anyone deciding it.
  if (supply.available !== false) return null;
  for (const candidate of slotTypeFallbackCandidates(input.intendedMode)) {
    const candidateSupply = await slotTypeSupply({ ...input, mode: candidate });
    // Only a family that answered "there is something to film" may fill the slot. "I cannot tell" is not a
    // yes: the old chain was Quran and adhkar only, so a slot that ran out fell back to Quran by default,
    // and a default is what put a Quran film in another family's slot without anyone choosing it.
    if (candidateSupply.available !== true) continue;
    return describeSlotTypeFallback({
      fromMode: input.intendedMode,
      toMode: candidate,
      fromReasonAr: supply.reasonAr,
    });
  }
  return null;
}

export async function seedAutomatedVideoRequests(
  batchSize = BATCH_SIZE,
  options: { allTypes?: boolean; signal?: AbortSignal } = {},
) {
  const signal = options.signal;
  const allTypes = options.allTypes === true;
  const seriesProgramEnabled = process.env.DAILY_VIDEO_PROGRAM === "quran-adhkar-series";
  if (process.env.AUTO_VIDEO_ENABLED?.toLowerCase() === "false") return 0;
  if (await isVideoGenerationPaused()) return 0;
  // A dispatch names one slot. That makes this run a film for that slot's minute, not a batch for the
  // programme's minutes, and it is what stops a dispatch from seeding films at times the slot does
  // not own. Null when this is the worker's own run, which keeps the programme exactly as it was.
  // Read after the pause check, so a paused run costs no query.
  const dispatchedSlot = await loadDispatchedSlot();
  const now = new Date();
  const quotaTimeZone = process.env.PROMO_VIDEO_TIMEZONE?.trim() || DEFAULT_PUBLISH_TIME_ZONE;
  const quotaWindow = resolveZonedDailyVideoQuotaWindow(now, quotaTimeZone);
  const day = resolveSeriesDayIndex(now, quotaWindow.dayIndex);
  const fridayProgramEnabled = seriesProgramEnabled && isCairoFriday(now);
  let created = seriesProgramEnabled ? 0 : await seedWeeklyLaylEpisodeRequest(now);
  // Rows refused because the text is a note about the video rather than content for it. Counted and
  // printed so a silent pool of briefs shows up as a number instead of as nothing being made.
  let refusedAsBrief = 0;
  /** Films refused because the narration would have spoken the verse. Counted and said once, like the brief refusals. */
  let refusedAsVerseSpeech = 0;
  // A slot whose Cairo-day automation key already exists is skipped on purpose: the key is what stops
  // two windows from making the same film twice. It used to be skipped silently, which made a window
  // that seeded nothing look identical to a window whose branches all failed. Counted and printed so
  // "Seeded 0" carries its reason.
  let duplicateSlots = 0;
  // The هادي season seeds on Thursdays whatever the daily programme is set to. This call used to sit
  // behind `!seriesProgramEnabled`, the same guard the weekly Layl episode has, which reads as "the
  // daily programme replaces the weekly series". For هادي that reading is wrong twice over: the season
  // has a published start (24 December 2026, week 1) that the owner expects to run, and the guard was
  // inverted in effect - the seed was skipped exactly while the programme was running normally, which
  // is the normal state, so it would never have fired at all. seedWeeklyHadyEpisodeRequest limits
  // itself: Thursday only, one row per ISO week by automation key, and the gate refuses a week whose
  // record does not measure. One extra weekly film is the whole cost.
  created += await seedWeeklyHadyEpisodeRequest(now);

  // Daily quota keys and inventory are scoped to the resolved Cairo local day so UTC
  // midnight cannot reset the generation cap early or late.
  // Urgent admin "Run Now" may bypass time-of-day pacing, but never the daily quota.
  const quotaDayStartIso = encodeURIComponent(quotaWindow.startIso);
  const quotaNextDayStartIso = encodeURIComponent(quotaWindow.nextStartIso);
  // The second query here counted promo rows by their publish-date keys, because this worker was
  // the thing that seeded them. It no longer seeds one (19 Dec 2026): a promo is rendered from the
  // library, so there is no promo key for a campaign to slip past the daily ceiling. Rows of that
  // shape already in the table are still counted, because this query is the table.
  const dailyRows = await supabaseServerAdminRequest<Array<{ id: string; status: string; automation_key: string | null; category: string | null }>>(
    `/rest/v1/video_generation_requests?created_at=gte.${quotaDayStartIso}&created_at=lt.${quotaNextDayStartIso}&select=id,status,automation_key,category&limit=1000`,
  );
  const quotaInventoryRows = [...new Map(
    (dailyRows ?? []).map((row) => [row.id, row] as const),
  ).values()];
  if ((dailyRows ?? []).length >= 1000 || quotaInventoryRows.length >= 1000) {
    throw new Error(
      "Daily video quota inventory reached 1,000 rows; refusing to seed requests from a truncated slot history.",
    );
  }
  // The weekly long-form Layl episode is editorial programming, not one of the
  // three short-form video slots. All other manual, standard and promo requests
  // created within the Cairo local day share the same quota inventory.
  const todaysRows = quotaInventoryRows.filter((row) => !row.automation_key?.startsWith("layl-weekly:") && !row.automation_key?.startsWith("hady-weekly:"));
  const dailyQuota = calculateDailyVideoQuotaState(todaysRows);
  // Enforce a hard three-short-video daily ceiling, including urgent admin dispatches.
  const dailyTarget = resolveWorkerDailyTarget(process.env.DAILY_VIDEO_TARGET);
  const templateCatalog = dailyQuota.reservedCount < dailyTarget && batchSize > 0
    ? await loadTemplateSelectionCatalog(now)
    : { candidates: [], usage: [] };
  const alreadySeededToday = dailyQuota.reservedCount;
  // The worker runs in four six-hour windows; pace against Cairo local time, including DST.
  const scheduleWindow = Math.min(4, Math.max(1, Math.floor(quotaWindow.localHour / 6) + 1));
  const dueByNow = Math.ceil((dailyTarget * scheduleWindow) / 4);
  const urgent = process.env.AUTO_VIDEO_URGENT?.toLowerCase() === "true";
  const remainingDailyQuota = Math.max(0, dailyTarget - alreadySeededToday);
  const pacedAllowance = Math.max(0, dueByNow - alreadySeededToday);
  // Run Now bypasses time-of-day pacing only. It never bypasses the daily quota.
  const remainingRunBatch = batchSize;
  // An all-types batch is defined by type coverage, so it seeds one request per
  // type and is not paced down to the rotating short-form ceiling. Dedupe keys
  // still prevent a second request for the same type on the same day.
  // The grid, not the daily target, is the ceiling on an all-types batch: it names the moments a Cairo day
  // has - five every day, seven on Friday - and a row seeded past them would carry a publish time the
  // schedule cannot name. The publisher's own four-time constant is not consulted: the schedule it must be
  // able to name is the table, and the table is what the grid and the migrations describe together.
  const gridDay = gridForWeekday(cairoWeekdayFor(now));
  const expressiblePublishSlots = gridDay.length;
  const seedBudget = Math.max(0, dailyTarget - alreadySeededToday);
  if (allTypes && dailyTarget > expressiblePublishSlots) {
    console.log(
      `[video-worker] Daily target ${dailyTarget} exceeds the ${expressiblePublishSlots} publish slots the schedule can express; seeding at most ${expressiblePublishSlots} per Cairo day.`,
    );
  }
  const allowed = allTypes
    ? Math.max(0, Math.min(gridDay.length, remainingRunBatch, remainingDailyQuota, seedBudget, expressiblePublishSlots))
    : Math.min(3, remainingRunBatch, remainingDailyQuota, urgent ? remainingDailyQuota : pacedAllowance);
  // A dispatch names one slot, so it buys one film: the batch is capped rather than paced. Kept as its
  // own term instead of folded into the expression above, so the all-types rule still reads as one
  // line and the lock on it (scripts/tests/video-publish-slot-and-prophet-review.test.ts) still means
  // what it says. A dispatched run must not seed the day's whole batch against one slot.
  const budget = dispatchedSlot ? Math.min(allowed, 1) : allowed;
  // An empty catalogue here means the Cairo day's quota is already spent, so no
  // template selection was loaded. Seed nothing instead of failing the run: a
  // broken catalogue throws inside loadTemplateSelectionCatalog before this point.
  if (!templateCatalog.candidates.length) return created;

  // Every slot this run decides to attempt must end in exactly one of two rows: a request, or a
  // recorded skip. On 2026-12-19 four slots were attempted, three films came out, and the fourth
  // left no trace anywhere - no request, no skip row - and nothing noticed for hours. Arithmetic
  // notices: the loop counts what it attempted, and the run refuses to finish when the two do not
  // add up.
  const createdAtLoopStart = created;
  // One read for the whole run: which minutes of the next few Cairo days already hold a row.
  const takenSlots = await takenSlotKeys(now);
  // The counter cannot call itself: it is built around the recorder it was given.
  const { recordSkip, skipped: skippedSlots } = createSkipRecorder(recordBranchSkip);

  // The owner's own settings for today, read once for the whole run: which types make the day, and the
  // publish time each type set. Both are absent today, which is the state that leaves this loop exactly as
  // it was - four films at the programme's four minutes.
  const studioDay = await loadStudioDayPlan(now);
  const runDayModes = allTypes && studioDay.dayTypes
    ? dayModes({ modes: gridModesForWeekday(cairoWeekdayFor(now)), slotsInDay: budget, dayTypes: studioDay.dayTypes })
    : null;
  const typedTimesTaken = new Map<string, number>();
  // Films each type has already been asked for today, counted from the quota read rather than a second query.
  const perTypeToday = countRequestsByType(dailyRows ?? []);

  for (let i = 0; i < budget; i += 1) {
    let branchKey = "";
    try {
    if (await isVideoGenerationPaused()) break;
    const slot = dailyQuota.nextSlot + i;
    // The quota ordinal drifts as the day fills (it is the highest automation-key suffix + 1), so it
    // must not be used to name a publish moment: past the schedule's length it silently fell back to
    // 08:00. An all-types batch seeds in schedule order, so the batch index is the slot it publishes in.
    const publishSlot = allTypes ? i : slot;
    // The Cairo wall-clock minute this row is made to publish at, and the slot row it belongs to.
    // Both come from the publish time, never from `slot`: `slot` is dailyQuota.nextSlot + i, an ordinal
    // that moves when any earlier row exists in the Cairo day, so reading the time of day from it made the
    // morning film publish in the evening branch on a day that already had a row.
    // The day's times and the family at each position both come from the grid. This used to be an array of
    // four times in this file plus a mode list indexed by position, so the autonomous run decided the type
    // of a film by where it sat in a batch while a dispatched run decided it by the slot's minute. Two
    // answers to one question is the defect this replaces.
    const programmeMinutes = gridDay.map((entry) => entry.minuteOfDay);
    // A global three-video/day ordinal prevents the daily reset from repeating only Quran and Dua. A day the
    // owner swapped keeps his types, in the same positions and the same count.
    const gridMode = gridDay[i] ? modeForFamily(gridDay[i].family) : null;
    if (allTypes && gridMode === null) {
      // The batch asked for a position the day does not have. That is the grid's answer, and seeding past it
      // would make a film with no publish time - the failure this cap exists to prevent.
      console.log(`[video-worker] the grid has ${gridDay.length} slots today; position ${i} is past them and is not seeded.`);
      break;
    }
    let mode = allTypes
      ? (runDayModes?.[i] ?? gridMode!)
      : resolveAutomatedVideoMode(day * 3 + slot);
    // Which of the programme's positions this slot is. A batch counts its positions; a dispatched run is
    // one film for one slot, so its position comes from the slot's own publish minute.
    let slotPosition = publishSlot;
    // A dispatch names a slot, and a slot has a type. Before this, a dispatched run always made the
    // programme's first position - Quran - whatever time it was sent for, so an adhkar slot that had to be
    // dispatched could only ever come back with a Quran film, and nothing said so. The scheduler now sends
    // the type it scheduled; when it does not, the slot's own minute decides.
    if (allTypes && dispatchedSlot) {
      const position = programmeMinutes.indexOf(dispatchedSlot.minuteOfDay);
      if (position >= 0) slotPosition = position;
      const declaredMode = declaredSlotContentMode();
      // The family comes from the grid, by the slot's minute and today's Cairo weekday. It used to come from
      // the slot's position in this worker's own array of times, which listed 08:00 first while the scheduler
      // sorted by minute and listed 06:30 first, so every minute was two families depending on which side
      // asked. The scheduler reads the same function for the same minute.
      const gridWeekday = cairoWeekdayFor(now);
      const gridFamily = familyForMinute(dispatchedSlot.minuteOfDay, gridWeekday);
      if (!declaredMode && !gridFamily) {
        console.log(
          `[video-worker] the dispatch is for ${minuteLabel(dispatchedSlot.minuteOfDay)}, which is not on the grid; ` +
            `the slot keeps the programme's type rather than a guessed one.`,
        );
      }
      const intendedMode = declaredMode ?? intendedModeForPublishMinute({
        minuteOfDay: dispatchedSlot.minuteOfDay,
        weekday: gridWeekday,
      });
      if (intendedMode !== null && intendedMode !== mode) {
        console.log(
          `[video-worker] the dispatch is for ${minuteLabel(dispatchedSlot.minuteOfDay)}, which the programme makes as ${programmeModeType(intendedMode) ?? `mode ${intendedMode}`}; ` +
            `the run makes that type rather than the batch's first position.`,
        );
        mode = intendedMode;
      }
    }
    // A type with its own publish time publishes at it; a type with none keeps the programme's minute for
    // this position, which is today's behaviour to the minute. A type whose times do not reach this film -
    // the wrong weekday, or more films than times - keeps the programme minute as well, and says so. A type
    // that goes dark because someone typed a time is worse than one that runs at the old time for a day.
    const slotTime = dispatchedSlot
      // A dispatched run publishes at the slot it was dispatched for. The programme's minute is not a
      // substitute here: it is what produced films at 08:00 labelled as a 14:00 slot.
      ? { minuteOfDay: dispatchedSlot.minuteOfDay, typeSlug: null as string | null, fellBack: false }
      : resolveProgrammeSlotTime({
          index: publishSlot,
          mode,
          programmeMinutes,
          typedMinutesByType: studioDay.typedMinutes,
          takenByType: typedTimesTaken,
        });
    if (slotTime.typeSlug) typedTimesTaken.set(slotTime.typeSlug, (typedTimesTaken.get(slotTime.typeSlug) ?? 0) + 1);
    if (slotTime.fellBack) {
      console.log(
        `[video-worker] type ${slotTime.typeSlug} has publish times set and none of them reaches this film on ${cairoDateKeyFor(now)}; ` +
          `it keeps the programme time ${minuteLabel(slotTime.minuteOfDay)} rather than not being made.`,
      );
    }
    const publishMinuteOfDay = slotTime.minuteOfDay;
    // A type's own daily target, when it sets one, caps that type and nothing else. No target is no cap: the
    // global ceiling above still governs, so a type without a number behaves exactly as it did.
    const targetType = programmeModeType(mode);
    const typeTarget = targetType ? studioDay.targets.get(targetType) : undefined;
    if (targetType && typeof typeTarget === "number" && (perTypeToday.get(targetType) ?? 0) >= typeTarget) {
      console.log(
        `[video-worker] type ${targetType} has reached its daily target of ${typeTarget} on ${cairoDateKeyFor(now)}; ` +
          `its slot is skipped and the reason is recorded rather than the type being made anyway.`,
      );
      await recordSkip({
        branch: targetType,
        automationKey: `daily-target:${targetType}:${cairoDateKeyFor(now)}:${i}`,
        cause: "refused",
        reasonAr: `النوع ${targetType} وصل إلى هدفه اليومي (${typeTarget}) في ${cairoDateKeyFor(now)}؛ الفتحة تُترك لليوم التالي بدل تجاوز الهدف.`,
        refusedIds: [],
      });
      continue;
    }
    const slotStamp = await publishSlotStampFor(publishMinuteOfDay);
    // «مع ليل» is a serial, not a render mode. The grid says this minute makes an episode, so the slot is
    // handed to the episode seeder before any mode is read: the seeder owns the episode, its key and its
    // own duplicate guards. Nothing else may fill this slot. A story film here would publish in place of
    // the episode the schedule promised, and a layl slot filled by anything else is a promise the week
    // does not keep - so the slot is either the next episode or it is empty and named.
    if (allTypes && familyForMinute(publishMinuteOfDay, cairoWeekdayFor(now)) === "layl") {
      const seeded = await seedWeeklyLaylEpisodeRequest(now);
      created += seeded;
      if (seeded > 0) {
        console.log(`[video-worker] ${minuteLabel(publishMinuteOfDay)} makes «مع ليل»; the episode is queued.`);
      } else {
        console.log(`[video-worker] ${minuteLabel(publishMinuteOfDay)} makes «مع ليل»; nothing was queued for this slot.`);
        await recordSkip({
          branch: "layl",
          automationKey: `layl-slot:${cairoDateKeyFor(now)}:${publishMinuteOfDay}`,
          cause: "duplicate",
          reasonAr:
            "فتحة «مع ليل» لا تُنتج حلقة جديدة: إما أن هذه الفتحة أُنتجت بالفعل، أو أن الحلقة السابقة لم تكتمل بعد. " +
            "الترتيب لا يُتخطّى، والفتحة تُترك بلا فيلم بدل نشر حلقة خارج ترتيبها.",
          refusedIds: [],
          publishSlotId: slotStamp.publish_slot_id ?? null,
        });
      }
      continue;
    }
    // A minute that already holds a row belongs to that row. A placement is a person's decision and the
    // seeder does not overrule it by arriving first; the skip is recorded so the slot card says why the
    // minute was left alone rather than leaving it to look like a shortage of content.
    if (takenSlots.has(cairoDateKeyFor(now) + ":" + publishMinuteOfDay)) {
      console.log(`[video-worker] ${minuteLabel(publishMinuteOfDay)} on ${cairoDateKeyFor(now)} already holds a queue row; the slot is skipped rather than double-booked.`);
      await recordSkip({
        branch: "slot-taken",
        automationKey: `slot-taken:${cairoDateKeyFor(now)}:${publishMinuteOfDay}`,
        cause: "refused",
        reasonAr: `الفتحة ${minuteLabel(publishMinuteOfDay)} محجوزة لصف وضعه إنسان أو نشره بالفعل؛ لا يُولَّد فيلم آخر في نفس الدقيقة حتى لا يخرج منشوران معًا.`,
        refusedIds: [],
        publishSlotId: slotStamp.publish_slot_id ?? null,
      });
      continue;
    }

    // No slot goes empty while another type can fill it. The type this slot was scheduled to make is asked
    // first whether it still has anything to film; only when it does not does the slot take the next type
    // that does, and the substitution is written on the row it makes and on the slot's card.
    const slotTypeFallback = allTypes
      ? await resolveSlotTypeFallback({
          intendedMode: mode,
          day,
          slotPosition,
          publishMinuteOfDay,
          signal,
        })
      : null;
    if (slotTypeFallback) {
      mode = slotTypeFallback.toMode;
      // Recorded outside the run's skip counter on purpose: this slot still produced a film, and a skip row
      // counted against the run's arithmetic would make the seeder report more outcomes than slots.
      await recordBranchSkip({
        branch: slotTypeFallback.fromType,
        automationKey: `slot-type-fallback:${cairoDateKeyFor(now)}:${slotPosition}`,
        cause: "no-content",
        reasonAr: slotTypeFallback.reasonAr,
        refusedIds: [],
        publishSlotId: slotStamp.publish_slot_id ?? null,
      });
      console.log(
        `[video-worker] ${minuteLabel(publishMinuteOfDay)} on ${cairoDateKeyFor(now)}: ${slotTypeFallback.fromType} has nothing left to film, ` +
          `so the slot is made as ${slotTypeFallback.toType} and the row records why.`,
      );
    }

    let payload: Record<string, unknown>;
    let key = "";

    const aiProviderHint =
      slot % 2 === 0 ? ("hf_ltx_fast" as const) : ("hf_wan" as const);

    if (mode === 0) {
      const seriesProgram = process.env.DAILY_VIDEO_PROGRAM === "quran-adhkar-series";
      // Which of the day's two Quran films this is, taken from the position in the batch, not from the
      // drifting quota ordinal: with the ordinal, one earlier row in the Cairo day gave both Quran slots the
      // same ordinal, so the second one collided with the first and was skipped as a duplicate.
      const quranSlot = seriesProgram ? (slotPosition === 2 ? 1 : 0) : slotPosition;
      const quranOrdinal = seriesProgram ? day * 2 + quranSlot : day * 16 + slot;
      // A fallback is a third Quran film in a Cairo day, and the day's two ordinals already belong to its
      // own two slots: the slot's position is the only identity left that is unique to this film.
      key = slotTypeFallback
        ? `quran-fallback:${day}:${slotPosition}`
        : fridayProgramEnabled
          ? `friday-quran:${cairoDateKeyFor(now)}`
          : seriesProgramEnabled ? `quran-khatmah:${day}:${quranOrdinal}` : `quran:${day}:${slot}`;
      if (await findByAutomationKey("video_generation_requests", key)) {
        duplicateSlots += 1;
        console.log(`[video-worker] ${key} already has a request for this Cairo day; the slot is skipped rather than duplicated.`);
        await recordSkip({
          branch: key.split(/[-:]/)[0] || "slot",
          automationKey: key,
          cause: "duplicate",
          reasonAr: sameKeySkipReason(key),
          refusedIds: [],
          publishSlotId: slotStamp.publish_slot_id ?? null,
        });
        continue;
      }
      // The quran category films one whole short surah from the bundled CC0 recitation.
      // See features/videos/services/bundled-quran-audio.ts: the recording is chapter-level,
      // no ayah timings exist for it, and the card names the surah it plays.
      // The switch decides whether this slot asks for a window or a whole chapter, and it is the only
      // place that decision is made: QURAN_WINDOW_FILMS=off puts the slot back on whole chapters.
      const seedDayKey = cairoDayKey(programScheduledAtForSlot(slotPosition)) ?? cairoDateKeyFor(now);
      const spokenFor = await quranWindowsSpokenFor(seedDayKey, signal);
      const requestedWindow =
        !fridayProgramEnabled && quranWindowFilmsEnabled()
          ? await nextBundledQuranWindow(spokenFor)
          : null;
      const requestedSurahId = fridayProgramEnabled
        ? (await getFridayQuranRow()).surah_id
        : requestedWindow?.surahId ?? (await nextBundledQuranSurah(spokenFor));
      const surahContent = requestedSurahId === null ? null : await bundledQuranSurahContent(requestedSurahId);
      if (!surahContent || requestedSurahId === null) {
        // A slot with nothing to film is the owner's business, not a log line. The control centre reads
        // video_branch_skips through publish_slot_id and prints the reason on the slot card, so the skip is
        // recorded against the slot this run is preparing.
        //
        // The two ways to get here are different problems and used to print the same sentence. A null
        // surahId means every bundled chapter is spoken for. A chapter that resolves but has no bundled
        // recording is a missing file, not a shortage: the Friday slot asks for Al-Jumu'ah by name
        // (chapter 62), 62 was not in BUNDLED_QURAN_AUDIO, and on 2026-12-18 that printed "no bundled surah
        // is unfilmed" - which was false, because 13 of the 20 bundled chapters had no film at all. The
        // reason a skip names is the whole point of recording it, so it names the one that happened.
        //
        // The general sentence counts the list instead of typing a number: it said twelve while
        // twenty-one chapters were bundled, so the card the owner reads was wrong twice over.
        const missingRecording = requestedSurahId !== null && !surahContent;
        await recordSkip({
          branch: "quran",
          automationKey: key,
          cause: "no-content",
          reasonAr: missingRecording
            ? `لا توجد تلاوة محفوظة لسورة رقم ${requestedSurahId} في المستودع، فلا يمكن تصويرها. تحتاج الفتحة تلاوة لهذه السورة أو سورة أخرى بدلًا منها.`
            : `لا توجد سورة متاحة لهذه الفتحة: السور المحفوظة في المستودع (${BUNDLED_QURAN_SURAH_IDS.length}) صُوّرت كلها مرة واحدة. تحتاج الفتحة تلاوة جديدة، أو إذنًا بإعادة السورة بمشهد آخر.`,
          refusedIds: [],
          publishSlotId: slotStamp.publish_slot_id ?? null,
        });
        console.log(
          missingRecording
            ? `[video-worker] surah ${requestedSurahId} has no bundled recording, so ${key} cannot be filmed; the slot is skipped and the reason is recorded for the control centre.`
            : `[video-worker] all ${BUNDLED_QURAN_SURAH_IDS.length} bundled surahs are filmed for ${key}; the slot is skipped and the reason is recorded for the control centre.`,
        );
        continue;
      }
      const surahId = requestedSurahId;
      const reciter = bundledQuranReciterForRender();
      const sourceUrl = `https://quran.com/${surahId}`;
      const bundledAudioUrl = bundledQuranAudioUrl(surahId);
      // A window with measured timings becomes a film of those ayahs. A chapter without timings stays one
      // film: the splitter never estimates a boundary, so there is nothing to split it on.
      let filmPlan = planQuranFilm({ window: requestedWindow, verses: surahContent.ayahs });
      // A span whose own recitation cannot clear the floor is never seeded as a span: it would render, the
      // gate would refuse it for the length it was cut to, and the row would stop as a failure after three
      // attempts instead of never being asked for. The number below is the plan's own measured span, the
      // same one the render cuts on, so the door and the gate judge the same seconds.
      //
      // What is left for that chapter is the whole chapter, which is a film whatever its length: Al-Ikhlas
      // is 25.4 seconds and Al-Kawthar 26.6, and a floor written for a passage has no business refusing a
      // surah for being the length it is. So the span is refused and the chapter is filmed whole - the
      // short-surah rule, applied where the plan is made. On 21 December it is not an edge case: the longest
      // two-ayah span in any of the fourteen chapters with measured timings is 26.7s, so every span the
      // window switch can plan today falls under the floor and every one of them becomes a chapter film.
      if (filmPlan.kind === "window" && !quranSpanFitsFloor(filmPlan.durationSeconds).ok) {
        console.warn(
          `[video-worker] ${key}: the planned span ${quranWindowId(filmPlan.window)} measures ${filmPlan.durationSeconds.toFixed(1)}s, ` +
          `under the ${QURAN_MIN_NARRATION_SECONDS}s recitation floor; surah ${surahId} is filmed whole instead of as a span.`,
        );
        filmPlan = { kind: "chapter" };
      }
      const filmWindow = filmPlan.kind === "window" ? filmPlan.window : null;
      const cardText = filmWindow
        ? quranAyahWindowCardText({ surahNameAr: surahContent.surahName, fromAyah: filmWindow.fromAyah, toAyah: filmWindow.toAyah })
        // Both ends of the range through the one formatter. This used to write a literal Arabic-Indic one
        // and then the raw count, so every whole-chapter film published with one Arabic-Indic number and
        // one Latin one in the same phrase - «الآيات ١-7» on the Al-Ma'un film of 2026-12-18.
        : `سورة ${surahContent.surahName} — الآيات ${toArabicIndic(1)}-${toArabicIndic(surahContent.ayahCount)}`;
      // The card draws this body verbatim, so the body has to BE the verse before a row exists. Seven
      // khatmah rows were seeded between 15 and 17 December with the card label in that field and no
      // ayahs at all - each film showed its own title twice and no verse, and five of them published
      // before anyone looked at a frame. The render refuses such a row now, but only if it is rendered
      // again, and a seed that writes unrenderable rows is a factory that fails silently.
      const filmBody = resolveQuranFilmBody({
        surahId,
        cardText,
        bodyText: filmPlan.kind === "window" ? filmPlan.ayahs.map((ayah) => ayah.text).join(" ") : surahContent.bodyText,
        ayahs: filmPlan.kind === "window" ? filmPlan.ayahs : surahContent.ayahs,
        corpus: mushafCorpus(),
        fromAyah: filmWindow?.fromAyah ?? null,
        toAyah: filmWindow?.toAyah ?? null,
      });
      if (!filmBody.ok) {
        await recordSkip({
          branch: "quran",
          automationKey: key,
          cause: "refused",
          reasonAr: filmBody.reasonAr,
          refusedIds: [],
          publishSlotId: slotStamp.publish_slot_id ?? null,
        });
        console.log(`[video-worker] ${key}: refusing to seed a quran film whose body is not its verse: ${filmBody.reasonAr}`);
        continue;
      }
      // The same measurement the render takes, at the door. A body that is not the mushaf's is not a
      // verse, however it got there - a label, a paraphrase, a copy of another ayah - and a seed that
      // writes one makes a row the render can only refuse. The refusal names the surah and the ayah, so
      // the slot's own card says which passage failed rather than which branch.
      const seedVerseCheck = checkQuranCard({
        surahId,
        fromAyah: filmWindow?.fromAyah ?? null,
        toAyah: filmWindow?.toAyah ?? null,
        cardText: filmBody.textAr,
        quranAyahs: filmBody.quranAyahs,
        corpus: mushafCorpus(),
      });
      if (seedVerseCheck.state !== "match") {
        await recordSkip({
          branch: "quran",
          automationKey: key,
          cause: "refused",
          reasonAr:
            `لم يُكتب الطلب: نص فيلم سورة ${surahId} لا يطابق المصحف — ${seedVerseCheck.detail}. ` +
            `الفتحة تُتخطى ولا يُكتب طلب ببطاقة لا تحمل آية.`,
          refusedIds: [],
          publishSlotId: slotStamp.publish_slot_id ?? null,
        });
        console.log(`[video-worker] ${key}: refusing to seed a quran film whose body is not the mushaf's: ${seedVerseCheck.detail}`);
        continue;
      }
      payload = {
        title: cardText,
        description: filmWindow
          ? `${cardText} من مصحف ذِكر، بصوت ${BUNDLED_QURAN_RECITER.nameAr}.`
          : `تلاوة كاملة لسورة ${surahContent.surahName} من مصحف ذِكر، بصوت ${BUNDLED_QURAN_RECITER.nameAr}.`,
        category: "quran",
        content: {
          renderer: "template",
          type: "quran",
          // The publish gate refuses a film that states no audience before it reads QA:
          // normalizeVideoAudience returns null for a missing value and the row is held with
          // "audience unknown", which is how two films sat overdue on 26 December. Every seed
          // payload in this file states one; kids content sets its own on its own branch.
          audience: "general",
          sourceType: "quran",
          sourceId: filmWindow ? quranWindowId(filmWindow) : `quran:${surahId}:1`,
          ...(filmWindow
            ? {
                quranWindow: { fromAyah: filmWindow.fromAyah, toAyah: filmWindow.toAyah },
                fromAyah: filmWindow.fromAyah,
                toAyah: filmWindow.toAyah,
                // The render cuts the bundled recording to these two numbers, so the film plays the ayahs
                // its card names rather than the whole chapter under a narrower label.
                audioStartMs: filmPlan.kind === "window" ? filmPlan.startMs : null,
                audioEndMs: filmPlan.kind === "window" ? filmPlan.endMs : null,
                cardText,
              }
            : {}),
          sourceUrl,
          sourceLabel: `القرآن الكريم — سورة ${surahContent.surahName} كاملة — ${quranReciterAttribution(reciter)} (${BUNDLED_QURAN_RECITER.licence})`,
          reciterCode: reciter.code,
          reciterNameAr: reciter.nameAr,
          reciterNameEn: reciter.nameEn,
          reciterSource: writableQuranReciterSource(reciter),
          reciterLicence: BUNDLED_QURAN_RECITER.licence,
          reciterLicenceUrl: BUNDLED_QURAN_RECITER.licenceUrl,
          // The declaration the recitation gate reads at publish. The bundled set is one source's set,
          // and the register says which: naming it here is what lets the gate check the source and the
          // chapter band instead of holding the film for declaring nothing.
          recitationSourceId: APPROVED_BUNDLED_RECITATION_SOURCE_ID,
          recitationChapters: [surahId],
          surahId,
          ayahNumber: filmWindow ? filmWindow.fromAyah : 1,
          textAr: filmBody.textAr,
          // The verses travel with the row so the render breaks pages between them, not on a word count.
          quranAyahs: filmBody.quranAyahs,
          audioUrl: bundledAudioUrl,
          publicPath: `/quran/${surahId}`,
          // A chapter longer than the short-format envelope IS a long-form film, and it says so on
          // its own row rather than leaving the publish side to infer it from the category. The
          // envelope stays dumb and the film stays honest: envelopeForRender reads this flag.
          automationKey: key,
          aiMode: "source_locked",
          aiProviderHint,
          voiceProfile: "quran_reciter",
          ...(fridayProgramEnabled
            ? { programScheduledAt: programScheduledAtForSlot(slotPosition, true), fridayProgram: true }
            : seriesProgram ? { programScheduledAt: programScheduledAtForSlot(slotPosition), seriesOrdinal: quranOrdinal } : {}),
        },
        duration: TARGET_VIDEO_SECONDS,
        status: "pending",
        automation_key: key,
      };
      // The key comes from the film, not from the slot that asked for it.
      //
      // The day's two Quran slots take adjacent ordinals, and an ordinal is not a film: every span the
      // window switch can plan today falls under the recitation floor and is filmed as the whole chapter,
      // so two ordinals inside one short surah resolve to the same film. quran-khatmah:18:36 and
      // quran-khatmah:18:37 are the two Al-Ikhlas films on the hub, seeded a minute apart in ordinal and
      // identical in every other respect. The unique index on automation_key did exactly what it was told
      // and the identity it was told about was the slot.
      //
      // The identity used here is the one the row will be judged by: the category, the source and the
      // words, without the template, the format or the run. A failed film is not a film, so a retry keeps
      // the day in its key and is allowed to write a new row; a live one refuses the slot instead.
      const quranFilmKey = quranFilmAutomationKey(filmContentHash({
        category: "quran",
        sourceId: String((payload.content as Record<string, unknown>).sourceId ?? ""),
        text: filmBody.textAr,
        format: "",
      }));
      const quranHeldBy = await findByAutomationKey("video_generation_requests", quranFilmKey);
      if (quranHeldBy && isLiveFilmStatus(quranHeldBy.status)) {
        await recordSkip({
          branch: "quran",
          automationKey: quranFilmKey,
          cause: "duplicate",
          reasonAr: quranFilmKeySkipReason(quranHeldBy),
          refusedIds: [],
          publishSlotId: slotStamp.publish_slot_id ?? null,
        });
        console.log(`[video-worker] ${key}: the film is already request ${quranHeldBy.id} under ${quranFilmKey}; the slot is left for another surah rather than filming it twice.`);
        continue;
      }
      key = quranHeldBy ? `${quranFilmKey}:retry:${cairoDateKeyFor(now)}` : quranFilmKey;
      payload.automation_key = key;
      (payload.content as Record<string, unknown>).automationKey = key;
    } else if (mode === 1) {
      key = fridayProgramEnabled ? `friday-hadith:${cairoDateKeyFor(now)}` : `hadith:${day}:${slot}`;
      if (await findByAutomationKey("video_generation_requests", key)) {
        duplicateSlots += 1;
        console.log(`[video-worker] ${key} already has a request for this Cairo day; the slot is skipped rather than duplicated.`);
        await recordSkip({
          branch: key.split(/[-:]/)[0] || "slot",
          automationKey: key,
          cause: "duplicate",
          reasonAr: sameKeySkipReason(key),
          refusedIds: [],
          publishSlotId: slotStamp.publish_slot_id ?? null,
        });
        continue;
      }
      let row: HadithRow;
      if (fridayProgramEnabled) {
        const pick = await getFridayHadithRow(day);
        if (!pick.row) {
          // A slot with nothing to film is the owner's business, not a log line: the control centre
          // reads video_branch_skips through publish_slot_id and prints the reason on the slot card.
          await recordSkip({
            branch: "hadith",
            automationKey: key,
            cause: "no-content",
            reasonAr: pick.reasonAr,
            refusedIds: [],
            publishSlotId: slotStamp.publish_slot_id ?? null,
          });
          console.log(`[video-worker] ${key}: ${pick.detail}; the slot is skipped and the reason is recorded for the control centre.`);
          continue;
        }
        row = pick.row;
      } else {
        row = await getHadithRow(day * 16 + slot);
      }
      // Every published hadith row carries a human label in `ref`, not a path, so a sunnah.com URL built
      // from it resolves to nothing. The site's own book page always resolves, and the number stays in the
      // label so the reader can find the hadith there.
      const sourceUrl = row.book_id ? `${siteUrl()}/hadith/${row.book_id}` : `${siteUrl()}/hadith`;
      payload = {
        title: fridayProgramEnabled ? "حديث الجمعة — فضل يوم الجمعة" : `حديث اليوم — رقم ${row.hadith_number || "مرجعي"}`,
        description: fridayProgramEnabled ? "حديث موثق مرتبط بيوم الجمعة مع درجته ومرجعه." : "فيديو آلي لحديث منشور في مكتبة ذِكر مع نص الحديث ودرجته ومرجع البحث.",
        category: "hadith",
        content: {
          renderer: "template",
          type: "hadith",
          audience: "general",
          sourceType: "hadith",
          sourceId: row.id,
          sourceUrl,
          sourceLabel: `السنة النبوية — المرجع ${row.ref || row.hadith_number || "متاح في قاعدة البيانات"}`,
          textAr: row.text_ar,
          gradeAr: row.grade_ar,
          publicPath: "/hadith",
          automationKey: key,
          aiMode: "source_locked",
          aiProviderHint,
          voiceProfile: "hadith_male_msa",
          ...(fridayProgramEnabled ? { programScheduledAt: programScheduledAtForSlot(publishSlot, true), fridayProgram: true } : {}),
        },
        duration: TARGET_VIDEO_SECONDS,
        status: "pending",
        automation_key: key,
      };
    } else if (mode === 2) {
      key = fridayProgramEnabled ? `friday-dua:${cairoDateKeyFor(now)}:${slot}` : `dua:${day}:${slot}`;
      if (await findByAutomationKey("video_generation_requests", key)) {
        duplicateSlots += 1;
        console.log(`[video-worker] ${key} already has a request for this Cairo day; the slot is skipped rather than duplicated.`);
        await recordSkip({
          branch: key.split(/[-:]/)[0] || "slot",
          automationKey: key,
          cause: "duplicate",
          reasonAr: sameKeySkipReason(key),
          refusedIds: [],
          publishSlotId: slotStamp.publish_slot_id ?? null,
        });
        continue;
      }
      let row: DuaRow;
      if (fridayProgramEnabled) {
        const pick = await getFridayDuaRow(slot - 2);
        if (!pick.row) {
          await recordSkip({
            branch: "dua",
            automationKey: key,
            cause: "no-content",
            reasonAr: pick.reasonAr,
            refusedIds: [],
            publishSlotId: slotStamp.publish_slot_id ?? null,
          });
          console.log(`[video-worker] ${key}: ${pick.detail}; the slot is skipped and the reason is recorded for the control centre.`);
          continue;
        }
        row = pick.row;
      } else {
        row = await getDuaRow(day * 16 + slot);
      }
      const sourceUrl = fridayProgramEnabled && row.id.startsWith("editorial-")
        ? `${siteUrl()}/adhkar`
        : `${siteUrl()}/dua/${row.slug}`;
      payload = {
        title: fridayProgramEnabled ? `دعاء الجمعة — ${row.title_ar}` : buildDuaVideoTitle({ titleAr: row.title_ar, occasionAr: row.occasion_ar }),
        description: fridayProgramEnabled ? "دعاء موثق مرتبط بيوم الجمعة من مكتبة ذِكر." : row.occasion_ar || "دعاء موثق من مكتبة ذِكر.",
        category: "dua",
        content: {
          renderer: "template",
          type: "dua",
          audience: "general",
          sourceType: "dua",
          sourceId: row.id,
          sourceUrl,
          sourceLabel: row.source_ar || "دعاء من مكتبة ذِكر",
          textAr: row.text_ar,
          occasionAr: row.occasion_ar,
          publicPath: fridayProgramEnabled && row.id.startsWith("editorial-") ? "/adhkar" : `/dua/${row.slug}`,
          automationKey: key,
          aiMode: "source_locked",
          aiProviderHint,
          voiceProfile: "documentary_male_msa",
          ...(fridayProgramEnabled ? { programScheduledAt: programScheduledAtForSlot(publishSlot, true), fridayProgram: true } : {}),
        },
        duration: TARGET_VIDEO_SECONDS,
        status: "pending",
        automation_key: key,
      };
    } else if (mode === 3) {
      const seriesProgram = process.env.DAILY_VIDEO_PROGRAM === "quran-adhkar-series";
      // Morning and evening come from the clock this row publishes at, not from the quota ordinal. The
      // ordinal moves when any earlier row exists in the Cairo day, and one earlier row was enough to put
      // the morning adhkar film in the evening branch and the evening film in the morning one.
      const adhkarType = seriesProgram ? (publishMinuteOfDay < 12 * 60 ? "morning" : "evening") : "general";
      key = slotTypeFallback
        ? `adhkar-fallback:${day}:${slotPosition}`
        : seriesProgram ? `adhkar-${adhkarType}:${day}` : `adhkar:${day}:${slot}`;
      if (await findByAutomationKey("video_generation_requests", key)) {
        duplicateSlots += 1;
        console.log(`[video-worker] ${key} already has a request for this Cairo day; the slot is skipped rather than duplicated.`);
        await recordSkip({
          branch: key.split(/[-:]/)[0] || "slot",
          automationKey: key,
          cause: "duplicate",
          reasonAr: sameKeySkipReason(key),
          refusedIds: [],
          publishSlotId: slotStamp.publish_slot_id ?? null,
        });
        continue;
      }
      const sources = await listVideoSources("adhkar");
      // Both mechanisms are kept here on purpose, and neither is folded into the other.
      //
      // #705/#706: a corpus-backed entry is resolved to the dhikr itself, the editorial topics are
      // refused by name before anything is drawn, and the card text is asserted at the last moment
      // before it becomes a payload.
      // #542: the text comes from a reference, and a pool with nothing narratable in it is a
      // recorded branch skip rather than an exception, so one empty branch cannot stop the run.
      //
      // The order is resolve -> refuse editorial -> pick -> assert, and the empty-pool case is the
      // skip. An entry reaches this point only if it resolved through a reference (sourceRef) or a
      // corpus pointer, which is what narratableCuratedSources now accepts.
      const curated = sources.length ? null : await narratableCuratedSources("adhkar");
      const pool: Array<{
        id?: unknown;
        text?: unknown;
        title?: string;
        sourceUrl?: string;
        sourceLabel?: string;
        grade?: string | null;
        additionalSources?: Array<{ label: string; url: string }>;
      }> = sources.length
        ? dropEditorialAdhkarSources(sources.map((entry) => resolveAdhkarEntry(entry)), ADHKAR_EDITORIAL_BRIEFS, key)
        : dropEditorialAdhkarSources(curated!.usable, ADHKAR_EDITORIAL_BRIEFS, key);
      if (!pool.length) {
        await recordSkip({
          branch: "adhkar",
          automationKey: key,
          cause: "no-content",
          reasonAr: curated && curated.refused.length
            ? "لا يوجد محتوى صالح لهذه الفتحة: كل مصادر الأذكار المتاحة بلا مرجع في المكتبة."
            : "لا يوجد محتوى صالح لهذه الفتحة: مكتبة المصادر فارغة لهذا الفرع.",
          refusedIds: curated ? curated.refused.map((item) => item.id) : [],
        });
        console.warn(`[template-video] No narratable adhkar sources for ${key}; skipping this slot rather than narrating a note.`);
        continue;
      }
      // A dhikr that already has a film is not filmed again under a new day's key.
      //
      // The rotation hands the same text out again every few days - the pool is a few dozen dhikr and
      // two slots a day draw from it, the morning branch from morning+any and the evening branch from
      // evening+any - so `adhkar-evening:9` and `adhkar-morning:5` were two content ids for one film,
      // and the channel got the same dhikr twice. The walk starts where the rotation says and takes
      // the first dhikr with no film, so the slot still gets a film: a different one, not the same one
      // twice. Only when every eligible dhikr has been filmed is the slot left empty, and it says so.
      const filmedAdhkarAt = await filmedFilmDates("adhkar", signal);
      const filmedAdhkar = new Set(filmedAdhkarAt.keys());
      const adhkarCandidates = adhkarSlotCandidates(pool as never, day, slotPosition, adhkarType);
      // A dhikr too short to clear the media gate's floor cannot become a film that passes, and the
      // render used to spend a full encode plus three attempts discovering that. On 2026-12-23 both
      // adhkar films came back refused at 12.3s and 10.0s against the 25s floor, and their narration
      // was 11.496s and 3.072s: the film's length is the dhikr's length, so a short dhikr is a film
      // that cannot pass by construction. The walk takes the first dhikr that is both unfilmed and
      // long enough, and says plainly when there is none - which is a content answer, not a render one.
      //
      // The walk itself is pickAdhkarCandidate, shared with the supply probe that decides whether this
      // slot can be filled by adhkar at all: two copies of it would disagree the first time either moved.
      const adhkarPick = pickAdhkarCandidate(pool, filmedAdhkar, adhkarCandidates, { filmedAt: filmedAdhkarAt });
      const row = adhkarPick.row;
      const filmedAtHead = adhkarPick.filmedAtHead;
      const reusedAfterDays = adhkarPick.reusedDays;
      const tooShortForFloor = adhkarPick.tooShortForFloor;
      // From the dhikr's own stated count; see adhkar-repetition.ts.
      const adhkarRepetitions = adhkarPick.repetitions;
      if (!row) {
        await recordSkip({
          branch: "adhkar",
          automationKey: key,
          cause: tooShortForFloor > 0 ? "no-content" : "duplicate",
          reasonAr: tooShortForFloor > 0
            ? `${adhkarWindowShortageSentence(tooShortForFloor, adhkarPick.refusals)}، فلا يُولَّد فيلم يرفضه البوّاب بعد التوليد.`
            : `كل أذكار هذه الفتحة (${adhkarCandidates.length}) لها فيلم بالفعل، وكلها صُوّرت خلال ${ADHKAR_SOURCE_REUSE_DAYS} يومًا؛ الفتحة تُترك بلا فيلم بدل نشر الذكر نفسه مرة ثانية بمعرّف محتوى جديد.`,
          refusedIds: [],
          publishSlotId: slotStamp.publish_slot_id ?? null,
        });
        console.warn(
          tooShortForFloor > 0
            ? `[video-worker] ${key}: ${tooShortForFloor} eligible dhikr cannot land inside the ${AUTO_FILM_MIN_SECONDS}-${AUTO_FILM_MAX_SECONDS}s media-gate window at any count their own text states (${Object.entries(adhkarPick.refusals).map(([reason, count]) => `${reason}=${count}`).join(", ")}); the slot is left empty rather than rendered into a refusal.`
            : `[video-worker] ${key}: all ${adhkarCandidates.length} eligible dhikr have a film and every one of them was filmed within ${ADHKAR_SOURCE_REUSE_DAYS} days; the slot is left empty rather than filming one of them twice.`,
        );
        continue;
      }
      if (reusedAfterDays !== null) {
        console.info(
          `[video-worker] ${key}: every dhikr in this slot has a film; the slot takes the one that has rested longest (${reusedAfterDays} days) rather than the last one used.`,
        );
      }
      if (filmedAtHead > 0) {
        console.info(
          `[video-worker] ${key}: ${filmedAtHead} dhikr at the head of the rotation already have a film; the slot takes the first one that does not.`,
        );
      }
      // The card draws row.text. If that is a sentence about the video rather than the dhikr, fail
      // here, where the request is still a row and nothing has been drawn.
      assertAdhkarCardText(String((row as { text?: unknown }).text ?? ""), key);
      payload = {
        title: row.title,
        description: "فيديو آلي لذكر مأثور مع المصدر والدرجة المسجلة في مكتبة ذِكر.",
        category: "adhkar",
        content: {
          renderer: "template",
          type: "adhkar",
          audience: "general",
          sourceType: "hadith",
          ...(typeof row.id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(row.id)
            ? { sourceId: row.id }
            : { curatedSourceId: row.id }),
          sourceUrl: row.sourceUrl,
          sourceLabel: row.sourceLabel,
          textAr: row.text,
          countAr: Number((row as { count?: number }).count ?? 1),
          // Recorded on the row rather than derived at the render, so the film's record says how many
          // times the dhikr was said and a re-render cannot silently change it.
          adhkarRepetitions,
          // Null when the dhikr had no film; a number when the slot had to reach back to a rested one.
          // Recorded so a repeat is visible in the film's own row rather than only in a log line.
          ...(reusedAfterDays === null ? {} : { adhkarReusedAfterDays: reusedAfterDays }),
          gradeAr: row.grade,
          additionalSources: row.additionalSources ?? [],
          publicPath: "/adhkar",
          automationKey: key,
          aiMode: "source_locked",
          aiProviderHint,
          voiceProfile: "hadith_male_msa",
          ...(seriesProgram ? { adhkarType, programScheduledAt: programScheduledAtForSlot(slotPosition) } : {}),
        },
        duration: TARGET_VIDEO_SECONDS,
        status: "pending",
        automation_key: key,
      };
    } else if (mode === 4) {
      key = `story:${day}:${slot}`;
      if (await findByAutomationKey("video_generation_requests", key)) {
        duplicateSlots += 1;
        console.log(`[video-worker] ${key} already has a request for this Cairo day; the slot is skipped rather than duplicated.`);
        await recordSkip({
          branch: key.split(/[-:]/)[0] || "slot",
          automationKey: key,
          cause: "duplicate",
          reasonAr: sameKeySkipReason(key),
          refusedIds: [],
          publishSlotId: slotStamp.publish_slot_id ?? null,
        });
        continue;
      }
      const sources = await listVideoSources("story");
      // A curated story entry's `text` is a production brief, and narrating it is the defect that put
      // eleven briefs on the adhkar branch. So a curated entry is only usable once it points at the span
      // of the surah it tells; anything else is refused by name and recorded as a skip for this branch.
      const curatedStories = sources.length ? null : await narratableCuratedSources("story");
      if (curatedStories?.refused.length) {
        await recordSkip({
          branch: "story",
          automationKey: key,
          cause: "refused",
          reasonAr: `${curatedStories.refused.length} مدخل قصة لا يشير إلى نطاق آيات في المصحف، فلا يوجد نص يُقرأ بدل الموجز.`,
          refusedIds: curatedStories.refused.map((item) => item.id),
        });
      }
      const sourcePool = sources.length ? sources : (curatedStories?.usable ?? []);
      const pool = filterGeneralStorySources([...sourcePool]);
      if (!pool.length) throw new Error("No verified story sources are available.");
      const row = pool[(day * 16 + slot) % pool.length];
      // A story that points at a span is told as a series: the episode is the contiguous run of verses that
      // fits this slot, starting after whatever already published. An entry with no span keeps narrating
      // what it has, and the refusal above already named it.
      const storyEntry = resolveCuratedVideoSource(row.id);
      const spanRef = storyEntry?.sourceRef?.kind === "quran-range" ? storyEntry.sourceRef : null;
      let storyEpisode: { text: string; title: string; from: number; to: number; number: number } | null = null;
      if (spanRef) {
        const published = await publishedStoryEpisodes(row.id);
        const verses = await quranVersesFor(spanRef.surah, spanRef.fromAyah, spanRef.toAyah);
        const plan = planNextStoryEpisode({
          span: { surah: spanRef.surah, fromAyah: spanRef.fromAyah, toAyah: spanRef.toAyah },
          published,
          verses,
          targetSeconds: TARGET_VIDEO_SECONDS,
        });
        if (!plan.ok) {
          await recordSkip({
            branch: "story",
            automationKey: key,
            cause: "no-content",
            reasonAr: plan.reasonAr,
            refusedIds: [row.id],
          });
          continue;
        }
        storyEpisode = {
          text: plan.episode.text,
          title: `${row.title} — ${plan.episode.caption}`,
          from: plan.episode.fromAyah,
          to: plan.episode.toAyah,
          number: plan.episodeNumber,
        };
      }
      payload = {
        title: storyEpisode?.title ?? row.title,
        description: "قصة موثقة في مكتبة ذِكر مع إحالة إلى مصدرها الأساسي.",
        category: "story",
        content: {
          renderer: "template",
          type: "story",
          audience: "general",
          sourceType: "story",
          ...(storyEpisode
            ? { seriesSpanFrom: storyEpisode.from, seriesSpanTo: storyEpisode.to, seriesEpisode: storyEpisode.number }
            : {}),
          ...(typeof row.id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(row.id)
            ? { sourceId: row.id }
            : { curatedSourceId: row.id }),
          sourceUrl: row.sourceUrl,
          sourceLabel: row.sourceLabel,
          additionalSources: row.additionalSources ?? [],
          textAr: storyEpisode?.text ?? row.text,
          publicPath: "/stories",
          automationKey: key,
          aiMode: "source_locked",
          aiProviderHint,
          voiceProfile: "documentary_male_msa",
        },
        duration: TARGET_VIDEO_SECONDS,
        status: "pending",
        automation_key: key,
      };
    } else if (mode === 5) {
      key = `kids-series:${day}:${slot}`;
      if (await findByAutomationKey("video_generation_requests", key)) {
        duplicateSlots += 1;
        console.log(`[video-worker] ${key} already has a request for this Cairo day; the slot is skipped rather than duplicated.`);
        await recordSkip({
          branch: key.split(/[-:]/)[0] || "slot",
          automationKey: key,
          cause: "duplicate",
          reasonAr: sameKeySkipReason(key),
          refusedIds: [],
          publishSlotId: slotStamp.publish_slot_id ?? null,
        });
        continue;
      }
      // The episode number comes from the record, not from a plan. It used to be computed as days
      // since launch times the daily kids capacity plus the slot's position, which made the number a
      // function of a capacity setting and the calendar: changing the setting renumbered a series a
      // reader was following, and a skipped episode left a hole the plan walked straight past. The
      // record is the only thing that knows what was published, and the Layl programme already reads
      // its next number this way.
      const kidsEpisodeRows = await supabaseServerAdminRequest<Array<{ content: unknown }>>(
        "/rest/v1/video_generation_requests?automation_key=like.kids-series:*&select=content&order=created_at.desc&limit=200",
      );
      const episodeSequence = nextKidsEpisodeSequence(highestKidsEpisodeSequence(kidsEpisodeRows ?? []), 1);
      const episode = buildKidsSeriesEpisode(episodeSequence);
      const episodeValidation = validateGeneratedKidsEpisode(episode);
      if (!episodeValidation.ok) {
        throw new Error("Generated kids story failed editorial contract: " + episodeValidation.errors.join(" | "));
      }
      const kidsProductionManifest = buildKidsVideoProductionManifest(episode, episodeSequence);
      const kidsManifestValidation = validateKidsVideoProductionManifest(kidsProductionManifest, episode, episodeSequence);
      if (!kidsManifestValidation.ok) {
        throw new Error("Generated Kids production manifest failed editorial contract: " + kidsManifestValidation.errors.join(" | "));
      }
      payload = {
        title: episode.title,
        description: episode.description,
        category: "other",
        content: {
          renderer: "template",
          type: "kids_story_episode",
          sourceType: "original_kids_fiction",
          sourceId: episode.sourceId,
          factorySequence: episodeSequence,
          sourceUrl: `${siteUrl()}/kids`,
          sourceLabel: "قصة تربوية خيالية أصلية من ذِكر — ليست آية أو حديثًا أو واقعة تاريخية.",
          textAr: episode.text,
          text: episode.text,
          script: episode.text,
          audience: "kids",
          contentFormat: "series_episode",
          seriesId: episode.seriesId,
          seriesTitle: episode.seriesTitle,
          seasonNumber: episode.seasonNumber,
          episodeNumber: episode.episodeNumber,
          episodeTitle: episode.episodeTitle,
          ageGroup: episode.ageGroup,
          learningObjective: episode.learningObjective,
          storyBeats: episode.storyBeats,
          kidsProductionManifest,
          kidsProductionManifestSha256: kidsProductionManifest.manifestSha256,
          visualTheme: episode.visualTheme,
          style: episode.visualTheme,
          generationMode: episode.generationMode,
          voiceProfile: "kids_friendly",
          publicPath: "/kids",
          automationKey: key,
          aiMode: "original_kids_story",
          aiProviderHint,
        },
        duration: TARGET_VIDEO_SECONDS,
        status: "pending",
        automation_key: key,
      };
    } else {
      const reminders = [
        "اجعل التقنية خادمة للعبادة: اختر وقتًا هادئًا للقراءة والذكر وأغلق ما يشتت قلبك.",
        "القليل الثابت يبني عادة أقوى من قائمة طويلة لا تستمر عليها؛ اختر وردًا تستطيع المحافظة عليه.",
        "قبل مشاركة أي معلومة دينية، ابحث عن مصدرها واقرأ النص كاملًا ولا تعتمد على صورة متداولة وحدها.",
        "خذ دقيقة هادئة في منتصف يومك، ابتعد عن الضوضاء، وراجع ما تريد أن تحمله معك لبقية اليوم.",
        "اجعل هاتفك أداة تساعدك على الخير: قلل الإشعارات، واحفظ وقتك للمهم، واستخدم التقنية بوعي.",
        "ابدأ بخطوة صغيرة اليوم، ثم كررها غدًا؛ الاستمرارية في العادات النافعة تصنع فرقًا كبيرًا.",
      ];
      key = `other:${day}:${slot}`;
      if (await findByAutomationKey("video_generation_requests", key)) {
        duplicateSlots += 1;
        console.log(`[video-worker] ${key} already has a request for this Cairo day; the slot is skipped rather than duplicated.`);
        await recordSkip({
          branch: key.split(/[-:]/)[0] || "slot",
          automationKey: key,
          cause: "duplicate",
          reasonAr: sameKeySkipReason(key),
          refusedIds: [],
          publishSlotId: slotStamp.publish_slot_id ?? null,
        });
        continue;
      }
      // The pool is six texts and one is made per slot per day, so it runs out. Taking the rotation
      // offset blindly used to hand the unique content hash a text it had already seen, and the guard
      // refused the row - which is a slot with no video rather than a slot with a different one.
      const usedReminders = await usedReminderTexts();
      const picked = pickUnusedReminder(reminders, day * 16 + slot, usedReminders);
      if (!picked) {
        console.warn(
          `[template-video] Reminder pool exhausted (${reminders.length} texts all used); ${key} is left without a video rather than repeating one.`,
        );
        await recordSkip({
          branch: "other",
          automationKey: key,
          cause: "no-content",
          reasonAr: `نُفدت نصوص التذكير (${reminders.length}) كلها؛ الفتحة تُترك بلا فيلم بدل تكرار نص.`,
          refusedIds: [],
          publishSlotId: slotStamp.publish_slot_id ?? null,
        });
        continue;
      }
      const textAr = picked.text;
      payload = {
        title: "رسالة اليوم — خطوة صغيرة ثابتة",
        description: "رسالة تحريرية أصلية من ذِكر، غير منسوبة إلى آية أو حديث.",
        category: "other",
        content: {
          renderer: "template",
          type: "general_reminder",
          audience: "general",
          sourceType: "editorial",
          sourceLabel: "محتوى تحريري أصلي من منصة ذِكر",
          textAr,
          publicPath: "/articles",
          automationKey: key,
          aiMode: "general_reminder",
          aiProviderHint,
          voiceProfile: "documentary_male_msa",
        },
        duration: TARGET_VIDEO_SECONDS,
        status: "pending",
        automation_key: key,
      };
    }

    branchKey = key;
    const content = payload.content as Record<string, unknown>;
    const text = typeof content.textAr === "string" ? content.textAr : "";
    // A quran film draws its body from the row's text. Rows seeded before 2026-12-18 carried the card
    // label there instead of the verses, so the Al-Ma'un film of that morning drew «سورة الماعون، الآيات
    // ١-٧» in the verse panel under the same words as its title: the title twice and no ayah anywhere.
    // The verses travel with the row now, and a quran row without them is refused rather than rendered
    // with the only text it has.
    if (String(content.type) === "quran" && !(Array.isArray(content.quranAyahs) && content.quranAyahs.length > 0)) {
      await recordSkip({
        branch: "quran",
        automationKey: key,
        cause: "refused",
        reasonAr: "لا آيات على الطلب: نص الفيلم عنوان البطاقة لا آيات السورة، فالبطاقة كانت ستكرّر العنوان بلا آية.",
        refusedIds: [],
        publishSlotId: slotStamp.publish_slot_id ?? null,
      });
      console.log(`[video-worker] ${key}: refusing a quran film whose row carries no ayahs; its body would be the card title again.`);
      continue;
    }
    if (content.quranWindow && typeof content.audioStartMs === "number" && typeof content.audioEndMs === "number") {
      // One line per film, naming the passage and the length, so the first window film can be checked in
      // the run log instead of by watching the channel.
      const windowLabel = String(content.sourceId ?? "");
      const filmSeconds = (content.audioEndMs - content.audioStartMs) / 1000;
      const windowAyahs = Array.isArray(content.quranAyahs) ? content.quranAyahs.length : 0;
      console.log(
        `[video-worker] quran film ${windowLabel} (${filmSeconds.toFixed(1)}s, ${windowAyahs} ayahs, ${String(payload.title ?? "")}) for ${key}`,
      );
    }
    // What this run has already asked for, not only what has been rendered. The inventory counts completed
    // films, so a second quran slot in the same run was handed the passage the first one had just taken, and
    // the film-identity guard refused it as a duplicate - the slot stayed empty while the log said "duplicate"
    // and the day still had unfilmed chapters. On 2026-12-28 that is exactly what happened to the 18:00 slot's
    // fallback. A whole-chapter plan reserves its chapter as well as a window plan reserves its ayahs.
    if (String(payload.category) === "quran") {
      const seededWindow = quranWindowFromContent(content, bundledQuranAyahCount);
      if (seededWindow) {
        const windowDay = cairoDayKey(programScheduledAtForSlot(slotPosition)) ?? cairoDateKeyFor(now);
        const seeded = seededWindowsByDay.get(windowDay) ?? [];
        seeded.push(seededWindow);
        seededWindowsByDay.set(windowDay, seeded);
      }
    }
    // Eleven published adhkar videos narrated a production brief because the source's text field held a
    // description of the video. No branch may narrate a note, so the check sits here, before a row exists.
    const narrationVerdict = checkNarrationText(text);
    if (narrationVerdict.brief) {
      refusedAsBrief += 1;
      console.warn(`[template-video] Refusing ${key}: ${narrationVerdict.reasonAr}`);
      await recordSkip({
        branch: "text",
        automationKey: key,
        cause: "refused",
        reasonAr: narrationVerdict.reasonAr,
        refusedIds: [],
        publishSlotId: slotStamp.publish_slot_id ?? null,
      });
      continue;
    }
    // A verse on the card is right; a synthetic voice reciting it is not. The row that shipped that
    // defect on 2026-12-19 said category "other" and played no recitation at all, so both gates that
    // existed were keyed on something the row did not carry: one only runs when a film plays a
    // recitation file, the other only when the row calls itself quran. This one reads the string the
    // voice is actually given and the verse fields the row does carry, so neither a label nor a
    // missing audio source can keep a film out of it. It sits here, before the row exists, because a
    // narration that speaks the verse will speak it again on the third attempt.
    // A recorded profile hands the voice no text. A quran film plays the recitation file and its
    // profile is mode "recorded", so there is no synthetic voice that could recite anything, and the
    // string this gate would measure is the card's own verse. Reading that as narration refused every
    // quran film from 2026-12-22, the day the gate landed, while the defect it was written for
    // (2026-12-19) was a row that played arabic_tts_narration. The gate still runs for every tts row,
    // which is the only place a synthetic voice can speak a verse.
    const verseVoiceProfile = narrationProfileForRequest(payload as GeneratedRequest);
    const verseSpeech: NarrationVerseVerdict = verseVoiceProfile.mode === "tts"
      ? checkNarrationSpeaksVerse({
          text: contentText({ content } as GeneratedRequest),
          content,
          corpus: mushafCorpus(),
        })
      : {
          state: "not_measured",
          detail: `recorded voice profile ${verseVoiceProfile.id}: no synthetic narration to measure`,
        };
    if (verseSpeech.state === "mismatch") {
      refusedAsVerseSpeech += 1;
      await recordSkip({
        branch: "verse-speech",
        automationKey: key,
        cause: "refused",
        reasonAr: verseSpeech.reasonAr,
        refusedIds: [],
        publishSlotId: slotStamp.publish_slot_id ?? null,
      });
      console.warn(`[video-worker] ${key}: refusing a film whose narration speaks the verse - ${verseSpeech.detail}`);
      continue;
    }
    // Both limits the render enforces, checked where the row is made rather than where it is refused.
    // On 2026-12-18 the queue carried two rows that could not pass: one whose narration needed 30.6
    // seconds against a 30.0-second ceiling, and one whose storyboard duration fell outside its class
    // range. The consumer refused them correctly and the producer kept making more of the same, which
    // is how a queue fills with work that cannot run.
    // A row with no source can never render, and the queue will hold it and refuse it every run. cb68798e
    // proved that for six days: a manually produced episode with a video_url and no sourceId, picked up
    // and refused on every pass, and the only reason anyone noticed was the owner seeing the failure
    // email. A row that already has its video is complete work, not work to do.
    const payloadContent = payload.content as Record<string, unknown>;
    if (!payloadContent.sourceId && !payloadContent.curatedSourceId && !payloadContent.videoUrl) {
      await recordSkip({
        branch: String(payload.category),
        automationKey: key,
        cause: "refused",
        reasonAr: "الطلب بلا مصدر: لا يوجد sourceId ولا curatedSourceId ولا فيديو جاهز، فالصف لا يُنشأ بدل أن يُرفض عند كل تشغيل.",
        refusedIds: [],
        publishSlotId: slotStamp.publish_slot_id ?? null,
      });
      console.log(`[video-worker] ${key}: refused at creation - no source and no finished video, so the row could never render.`);
      continue;
    }
    // A quran row whose text is the card label is a film that says «سورة العصر، الآيات ١-٣» where the
    // surah should be. Seven rows were seeded that way before 2026-12-18 and five of them reached the
    // channel; the renderer drew exactly what it was given, which is why fixing the drawing changed
    // nothing. The verse has to arrive with the row, and a label arriving instead is refused here.
    if (String(payload.category) === "quran") {
      const declaredText = String((payload.content as Record<string, unknown>).textAr ?? "").trim();
      const looksLikeLabel = /^سورة\s/u.test(declaredText) && declaredText.length < 40;
      if (!declaredText || looksLikeLabel) {
        await recordSkip({
          branch: "quran",
          automationKey: key,
          cause: "refused",
          reasonAr: !declaredText
            ? "الطلب بلا نص آيات: الصف يحمل عنوانًا فقط ولا آيات، فالصف لا يُنشأ."
            : `نص الطلب عنوان لا آيات («${declaredText}»، ${declaredText.length} حرفًا). النص يجب أن يأتي من آيات السورة نفسها التي تأتي منها الأوقات.`,
          refusedIds: [],
          publishSlotId: slotStamp.publish_slot_id ?? null,
        });
        console.log(`[video-worker] ${key}: refused at creation - the quran row carries a label (${declaredText.length} chars) where the verses belong.`);
        continue;
      }
    }
    const classCeilingSeconds = String(payload.category) === "quran" ? QURAN_MAX_VIDEO_SECONDS : autoFilmMaxSeconds();
    const plannedSeconds = String(payload.category) === "quran" && Number.isFinite(Number(content.surahId))
      ? (bundledQuranDurationSeconds(Number(content.surahId)) ?? (Number(payload.duration) || TARGET_VIDEO_SECONDS))
      : Number(payload.duration) || TARGET_VIDEO_SECONDS;
    if (plannedSeconds > classCeilingSeconds) {
      await recordSkip({
        branch: String(payload.category),
        automationKey: key,
        cause: "refused",
        reasonAr: `مدة الفيلم ${Math.round(plannedSeconds)} ثانية تتجاوز سقف هذه الفئة ${classCeilingSeconds} ثانية، فالصف لا يُنشأ بدل أن يُرفض عند التصيير.`,
        refusedIds: [],
        publishSlotId: slotStamp.publish_slot_id ?? null,
      });
      console.log(`[video-worker] ${key}: refused at creation - the film would run ${Math.round(plannedSeconds)}s against a ${classCeilingSeconds}s ceiling for ${String(payload.category)}.`);
      continue;
    }
    // The narration's own length, at the measured 11 characters a second: the render refuses a film whose
    // audio outgrows its ceiling, and this is the same arithmetic done before the work exists.
    const narrationEstimateSeconds = estimatedNarrationSeconds(text);
    if (String(payload.category) !== "quran" && narrationEstimateSeconds > classCeilingSeconds) {
      await recordSkip({
        branch: String(payload.category),
        automationKey: key,
        cause: "refused",
        reasonAr: `التعليق يحتاج نحو ${narrationEstimateSeconds.toFixed(1)} ثانية (${text.trim().length} حرفًا بمعدل ١١ حرفًا في الثانية) وسقف الفئة ${classCeilingSeconds} ثانية، فالصف لا يُنشأ.`,
        refusedIds: [],
        publishSlotId: slotStamp.publish_slot_id ?? null,
      });
      console.log(`[video-worker] ${key}: refused at creation - the narration needs about ${narrationEstimateSeconds.toFixed(1)}s against a ${classCeilingSeconds}s ceiling.`);
      continue;
    }
    // Every row declares its length class here, and no row is written without one. The media gate used to
    // answer "the row declares no length class, so the shorts envelope applies" for every row that said
    // nothing, and on 21 December that refused two finished 35-second films four times each: nothing about
    // the films was wrong, the gate was answering a question the row had declined to answer. A default where
    // a fact is missing is a guess, so the writer states the fact and the gate has nothing left to guess.
    //
    // The intended length is the longer of the planned duration and the narration's own arithmetic with the
    // render's 0.8s tail, and the class comes from the short envelope of the row's category: past 135 for a
    // quran film, past 25-30 for every other film. A row whose length nobody can state is not written at all,
    // because a row the gate can only guess at is the defect this replaces.
    const intendedSeconds = Math.max(plannedSeconds, narrationEstimateSeconds + 0.8);
    const lengthClass = declaredLengthClass(intendedSeconds, String(payload.category));
    if (!lengthClass) {
      await recordSkip({
        branch: String(payload.category),
        automationKey: key,
        cause: "refused",
        reasonAr: `الطلب بلا فئة طول: المدة المقصودة غير معروفة (${Number.isFinite(intendedSeconds) ? intendedSeconds.toFixed(1) : "NaN"} ثانية)، فلا يُعرف أي مظروف زمني يُقاس عليه الفيلم، والصف لا يُنشأ بدل أن يخمّن الفحص.`,
        refusedIds: [],
        publishSlotId: slotStamp.publish_slot_id ?? null,
      });
      console.log(`[video-worker] ${key}: refused at creation - the intended length is unknown, so the row has no length class to declare.`);
      continue;
    }
    if (!templateCatalog.candidates.length) {
      throw new Error("No active Template Studio catalogue was loaded; refusing to seed a daily automated request.");
    }
    // The type's own template, when the types screen names one. A slug that matches no eligible
    // candidate changes nothing: the ranking decides exactly as it did before the setting existed.
    const typeTemplateSlug = await typeTemplateSlugFor(String(payload.category), content);
    const boundContent = bindAutomatedVideoContent(templateCatalog, content, String(payload.category), key, typeTemplateSlug);
    const format = boundContent.videoFormat === "horizontal" ? "horizontal" : "vertical";
    const templateVersion = String(boundContent.templateVersion);
    const contentHash = videoContentHash({
      category: String(payload.category),
      sourceId: String(content.sourceId ?? ""),
      text,
      format,
      templateVersion,
      language: "ar",
      style: String(boundContent.templateAssetKey),
    });
    const sourceHashValue = sourceHash({ sourceId: String(content.sourceId ?? ""), sourceUrl: String(content.sourceUrl ?? ""), text });
    payload.content = { ...boundContent, contentHash, sourceHash: sourceHashValue, longForm: lengthClass === "long" };
    // One film, one row - decided on the film, not on the key.
    //
    // Every key this file writes carries the run it belongs to: adhkar-evening:18, quran-khatmah:18:36,
    // friday-hadith:2026-12-18. The unique index on automation_key therefore dedupes a run, and nothing
    // deduped the film: the same dhikr, ayah or hadith seeded again on another day, or by the day's other
    // branch, arrived under a key nothing had seen and minted a fresh content id. Measured on 2026-12-22:
    // 23 film hashes were carried by 48 requests and 40 titles by more than one content id. The studio
    // writer has refused a duplicate film since #1425; this insert is the factory's own and had no such
    // check, which is why the duplicates came from here.
    const seedFilmHash = filmHashFor(payload);
    const filmCollision = filmSeedCollision(await requestsHoldingFilm(seedFilmHash, String(payload.category ?? ""), signal), { automationKey: key });
    if (filmCollision) {
      await recordSkip({
        branch: String(payload.category),
        automationKey: key,
        cause: "duplicate",
        reasonAr: filmSeedCollisionReason(filmCollision, { automationKey: key, filmHash: seedFilmHash }),
        refusedIds: [],
        publishSlotId: slotStamp.publish_slot_id ?? null,
      });
      console.log(`[video-worker] ${key}: ${describeFilmSeedCollision(filmCollision, seedFilmHash)}.`);
      continue;
    }
    if (targetType) perTypeToday.set(targetType, (perTypeToday.get(targetType) ?? 0) + 1);
    if (engineConfig().dryRun) {
      console.log(`[template-video] dry-run planned ${key} (${contentHash.slice(0, 12)})`);
      created += 1;
      continue;
    }
    try {
      await supabaseServerAdminRequest("/rest/v1/video_generation_requests", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          ...payload,
          // The substitution is written on the row itself, after the film hash is taken: the hash is the
          // film's identity, and a fallback is not a different film - only a different reason for it.
          content: declareRecitationBeforeInsert(
            {
              ...(payload.content as Record<string, unknown>),
              ...(slotTypeFallback ? { slotTypeFallback } : {}),
            },
            String(key || `slot-${i}`),
          ),
          ...slotStamp,
          content_hash: contentHash,
          source_hash: sourceHashValue,
          film_hash: seedFilmHash,
          provider: "template",
          template_version: VIDEO_TEMPLATE_VERSION,
        }),
      });
      created += 1;
    } catch (error) {
      if (isSlotDayConflict(error)) {
        // The database refused a second row for one slot and Cairo day, which is the rule working.
        // Failing the run here would leave the slot silent with nothing on the card to explain it, so
        // say which row already covers the slot, record the skip so the run's accounting still adds
        // up, and let the batch continue.
        const slotId = slotStamp.publish_slot_id ?? "";
        const covering = slotId ? await requestsCoveringSlot(slotId) : [];
        const covered = describeSlotCovered({ slotId, day: cairoDateKeyFor(now), covering });
        console.log(`[video-worker] ${key || `slot-${i}`}: ${covered}.`);
        await recordSkip({
          branch: String(payload.category ?? branchKey.split(/[-:]/)[0] ?? "slot"),
          automationKey: key || `slot-${i}`,
          cause: "duplicate",
          reasonAr: `الفتحة ${slotId || "—"} لها طلب بالفعل في يوم القاهرة هذا؛ لم يُنشأ طلب ثانٍ ولم تفشل الجولة.`,
          refusedIds: [],
          publishSlotId: slotId || null,
        });
      } else if (isContentHashConflict(error)) {
        console.warn(
          `[template-video] Skipping duplicate content hash for ${key} (${contentHash.slice(0, 12)}); an equivalent video request already exists.`,
        );
      } else {
        throw error;
      }
    }
    } catch (error) {
      // A decision is recorded and the batch moves on; a fault stops it. Recording four skips
      // because the database is down would satisfy the arithmetic and make a broken run look
      // complete, which is worse than the silence this replaced.
      if (isSeedingInfrastructureFault(error)) throw error;
      const message = error instanceof Error ? error.message : String(error);
      await recordSkip({
        branch: branchKey.split(/[-:]/)[0] || "slot",
        automationKey: branchKey || `slot-${i}`,
        cause: "fault",
        reasonAr: `تعذّر إنتاج طلب لهذه الفتحة: ${message.slice(0, 200)}`,
        refusedIds: [],
        publishSlotId: null,
      });
      console.warn(`[video-worker] slot ${i} (${branchKey || "no key"}) ended without a request: ${message.slice(0, 200)}`);
    }
  }

  if (refusedAsVerseSpeech > 0) {
    console.warn(
      `[template-video] ${refusedAsVerseSpeech} film(s) refused because the narration spoke the verse. The verse belongs on the card; the narration refers to the passage. Those slots were left empty on purpose: a synthetic voice reciting scripture on this channel is worse than a quiet slot.`,
    );
  }
  if (refusedAsBrief > 0) {
    console.warn(
      `[template-video] ${refusedAsBrief} source(s) refused because their text describes the video instead of being its content. Those slots were left empty on purpose: narrating a note is worse than a quiet slot.`,
    );
  }
  console.log(
    `[video-worker] Seeding decision: cairoDay=${day} target=${dailyTarget} alreadyToday=${dailyQuota.reservedCount} ` +
      `allowed=${allowed} budget=${budget} duplicateSlots=${duplicateSlots} refusedAsBrief=${refusedAsBrief} created=${created}.`,
  );
  // A run that creates nothing must not read as healthy. When a slot is still ahead today and no row
  // is prepared for it, that is the fact that let 18:00 and 20:00 go by on 2026-12-17 with every run
  // green: the run said created=0 and nothing else, and the slot was simply empty. Name the slots, and
  // record the skip against each one so the control centre's card carries the reason instead of
  // reading ناقص with no explanation.
  if (created === 0) {
    try {
      const [preparedRows, scheduleSlots] = await Promise.all([
        supabaseServerAdminRequest<Array<{ scheduled_at: string | null }>>(
          "/rest/v1/social_publish_queue?content_type=like.*_video&status=in.(queued,partial,processing,published)" +
            `&scheduled_at=gte.${encodeURIComponent(quotaWindow.startIso)}&scheduled_at=lt.${encodeURIComponent(quotaWindow.nextStartIso)}` +
            "&select=scheduled_at&limit=200",
        ),
        loadVideoPublishSlots().catch(() => []),
      ]);
      const emptySlots = unpreparedSlotsAheadToday({ now, slots: scheduleSlots, rows: preparedRows ?? [] });
      if (emptySlots.length) {
        console.warn(
          `[video-worker] created=0 while ${emptySlots.length} slot(s) are still ahead today and unprepared: ` +
            emptySlots.map((slot) => `${String(slot.hour).padStart(2, "0")}:${String(slot.minute).padStart(2, "0")}`).join(", ") +
            ". Each of them is recorded against its slot for the control centre.",
        );
        for (const slot of emptySlots) {
          const stamp = await publishSlotStampFor(slot.hour * 60 + slot.minute);
          await recordSkip({
            branch: "schedule",
            automationKey: `unprepared-slot:${cairoDateKeyFor(now)}:${slot.hour}:${slot.minute}`,
            cause: "fault",
            reasonAr:
              "انتهت جولة التوليد دون إنشاء أي فيلم، وهذه الفتحة ما زالت أمامنا اليوم ولم يُجهَّز لها صف. السبب مسجَّل هنا بدل أن تمرّ الفتحة فارغة دون أن يعرفها أحد.",
            refusedIds: [],
            publishSlotId: stamp.publish_slot_id ?? null,
          });
        }
      }
    } catch (error) {
      console.warn(
        "[video-worker] Could not report the slots this run left unprepared:",
        error instanceof Error ? error.message : error,
      );
    }
  }

  // The invariant, in one place instead of at every exit: what the loop attempted must equal what it
  // produced plus what it explained. A slot that ends any other way is a hole in the accounting, and
  // a hole is how a short batch went unnoticed while looking like a decision.
  const accountingGap = describeSeedingAccountingGap({
    attempted: budget,
    requests: created - createdAtLoopStart,
    skips: skippedSlots(),
  });
  if (accountingGap) {
    console.error(`[video-worker] ${accountingGap}`);
    throw new Error(accountingGap);
  }
  return created;
}
export function contentText(request: GeneratedRequest) {
  const content = request.content || {};
  for (const key of ["textAr", "text", "script", "prompt", "narration"]) {
    const value = content[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  // A source-locked film is the source or it is nothing.
  //
  // The description fallback below is what let JuOV5ssu4KA (published 2026-12-19T09:32:02Z) go out with
  // no dhikr in it: the row carried a title, a source and a grade, its text field was empty, and this
  // function answered with the request's description - which for the adhkar branch is the template's own
  // boilerplate. The film narrated that, the card drew nothing, and YouTube's speech recognition
  // transcribed the narration, so the transcript said the boilerplate too. The description is what the
  // publisher writes under a video; it is never the thing the video says. Returning "" here makes the
  // narration QA refuse the film instead of shipping it.
  if (content.aiMode === "source_locked") return "";
  if (typeof request.description === "string" && request.description.trim()) return request.description.trim();
  return "";
}
export function contentSourceUrl(request: GeneratedRequest) {
  const value = request.content?.sourceUrl;
  return typeof value === "string" && /^https?:\/\//i.test(value) ? value : siteUrl();
}
/**
 * The editorial plan, derived from the request itself.
 *
 * This used to be one Gemini call per film. A paid model in the planning step is
 * a recurring bill for a decision the pipeline can already make: scene and motion
 * come from the same stable hash the rest of the worker uses, so two films of the
 * same category do not look identical and the same request always plans the same
 * way. Reflection and social caption stay empty on purpose — the caption is built
 * from the source by buildVerseCaption, and a written reflection is the one thing
 * a hash cannot honestly produce, so it is absent rather than invented.
 *
 * Nothing here reaches the network. If a future plan needs more than composition,
 * it needs a deterministic rule, not a model.
 */
export type AiVideoPlanOptions = {
  /** Kept so callers and older tests keep one signature; the plan no longer waits on anything. */
  timeoutMs?: number;
  /** Total attempts, including the first. */
  attempts?: number;
  /** Source text the plan must stay inside, such as the verse's own tafsir. */
  groundingText?: string;
};

/** NFC plus invisible bidi and zero-width marks removed, for exact text comparison. */
// comparableSourceText now lives in video-source-text-gate so the gate and the re-validation pass
// compare the same way: NFC, no zero-width characters, no Arabic diacritics.

export async function generateAiVideoPlan(
  request: GeneratedRequest,
  signal?: AbortSignal,
  options: AiVideoPlanOptions = {},
): Promise<AiVideoPlan> {
  void signal;
  void options;
  const audience = request.content?.audience;
  const planned = resolveDeterministicVideoScene({ id: request.id, category: request.category, audience });
  const reflection = "";
  const caption = "";
  // The Kids personal-data guard stays even though this plan writes no editorial
  // text: it is the gate any future reflection source has to pass, and a plan that
  // bypassed it would be a regression the contract test would not catch on its own.
  if (audience === "kids" && (
    containsKidsPersonalDataSolicitation(reflection) ||
    containsKidsPersonalDataSolicitation(caption)
  )) {
    return { reflection: "", socialCaption: "", scene: "calm", motion: "slow" };
  }
  return {
    reflection,
    socialCaption: caption,
    scene: isVideoSceneAllowedForAudience(planned, audience) ? planned : "calm",
    motion: resolveDeterministicVideoMotion(request.id),
  };
}


export function assertKidsStoryContract(request: GeneratedRequest) {
  if (request.content?.templatePreview === true || request.content?.audience !== "kids") return;
  const content = request.content;
  const text = contentText(request);
  const episodeNumber = Number(content.episodeNumber);
  const seasonNumber = Number(content.seasonNumber);
  if (!String(content.seriesId ?? "").trim() || !String(content.seriesTitle ?? "").trim()) {
    throw new Error("Child-directed video requires canonical series metadata.");
  }
  if (!Number.isInteger(episodeNumber) || episodeNumber < 1 || !Number.isInteger(seasonNumber) || seasonNumber < 1) {
    throw new Error("Child-directed video requires positive season and episode numbers.");
  }
  if (!String(content.learningObjective ?? "").trim()) {
    throw new Error("Child-directed video requires a defined learning objective.");
  }
  const normalizedText = text.normalize("NFC").trim();
  if (content.workflow === "prophet-story") {
    const candidate = buildProphetEpisodeCandidate(String(content.prophetId ?? ""), Number(content.prophetBeatSequence));
    const review = content.prophetSourceReview && typeof content.prophetSourceReview === "object"
      ? content.prophetSourceReview as Record<string, unknown>
      : null;
    const reviewResult = candidate
      ? validateProphetEpisodeForQueue(candidate, review as Parameters<typeof validateProphetEpisodeForQueue>[1])
      : { ok: false, errors: ["Source-locked prophet research candidate was not found."] };
    if (!candidate || !reviewResult.ok ||
        normalizedText !== candidate.researchSummaryAr.normalize("NFC").trim() ||
        content.sourceId !== candidate.id ||
        content.sourceUrl !== candidate.sourceUrls[0] ||
        content.seriesId !== candidate.seriesId ||
        content.seriesTitle !== candidate.seriesTitleAr ||
        content.visualTheme !== "kids-nature" ||
        content.clayVisualGuidance !== candidate.clayVisualGuidance ||
        JSON.stringify(content.prophetVisualRules) !== JSON.stringify(candidate.visualRules)) {
      throw new Error("Prophet story is not the same fully human-reviewed Quran-first research candidate: " + reviewResult.errors.join(" | "));
    }
    if (hasSuspiciousReligiousAttribution(normalizedText) || /https?:\/\//i.test(normalizedText)) {
      throw new Error("Prophet story narration contains unsupported attribution or a raw source URL.");
    }
    return;
  }
  if (normalizedText.length < 180 || normalizedText.length > 1500 || !normalizedText.includes("؟")) {
    throw new Error("Child-directed narration must be a short complete story ending with a question.");
  }
  if (normalizedText.includes("http://") || normalizedText.includes("https://") || hasSuspiciousReligiousAttribution(normalizedText)) {
    throw new Error("Child-directed fiction must not contain raw URLs or unsupported religious attributions.");
  }
  if (String(content.sourceType ?? "") === "original_kids_fiction" && !String(content.sourceLabel ?? "").includes("آية أو حديث")) {
    throw new Error("Original kids fiction must carry a clear non-religious attribution label.");
  }
  if (content.generationMode === "free_deterministic_story_factory") {
    const validation = validateCanonicalKidsEpisodeSnapshot({
      factorySequence: content.factorySequence,
      sourceId: content.sourceId,
      text: normalizedText,
      seriesId: content.seriesId,
      seasonNumber,
      episodeNumber,
      learningObjective: content.learningObjective,
    });
    if (!validation.ok) {
      throw new Error("Kids episode content does not match its canonical deterministic source: " + validation.errors.join(" | "));
    }
  }
}

async function readBoundedAudioResponse(response: Response, maxBytes: number): Promise<Uint8Array> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Audio response did not expose a readable body.");
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error("Audio download exceeded the 15 MiB narration limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (totalBytes < 1024) throw new Error("Audio download was empty or invalid.");
  const result = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

async function contentAudioUrl(request: GeneratedRequest): Promise<string> {
  const source = resolveVideoAudioSource({
    category: request.category,
    audioUrl: request.content?.audioUrl,
    audioSource: request.content?.audioSource,
    audioMediaAssetId: request.content?.audioMediaAssetId,
    cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim(),
    surahId: request.content?.surahId,
    ayahNumber: request.content?.ayahNumber,
  });
  if (!source) {
    if (request.content?.audioSource === "human_recording") {
      throw new Error("Human narration must reference a canonical, tracked Cloudinary media asset.");
    }
    return "";
  }
  if (source.kind === "quran") return source.url;

  const ownerId = typeof request.content?.audioMediaAssetOwnerId === "string"
    ? request.content.audioMediaAssetOwnerId.trim()
    : "";
  const filters = [
    `url=eq.${encodeURIComponent(source.url)}`,
    `storage_path=eq.${encodeURIComponent(source.publicId)}`,
    "limit=2",
  ];
  if (source.mediaAssetId) filters.push(`id=eq.${encodeURIComponent(source.mediaAssetId)}`);
  if (ownerId) filters.push(`created_by=eq.${encodeURIComponent(ownerId)}`);
  const rows = await supabaseServerAdminRequest<Array<{
    id: string; url: string; storage_path: string; mime_type: string | null;
    media_type: string | null; asset_type: string | null; size_bytes: number | string | null;
    created_by: string | null; published: boolean; metadata: unknown;
  }>>(
    `/rest/v1/media_assets?select=id,url,storage_path,mime_type,media_type,asset_type,size_bytes,created_by,published,metadata&${filters.join("&")}`,
  );
  const asset = Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
  const uploaderId = typeof asset?.created_by === "string" ? asset.created_by : "";
  if (!asset || !isReadyAdminNarrationAsset(asset, {
    assetId: source.mediaAssetId || asset.id,
    url: source.url,
    publicId: source.publicId,
    uploaderId,
  }) || (ownerId && uploaderId !== ownerId)) {
    throw new Error("Human narration media asset is missing, untracked, not audit-ready, or owned by another uploader.");
  }
  return source.url;
}
function contentAudioKind(request: GeneratedRequest, audioUrl: string) {
  if (request.content?.audioSource === "human_recording") return "user_supplied_human_recording";
  if (audioUrl) return request.category === "quran" ? "verified_quran_recitation" : "source_audio";
  return "arabic_tts_narration";
}

/**
 * Bring a request's text up to date with the curated source it names.
 *
 * A request is written once and stores the text it was written with. When an editor later
 * corrects the source - which is exactly what happened on 2026-12-17, when several adhkar
 * entries were rewritten - the stored text no longer matches the published source, the
 * narration gate refuses the render, and the request sits at three attempts with no retry
 * path that can ever pass. A retry replays the stored content, so it fails identically.
 *
 * This re-reads the source before the gate runs. It only touches requests that name a curated
 * entry, and only when the text actually differs, and it says so in the log: a silent rewrite
 * of what a request says would be worse than the failure it fixes.
 */
export function refreshRequestTextFromCuratedSource(
  request: GeneratedRequest,
  options: { onlyWhenBlank?: boolean } = {},
): boolean {
  const content = request.content || {};
  if (options.onlyWhenBlank) {
    // contentText falls back to the description, so a request whose text fields are blank still
    // reads as having text. Ask the stored fields directly: blank means the source must supply it.
    const storedFields = ["textAr", "text", "script", "prompt", "narration"]
      .map((key) => content[key])
      .filter((value): value is string => typeof value === "string" && Boolean(value.trim()));
    if (storedFields.length > 0) return false;
  }
  const id =
    typeof content.curatedSourceId === "string" && content.curatedSourceId.trim()
      ? content.curatedSourceId.trim()
      : typeof content.sourceId === "string"
        ? content.sourceId.trim()
        : "";
  if (!id) return false;
  const curated = resolveCuratedVideoSource(id);
  if (!curated) return false;
  // A story entry whose prose was never read against its span is not usable, whatever it says. The check
  // is on the ENTRY rather than on the film, because the film can only be as right as its source.
  const storyCheck = validateStoryEntryForUse(curated);
  if (!storyCheck.ok) throw new Error(`story video rejected: ${storyCheck.reason}`);
  const current = resolveComparableSourceText(curated);
  if (!current) return false;
  const stored = contentText(request);
  if (stored === current) return false;
  request.content = { ...content, textAr: current, text: current };
  console.log(
    "[template-video] Refreshed the request text from its curated source:",
    id,
    `stored ${stored.length} character(s), source ${current.length}`,
  );
  return true;
}

export async function validateSourceContent(request: GeneratedRequest) {
  let content = request.content || {};
  let text = contentText(request);
  if (refreshRequestTextFromCuratedSource(request, { onlyWhenBlank: true })) {
    // A curated entry that carries its text through a corpus pointer was written into the request
    // as empty, so the request reads as textless even though its source has text. Resolve it here
    // instead of refusing a request whose source is fine.
    content = request.content || {};
    text = contentText(request);
  }
  if (!text) throw new Error("Template video requires text/script/narration content.");
  // The line above asks what the fallbacks can assemble; this asks what the row actually stores. On a
  // source-locked row an empty `textAr` is the shape both published failures had, and a fallback is
  // exactly what carried the second one past this point.
  assertCompletableSourceText(request.category, content, String(request.id ?? request.title ?? "request"));
  if (content.workflow === "hady-program") {
    const episode = content.hadyEpisode as HadyEpisode | undefined;
    const reference = content.hadySourceReference && typeof content.hadySourceReference === "object"
      ? content.hadySourceReference as Record<string, unknown>
      : null;
    const review = content.hadyReview && typeof content.hadyReview === "object"
      ? content.hadyReview as Record<string, unknown>
      : null;
    const backgroundSet = new Set(Object.values(SHOW_TOPIC_BACKGROUNDS).flatMap((entry) => [entry.primary, ...entry.alternates]));
    const episodeCheck = episode
      ? validateHadyEpisodeForProduction(episode, backgroundSet)
      : { ok: false, errors: ["Hady episode snapshot is missing."] };
    // The row is not trusted to say it passed. The script is re-measured against the mushaf here and
    // the record on the row has to agree with what the gate measures now.
    const approvalCheck = episode
      ? verifyHadyApprovalForRender({
          review,
          week: episode.week,
          sourceId: hadyEpisodeSourceId(episode.segments),
          segments: episode.segments,
          corpus: mushafCorpus(),
        })
      : { ok: false as const, reason: "Hady episode snapshot is missing." };
    if (
      request.category !== "other" ||
      content.hadyShowId !== HADY_SHOW.id ||
      !episode ||
      episode.titleAr !== request.title ||
      episode.theme !== content.theme ||
      episode.background !== content.visualBackground ||
      !approvalCheck.ok ||
      !episode.review ||
      episode.review.status !== "approved" ||
      episode.review.reviewedAt !== review?.reviewedAt ||
      JSON.stringify(episode.review.approvedBy ?? null) !== JSON.stringify(review?.approvedBy ?? null) ||
      !reference ||
      reference.id !== content.sourceId ||
      reference.url !== content.sourceUrl ||
      typeof reference.label !== "string" ||
      !reference.label.trim() ||
      !["quran", "hadith", "story"].includes(String(reference.category)) ||
      !episodeCheck.ok ||
      text !== episode.segments.map((segment) => segment.text).join("\n\n")
    ) {
      throw new Error(
        "Hady episode failed server-side source, five-part script, Egyptian dialect, duration or approval validation: " +
          [...episodeCheck.errors, ...(approvalCheck.ok ? [] : [approvalCheck.reason])].join(" | "),
      );
    }
    const sourceCategory = reference.category as "quran" | "hadith" | "story";
    const source = await resolveVideoSource(sourceCategory, String(reference.id));
    if (
      !source ||
      source.id !== reference.id ||
      source.sourceUrl !== reference.url ||
      source.sourceLabel !== reference.label ||
      content.sourceId !== source.id ||
      content.sourceUrl !== source.sourceUrl ||
      !episode.segments[2]?.sourceRefs?.some((sourceRef) =>
        sourceRef.verified &&
        sourceRef.reference === source.id &&
        sourceRef.kind === "quran" ? sourceCategory === "quran"
          : sourceRef.kind === "hadith" ? sourceCategory === "hadith" : sourceCategory === "story",
      )
    ) {
      throw new Error("Hady episode source is missing, unpublished, or no longer matches the reviewed source reference.");
    }
    request.content = {
      ...content,
      sourceId: source.id,
      sourceUrl: source.sourceUrl,
      sourceLabel: "برنامج دقيقتين مع هادي — نص محرر راجع مصدره",
      textAr: text,
      audience: "general",
      voiceProfile: HADY_SHOW.host.hostVoiceProfile,
      maxDurationSeconds: HADY_MAX_VIDEO_SECONDS,
    };
    return;
  }
  if (request.category === "adhkar") {
    // Second gate, at the render rather than at the seed: a request that predates the guard, or
    // one written straight into the table, must still not draw a brief. The mark gate measures
    // where the marks are drawn; it cannot see that the words are a note to us.
    assertAdhkarCardText(
      String(content.textAr ?? content.text ?? ""),
      String(request.automation_key ?? request.id ?? "adhkar request"),
    );
    // Third gate, on the data: a request written straight into the table can still carry one of
    // the editorial topics, and those are known by id and by text rather than by phrasing.
    assertNotEditorialAdhkarSource(
      {
        id: typeof content.curatedSourceId === "string" ? content.curatedSourceId : content.sourceId,
        text: String(content.textAr ?? content.text ?? ""),
      },
      ADHKAR_EDITORIAL_BRIEFS,
      String(request.automation_key ?? request.id ?? "adhkar request"),
    );
  }
  if (["quran", "hadith", "dua", "adhkar", "story"].includes(request.category)) {
    let sourceId =
      typeof content.sourceId === "string"
        ? content.sourceId
        : typeof content.curatedSourceId === "string"
          ? content.curatedSourceId
          : "";
    if (request.category === "quran" && !sourceId) {
      const surahId = Number(content.surahId);
      const ayahNumber = Number(content.ayahNumber);
      if (Number.isInteger(surahId) && Number.isInteger(ayahNumber)) sourceId = `quran:${surahId}:${ayahNumber}`;
    }
    if (!sourceId) throw new Error(`${request.category} video rejected: a selected, published source is required.`);
    // A whole-chapter quran film plays the chapter and names no window, so it does not need a measured
    // ayah boundary; a window film does, because it cuts the recording at one. Until this exemption
    // existed, every chapter outside the fourteen with timings was unfilmable for a reason that had
    // nothing to do with whether it could be filmed - the Friday surah, 62, among them. The rule lives
    // in resolveQuranChapterSource so it reads as a rule rather than as an absence.
    const wholeChapterQuran = request.category === "quran" &&
      !content.quranWindow &&
      typeof content.audioStartMs !== "number" &&
      Number.isInteger(Number(content.surahId));
    const resolvedSource = wholeChapterQuran
      ? await resolveQuranChapterSource(Number(content.surahId))
      : ((await resolveVideoSource(request.category, sourceId)) ?? resolveCuratedVideoSource(sourceId));
    // A verse in a chapter with no bundled recording is still filmable when the row carries the
    // per-ayah file: the file IS the ayah, so there is nothing to cut and no boundaries to measure.
    // The provider check is the register's, not a second list - see perAyahAudioDecision.
    const source = resolvedSource ?? (request.category === "quran" && Number.isInteger(Number(content.surahId))
      ? await resolveQuranPerAyahSource({
          surahId: Number(content.surahId),
          ayahNumber: Number(content.ayahNumber) || 1,
          audioUrl: typeof content.audioUrl === "string" ? content.audioUrl : null,
        })
      : null);
    if (!source || source.category !== request.category) {
      // Name the cause. This message used to list four possibilities and be true of none of them: the
      // Friday film was refused because chapter 62 has no measured timings, and the refusal said the
      // source was missing or ungraded. A refusal that lists possibilities costs an hour every time it
      // fires.
      if (request.category === "quran") {
        const detail = await resolveQuranSourceDetail(Number(content.surahId), Number(content.ayahNumber) || 1);
        throw new Error(
          "quran video rejected: " +
            (detail.ok
              ? `the chapter resolves but the source id ${sourceId} did not resolve to a filmable verse or span`
              : `${detail.failure.message} (${detail.failure.reason})`),
        );
      }
      throw new Error(`${request.category} video rejected: source is missing, unpublished, unreferenced, or has no recorded grade.`);
    }
    // The comparison target comes from resolveComparableSourceText, which resolves a corpus-backed
    // curated entry to its dhikr. Comparing against the entry's own `text` compared against "" for
    // every adhkar entry after the corpus conversion, and a gate against "" rejects correct work.
    if (!narrationMatchesSourceText(text, resolveComparableSourceText(source))) throw new Error(`${request.category} video rejected: narration does not exactly match the current published source text.`);
    // A hadith film's text is checked against the corpus it claims, not only against the row it was built
    // from: the row can be edited after the fact, and the corpus is what a viewer would check. The verdict
    // is written onto the request so the record says which row the words were verified against rather
    // than that something, somewhere, approved them.
    if (request.category === "hadith") {
      const verification = await verifyHadithAgainstCorpus(text);
      if (!verification.ok) throw new Error(`hadith video rejected: ${verification.reason}`);
      request.content = {
        ...(request.content ?? {}),
        hadithVerification: {
          corpusId: verification.id,
          reference: verification.ref,
          grade: verification.grade,
          exact: verification.exact,
          verifiedAt: new Date().toISOString(),
          // Named rather than implied: an exact match is the whole hadith, a contained one is a segment of
          // a longer row. A record that says "verified" for both is the shape this replaces.
          scope: verification.exact ? "whole-row" : "segment-of-row",
        },
      };
      console.log(
        `[template-video] hadith verification ${request.id}: ${verification.exact ? "exact" : "segment of"} row ${verification.id}` +
          (verification.ref ? ` (${verification.ref})` : "") + (verification.grade ? `, grade ${verification.grade}` : ""),
      );
    }
    // The same register the publish side reads, read here too and for the same reason: a render is work
    // and a published film is a claim. #719 put the check on the way out and it held ten rows on
    // 2026-12-18; this puts it on the way in, so a film whose audio we cannot name and show a licence for
    // costs a refused request instead of a wasted render. It reads the repo's own register file - this
    // runs in Node on a GitHub Actions runner, so there is no deploy-time copy and no cache to drift.
    const recitationSourceId = typeof content.recitationSourceId === "string" ? content.recitationSourceId : null;
    const playedAudio = [content.audioUrl, source.audioUrl]
      .filter((value): value is string => typeof value === "string" && value.trim().length > 0);
    // Only a film that PLAYS a recitation is in the register's scope, and that is the same test the
    // publish side uses: a declared recitation source, or the bundled recording. A dua or a hadith is a
    // TTS narration and has no register entry to check - the first version of this gate sent
    // "editorial-friday-dua-mercy" to a register that lists recitations, and refused a Friday dua for
    // having no licence on audio it does not use.
    // A per-ayah bundled file is our own copy of the same recitation the register clears, so it counts
    // as playing a recitation and is checked against the register like the chapter scheme is.
    const playsRecitation = Boolean(recitationSourceId) ||
      playedAudio.some((url) => url.startsWith("bundled-quran://")) ||
      playedAudio.some((url) => parseBundledQuranAyahUrl(url) !== null);
    if (playsRecitation) {
      const rights = assertApprovedAudioSource({ sourceId: recitationSourceId, urls: playedAudio });
      if (!rights.ok) throw new Error(`${request.category} video rejected at render: ${rights.reason}`);
    }
    const isCanonicalKidsSeriesSource =
      source.category === "story" &&
      "audience" in source &&
      "generationMode" in source &&
      source.audience === "kids" &&
      source.generationMode === "free_deterministic_story_factory" &&
      typeof source.seriesId === "string" &&
      typeof source.seriesTitle === "string" &&
      Number.isInteger(Number(source.seasonNumber)) &&
      Number.isInteger(Number(source.episodeNumber)) &&
      typeof source.learningObjective === "string";

    request.content = {
      ...content,
      ...(request.content.curatedSourceId ? { curatedSourceId: source.id } : { sourceId: source.id }),
      ...(isCanonicalKidsSeriesSource ? {
        audience: "kids",
        aiMode: "original_kids_story",
        sourceType: "original_kids_fiction",
        seriesId: source.seriesId,
        seriesTitle: source.seriesTitle,
        seasonNumber: Number(source.seasonNumber),
        episodeNumber: Number(source.episodeNumber),
        episodeTitle: source.episodeTitle,
        learningObjective: source.learningObjective,
        ageGroup: source.ageGroup,
        visualTheme: source.visualTheme,
      } : { sourceType: request.category }),
      sourceUrl: source.sourceUrl,
      sourceLabel: source.sourceLabel,
      // The entry's own `text` is empty for every corpus-backed adhkar row - the dhikr lives
      // behind the corpus pointer - so writing it built requests with no text at all, and the
      // render then refused them for being textless. The request carries the resolved dhikr.
      textAr: resolveComparableSourceText(source) ?? source.text,
      text: resolveComparableSourceText(source) ?? source.text,
      ...(source.grade ? { gradeAr: source.grade } : {}),
      ...(source.audioUrl ? { audioUrl: source.audioUrl } : {}),
    };
  }
}

async function getVerifiedQuranAyahAudioUrl(
  surahId: number,
  ayahNumber: number,
  reciterCode: unknown,
  signal?: AbortSignal,
) {
  // The bundled CC0 set is chapter-level, so the audio identity is the surah, not the ayah.
  // Nothing here reaches the network and there is no CDN fallback: a surah with no bundled
  // file returns null and the caller refuses the request.
  void ayahNumber;
  void reciterCode;
  void signal;
  return bundledQuranAudioUrl(surahId);
}

async function assertPlayableOutput(outputPath: string, expectedWidth: number, expectedHeight: number, maxDurationSeconds: number = MAX_AUTO_VIDEO_SECONDS, signal?: AbortSignal): Promise<number> {
  const probe = await probeMedia(outputPath, signal);
  const streams = probe.streams ?? [];
  const video = streams.find((stream) => stream.codec_type === "video");
  const audio = streams.find((stream) => stream.codec_type === "audio");
  if (!video) throw new Error("Rendered output has no video stream.");
  if (!audio) throw new Error("Rendered output has no narration/audio stream.");
  const duration = Number(probe.format?.duration ?? 0);
  if (!Number.isFinite(duration) || duration < 1 || duration > maxDurationSeconds) throw new Error("Rendered output has an invalid duration for the requested program.");
  if ((video.width ?? 0) !== expectedWidth || (video.height ?? 0) !== expectedHeight) {
    throw new Error("Rendered output resolution mismatch: expected " + expectedWidth + "x" + expectedHeight + ", got " + (video.width || 0) + "x" + (video.height || 0) + ".");
  }
  if (video.codec_name !== "h264") throw new Error("Unexpected video codec: " + (video.codec_name || "unknown"));
  if (audio.codec_name !== "aac") throw new Error("Unexpected audio codec: " + (audio.codec_name || "unknown"));
  const bitrate = Number(video.bit_rate ?? 0);
  if (Number.isFinite(bitrate) && bitrate > 0 && bitrate < 350_000) throw new Error("Rendered output video bitrate is too low: " + bitrate + "bps.");
  return duration;
}

/**
 * The clip's caption, checked the way the renderer can answer about itself.
 *
 * The pixel detector that used to sit here tried to rediscover, from a picture, a fact the renderer
 * already had: that it wrote a caption and drew it. Swept across four rendered frames on 2026-12-21 it
 * found no setting that located the type on both captioned frames and returned null on both bare scrims,
 * which is what a detector looking at something other than glyphs does.
 *
 * Two cheaper questions replace it, and neither one guesses:
 *
 * 1. Is there a caption, and did it reach the frame? The ASS handed to ffmpeg carries a Dialogue line with
 *    non-empty text; the burn is the ass link in the filter chain that just ran; and the same frame
 *    rendered from the same chain without that link differs. A caption that never landed is then a failed
 *    assertion where it happened, rather than something a viewer sees on a published clip.
 *
 * 2. Can it be read where it was drawn? The ink and the picture directly behind it, in the caption's own
 *    pixels, against the floor its size calls for. The mask comes from the differential, so the ratio is
 *    computed only where the caption changed the frame - a ratio over a band that is mostly photograph is
 *    a measurement of the photograph.
 *
 * The probe frames are rendered from the same chain at the caption's own midpoint, so what the ratio
 * measures is the glyph against the scrim and the plate behind it, which is what a viewer reads.
 */
async function assertClipCaptionReadable(options: {
  assPath: string;
  backgroundPath: string;
  backgroundInputFlags: string[];
  filter: string;
  width: number;
  height: number;
  temp: string;
  signal?: AbortSignal;
}): Promise<{ ratio: number; inkPixels: number; differingPixels: number; at: number }> {
  const ass = await readFile(options.assPath, "utf8");
  const cues = assCaptionCues(ass);
  if (cues.length === 0) {
    throw new Error("clip rejected at render: the caption track has no Dialogue line with text in it, so this clip has nothing to read.");
  }
  const at = Number(((cues[0].start + cues[0].end) / 2).toFixed(2));
  const fontSizePx = assVerseFontSize(ass) ?? 35;
  // The chain without the caption, built from the chain that ran: the burn is the only difference between
  // the two frames, so whatever they differ by is the caption.
  const withoutAss = options.filter
    .split(",")
    .filter((link) => !link.startsWith("ass="))
    .join(",");
  if (withoutAss === options.filter) {
    throw new Error("clip rejected at render: the filter chain has no ass link, so the caption was never burned and there is nothing to check.");
  }
  const renderFrame = async (chain: string, name: string): Promise<ClipCaptionGrayFrame> => {
    const out = path.join(options.temp, name + ".gray");
    await execFileAsync(
      "ffmpeg",
      // -ss goes AFTER the input: seeking a looped still before it produced a frame with no caption on
      // it at all - 0 differing pixels against the same frame without the ass link - and a probe that
      // reads a bare frame would report a missing caption on every clip. After the input it decodes to
      // the caption's own moment, and the plate sits at the same zoom the shipped frame does.
      ["-v", "error", "-y", ...options.backgroundInputFlags, "-ss", at.toFixed(2),
       "-frames:v", "1", "-vf", chain, "-f", "rawvideo", "-pix_fmt", "gray", out],
      { maxBuffer: 32 * 1024 * 1024, signal: options.signal },
    );
    const bytes = new Uint8Array(await readFile(out));
    await rm(out, { force: true });
    const expected = options.width * options.height;
    if (bytes.length < expected) {
      throw new Error("clip caption probe frame " + name + " came back short: " + bytes.length + " of " + expected + " bytes.");
    }
    return { width: options.width, height: options.height, gray: bytes.subarray(0, expected) };
  };
  const withCaption = await renderFrame(options.filter, "clip-caption-with");
  const withoutCaption = await renderFrame(withoutAss, "clip-caption-without");
  const differing = differingPixels(withCaption, withoutCaption);
  const levels = captionLevels(withCaption, withoutCaption);
  const verdict = evaluateClipCaption({
    captionText: cues[0].text,
    differingPixels: differing,
    inkLevel: levels.inkLevel,
    backgroundLevel: levels.backgroundLevel,
    fontSizePx,
  });
  if (!verdict.ok) {
    throw new Error("clip rejected at render: " + String(verdict.reason) + ". Measured at " + at.toFixed(2) + "s over " + String(levels.inkPixels) + " caption pixels.");
  }
  console.log(
    "[template-video] caption " + String(verdict.ratio) + ":1 at " + at.toFixed(2) + "s over " + String(levels.inkPixels) +
    " ink pixels of " + String(differing) + " changed, floor " + String(verdict.floor) + ":1 for " + String(fontSizePx) + "px type",
  );
  return { ratio: Number(verdict.ratio), inkPixels: levels.inkPixels, differingPixels: differing, at };
}

/** The Dialogue lines in an ASS file that carry text, with their times. */
function assCaptionCues(ass: string): Array<{ start: number; end: number; text: string }> {
  const cues: Array<{ start: number; end: number; text: string }> = [];
  for (const line of ass.split("\n")) {
    if (!line.startsWith("Dialogue:")) continue;
    const parts = line.slice("Dialogue:".length).split(",");
    if (parts.length < 10) continue;
    const start = assTimeToSeconds(parts[1]);
    const end = assTimeToSeconds(parts[2]);
    const text = parts.slice(9).join(",").replace(/\{[^}]*\}/g, "").trim();
    if (start === null || end === null || !text) continue;
    cues.push({ start, end, text });
  }
  cues.sort((a, b) => a.start - b.start);
  return cues;
}

/** "0:00:03.50" to seconds. */
function assTimeToSeconds(value: string): number | null {
  const match = /^(\d+):(\d{2}):(\d{2})\.(\d{1,2})$/.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4].padEnd(2, "0")) / 100;
}

/** The verse style's font size, which is the size the floor is chosen from. */
function assVerseFontSize(ass: string): number | null {
  for (const line of ass.split("\n")) {
    if (!line.startsWith("Style: Verse,")) continue;
    const size = Number(line.split(",")[2]);
    return Number.isFinite(size) ? size : null;
  }
  return null;
}

/**
 * Score the end card of the finished master, not the poster.
 *
 * The poster is frame 0, and the three unreadable masters were unreadable at 24.7
 * seconds: every check that looked at the poster was green. This extracts the frame
 * the end card occupies and requires text that is not boxes.
 */
async function assertEndCardReadable(
  videoPath: string,
  assPath: string,
  durationSeconds: number,
  width: number,
  height: number,
  temp: string,
  signal?: AbortSignal,
  /**
   * The same chain without the credit lines, so the credit can be measured as what the render added rather
   * than as what is bright. Required: a check that falls back to an absolute brightness threshold when this
   * is missing is the instrument this replaces, and it would refuse good films again with a message that
   * looks authoritative.
   */
  probe?: { backgroundPath: string; backgroundInputFlags: string[]; filter: string },
): Promise<{ inkHeights: number[]; floorPx: number } | null> {
  const ass = await readFile(assPath, "utf8");
  const start = endCardTime(ass);
  const last = Math.max(0.1, durationSeconds - 0.2);
  // Two moments, not one. The credits fade in over 200 ms, so a single frame a fifth of a second into the
  // card can catch half-opacity lettering and read it as a sliver: on 2026-12-21 that refused a credit
  // that was there. The card is judged on the best of its frames, because a credit is readable if it is
  // readable at any moment it is on screen.
  const moments = start === null
    ? [Math.max(0.1, durationSeconds - 0.6)]
    : [
        Math.min(start + 0.35, last),
        Math.min(start + END_CARD_SECONDS / 2, last),
      ].filter((value, index, all) => all.indexOf(value) === index);
  const expected = width * height;
  const frames: Array<{ width: number; height: number; gray: Uint8Array; atSeconds: number }> = [];
  for (const [index, at] of moments.entries()) {
    const rawPath = path.join(temp, "end-card-" + index + ".gray");
    await execFileAsync(
      "ffmpeg",
      ["-v", "error", "-y", "-ss", at.toFixed(2), "-i", videoPath, "-frames:v", "1",
       "-f", "rawvideo", "-pix_fmt", "gray", rawPath],
      { maxBuffer: 8 * 1024 * 1024, signal },
    );
    const bytes = new Uint8Array(await readFile(rawPath));
    if (bytes.length < expected) {
      throw new Error("end card frame at " + at.toFixed(1) + "s came back short: " + bytes.length + " of " + expected + " bytes.");
    }
    frames.push({ width, height, gray: bytes.subarray(0, expected), atSeconds: at });
  }
  assertEndCardHasText(frames[0], frames[0].atSeconds);
  // Present is not the same as readable. The published master of 2026-12-20 carried both credits at
  // 10 px of ink on a 1920-tall frame, and every check that asked whether they were there said yes.
  const anchors = endCardCreditAnchors(ass);
  if (anchors.length === 0) return null;
  if (!probe) {
    throw new Error(
      "the end card could not be judged: the render did not pass the chain needed for the frame without the credits, so the credit's " +
        "height cannot be measured against what it changed. The check refuses to judge rather than fall back to an absolute brightness " +
        "threshold, which on 2026-12-21 read 89 px for one credit line and 31 px for another on the same card.",
    );
  }
  // The credit is what the render added. Each moment is rendered twice - with the credit lines and without
  // them - and the credit's height is the height of the block that changed. That question has an answer on a
  // dark card and on a cream card, which the brightness threshold did not: it read the card on one and a
  // sliver on the other.
  const bareAssPath = path.join(temp, "end-card-without-credits.ass");
  await writeFile(
    bareAssPath,
    ass.split("\n").filter((line) => !(line.startsWith("Dialogue:") && (line.slice("Dialogue:".length).split(",")[3] ?? "").trim() === "EndCard")).join("\n"),
    "utf8",
  );
  const bareChain = probe.filter.replace(/ass=filename=[^,:]+/, "ass=filename=" + bareAssPath);
  if (bareChain === probe.filter) {
    throw new Error("the end card could not be judged: the filter chain has no ass link, so the frame without the credits cannot be produced.");
  }
  const inkHeights = anchors.map(() => 0);
  for (const [index, at] of moments.entries()) {
    const barePath = path.join(temp, "end-card-bare-" + index + ".gray");
    try {
      await execFileAsync(
        "ffmpeg",
        ["-v", "error", "-y", ...probe.backgroundInputFlags, "-ss", at.toFixed(2), "-frames:v", "1",
         "-vf", bareChain, "-f", "rawvideo", "-pix_fmt", "gray", barePath],
        { maxBuffer: 32 * 1024 * 1024, signal },
      );
    } catch (error) {
      throw new Error(
        "the end card could not be judged: the frame without the credits could not be rendered at " + at.toFixed(2) +
          "s (" + String(error).slice(0, 200) + "). The check refuses to judge rather than fall back to an absolute brightness threshold.",
      );
    }
    const bareBytes = new Uint8Array(await readFile(barePath));
    await rm(barePath, { force: true });
    if (bareBytes.length < expected) {
      throw new Error("the end card could not be judged: the frame without the credits at " + at.toFixed(2) + "s came back short (" + bareBytes.length + " of " + expected + " bytes).");
    }
    const measured = measureCreditInkHeightsBetween({
      withCredit: frames[index],
      withoutCredit: { width, height, gray: bareBytes.subarray(0, expected) },
      anchors,
    });
    measured.forEach((value, position) => { if (value > inkHeights[position]) inkHeights[position] = value; });
  }
  const floorPx = Math.round(height * END_CARD_MIN_INK_FRACTION);
  const small = inkHeights.filter((ink) => ink < floorPx);
  if (small.length > 0) {
    throw new Error(
      "end card carries a credit " + small.join("/") + " px tall on a " + width + "x" + height + " frame at " +
        moments.map((at) => at.toFixed(2) + "s").join(", ") + "; the floor is " + floorPx + " px. A credit nobody can read is not a credit.",
    );
  }
  return { inkHeights, floorPx };
}

async function assertAudibleAudio(pathname: string, signal?: AbortSignal) {
  const { stderr } = await execFileAsync("ffmpeg", [
    "-hide_banner", "-i", pathname, "-vn", "-af", "volumedetect", "-f", "null", "-",
  ], { maxBuffer: 4 * 1024 * 1024, signal });
  const maximum = stderr.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
  const peakDb = maximum ? Number(maximum[1]) : Number.NEGATIVE_INFINITY;
  if (!Number.isFinite(peakDb) || peakDb < -50) {
    throw new Error("Rendered audio is silent or too quiet; refusing to mark the video complete.");
  }
  // A film that peaks at or above full scale is a defect in published content, not a preference:
  // on a recitation it is clipping. The render asks loudnorm for -1.5 dBTP, but an encoder can
  // overshoot the target it was given, so the delivered file is measured instead of trusted.
  // True peak, not sample peak: the overshoot that matters is between samples and a sample-peak
  // reading cannot see it.
  const { stderr: peakStderr } = await execFileAsync("ffmpeg", [
    "-hide_banner", "-nostats", "-i", pathname, "-vn",
    "-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-",
  ], { maxBuffer: 4 * 1024 * 1024, signal });
  // Measured, not trusted, and measured finely enough for the ceiling: ebur128's summary prints one
  // decimal, so -0.97 read as "-1.0" and passed a -1.0 limit it was over. loudnorm's JSON reports
  // the same true peak at two decimals, and the comparison carries an explicit margin.
  const truePeakDb = parseLoudnormTruePeakDbfs(peakStderr);
  if (truePeakDb === null) {
    throw new Error(
      "تعذّر قراءة ذروة الصوت في الملف الناتج، ويُرفض الفيلم بدل نشره بلا قياس. تحقق من سجل ffmpeg ثم أعد التوليد.",
    );
  }
  if (exceedsTruePeakCeiling(truePeakDb)) {
    throw new Error(
      "الملف الصوتي للفيلم يبلغ ذروته " +
        truePeakDb.toFixed(2) +
        " dBFS، وهو عند الحد المسموح " +
        TRUE_PEAK_CEILING_DBFS.toFixed(1) +
        " dBFS أو أعلى منه (بهامش قياس " +
        TRUE_PEAK_MEASUREMENT_MARGIN_DB.toFixed(2) +
        " dB)؛ يُرفض الفيلم بدل نشر صوت مقصوص. اضبط الكسب قبل الترميز ثم أعد التوليد.",
    );
  }
}

async function assertNarrationQuality(pathname: string, text: string, category: string, audience?: unknown, signal?: AbortSignal) {
  const probe = await probeMedia(pathname, signal);
  const duration = Number(probe.format?.duration ?? 0);
  if (!Number.isFinite(duration) || duration < 0.8) {
    throw new Error("Narration audio duration is invalid.");
  }

  const quality = evaluateArabicNarrationText(text, category);
  if (!quality.ok) {
    throw new Error("Arabic narration text QA failed: " + quality.errors.join(" | "));
  }
  if (quality.warnings.length) {
    console.warn("[template-video] Narration text warnings:", quality.warnings.join(" | "));
  }

  if (category === "quran") return;
  const wordsPerSecond = quality.wordCount / Math.max(duration, 0.1);
  const childDirected = category === "kids" || audience === "kids";
  const minWps = childDirected ? 0.65 : 0.75;
  const maxWps = childDirected ? 3.8 : category === "hadith" || category === "adhkar" ? 4.1 : 4.5;
  if (!Number.isFinite(wordsPerSecond) || wordsPerSecond < minWps || wordsPerSecond > maxWps) {
    throw new Error(
      "Arabic narration pace is outside the natural range: " +
        wordsPerSecond.toFixed(2) +
        " words/sec for " +
        category +
        ".",
    );
  }

  const { stderr } = await execFileAsync("ffmpeg", [
    "-hide_banner",
    "-i", pathname,
    "-af", "silencedetect=noise=-42dB:d=2.5",
    "-f", "null",
    "-",
  ], { maxBuffer: 4 * 1024 * 1024, signal });
  const longSilences = [...stderr.matchAll(/silence_duration:\s*([0-9.]+)/g)]
    .map((match) => Number(match[1]))
    .filter((value) => Number.isFinite(value) && value >= 2.5);
  if (longSilences.length > 0) {
    throw new Error("Arabic narration contains an unexpectedly long silent gap.");
  }
}

function requestedVideoShape(request: GeneratedRequest) {
  return resolveVideoResolution(request.content?.resolution, request.content?.videoFormat);
}

const HOOK_STYLE_VALUES = ["question", "reflection", "action", "balanced"];

// Flagged A/B of hook styles (VIDEO_HOOK_EXPERIMENT_ENABLED). Only fills a style
// when the request has none; never overrides an explicit admin choice, never
// touches kids content, and any lookup failure falls back to the old default.
async function applyHookExperiment(request: GeneratedRequest): Promise<void> {
  if (!isHookExperimentEnabled()) return;
  if (request.content?.audience === "kids" || HOOK_STYLE_VALUES.includes(String(request.content?.hookStyle ?? ""))) return;
  try {
    const requests = await supabaseServerAdminRequest<HookExperimentRequestRow[]>(
      "/rest/v1/video_generation_requests?content->>hookStyle=in.(question,reflection,action)&select=id,content&order=created_at.desc&limit=400",
    );
    const ids = (requests ?? []).map((row) => row.id);
    let queueRows: HookExperimentQueueRow[] = [];
    let insights: HookExperimentInsightRow[] = [];
    if (ids.length) {
      queueRows = (await supabaseServerAdminRequest<HookExperimentQueueRow[]>(
        "/rest/v1/social_publish_queue?content_id=in.(" + ids.join(",") + ")&select=id,content_id&limit=1000",
      )) ?? [];
      const queueIds = queueRows.map((row) => row.id);
      if (queueIds.length) {
        insights = (await supabaseServerAdminRequest<HookExperimentInsightRow[]>(
          "/rest/v1/social_post_insights?queue_id=in.(" + queueIds.join(",") + ")&select=queue_id,metrics&limit=2000",
        )) ?? [];
      }
    }
    const style = chooseHookStyle({
      seed: request.id,
      audience: request.content?.audience,
      stats: aggregateHookStyleStats(requests ?? [], queueRows, insights),
    });
    request.content = { ...request.content, hookStyle: style, hookStyleSource: "experiment" };
  } catch {
    // Experiment data is optional; keep the default hook.
  }
}

/**
 * The reviewed duration ceiling for one film, decided in one place.
 *
 * The QA gate and the QA's own block message each computed this separately and they disagreed: the
 * gate honoured the layl programme's 120 seconds while the message fell back to the 60-second default,
 * so a 90.5-second layl film was refused with a sentence naming a ceiling the gate never used. Two
 * call sites, one function, so they cannot disagree about what the ceiling is.
 *
 * The layl ceiling follows the **declared format** - the workflow and programId the row carries - and
 * not the verification result. A film of a two-minute series is a two-minute film whether or not its
 * source verification passed; `sourceVerified` stays its own gate and still blocks on its own terms.
 * The hady ceiling keeps its existing behaviour (verified hady editorial only) until someone makes the
 * same argument for it with the same evidence.
 */
export function reviewedDurationCeilingSeconds(input: {
  category: string | null | undefined;
  content: Record<string, unknown> | null | undefined;
  verifiedHadyEditorial: boolean;
}): number {
  // The numbers are the duration table's, not this function's. It used to hold 180, 135, 300 and 60
  // as its own literals while the render held 120, 135, 90 and 60 as its own, which is how a layl
  // film came to be reviewed against one ceiling and rendered against another.
  return reviewedCeilingFromTable(resolveVideoDurationClass(input));
}

async function renderVideo(request: GeneratedRequest, signal?: AbortSignal) {
  throwIfVideoLeaseAborted(signal);
  const renderStartedAt = Date.now();
  const isLaylProgram = request.content?.workflow === "layl-program" && request.content?.programId === "dakitayn-ma3-layl";
  const isHadyProgram = request.content?.workflow === "hady-program" && request.content?.hadyShowId === HADY_SHOW.id;
  const isProphetStoryRequest = request.content?.workflow === "prophet-story" && request.content?.audience === "kids";
  // The owner wants provider visuals for exactly four show types: Layl, Hadi, the
  // clay prophet stories and the project promo videos (user 47225231). Those keep
  // the garbled-text and near-black frame checks, but the source-locked ban does
  // not apply to them.
  const generativeVisualProgram =
    isLaylProgram ||
    isHadyProgram ||
    isProphetStoryRequest ||
    request.content?.workflow === "promo-campaign";
  // Five ceilings, five reasons, and they are deliberately not one number:
  //   Hady 135 and Layl 120 - server-authorized long-form programmes.
  //   story 90 - a whole arc; al-Qasas alone runs from the river to the sea, and cutting it to a
  //   verse card's cap drops the verse people remember.
  //   quran 90 - a chapter has to stay whole enough to be recognised, and Reels stops at 90.
  //   everything else - autoFilmMaxSeconds(), 30 by default, because length is what ordered the
  //   views on 2026-12-17: 25 seconds or less had a median of 28.5 views against 3.0 above it.
  const maxDurationSeconds = renderEnvelopeSeconds(resolveVideoDurationClass({
    category: request.category,
    content: request.content as Record<string, unknown> | null | undefined,
    verifiedHadyEditorial: isHadyProgram,
  }));
  // Before the gate, not after it: a source corrected since the request was written would
  // otherwise fail the narration comparison forever, and a retry replays the stored text.
  refreshRequestTextFromCuratedSource(request);
  await validateSourceContent(request);
  throwIfVideoLeaseAborted(signal);
  const boundTemplate = await bindTemplateVersion(request);
  throwIfVideoLeaseAborted(signal);
  assertKidsStoryContract(request);
  const kidsProductionManifest = resolveKidsProductionManifest(request);
  // The card body is not the narration. For adhkar the headline is the dhikr and the card carries
  // the count and the reference, so the middle of the video adds something instead of repeating
  // the top. Everything else draws the narration itself.
  // A hadith row is the whole report, isnad included, and the card used to draw the chain before it
  // reached the hadith. The card draws the matn; the row keeps its text.
  const text = request.category === "hadith"
    ? hadithCardText(contentText(request), String(request.id ?? request.title ?? "hadith request"))
    : request.category === "adhkar"
    ? adhkarCardCaption({
      count: Number(request.content?.countAr ?? request.content?.count ?? 1),
      reference: typeof request.content?.sourceLabel === "string" ? request.content.sourceLabel : "",
    })
    : contentText(request);
  const sourceUrl = contentSourceUrl(request);
  const [width, height] = requestedVideoShape(request).split("x").map(Number);
  if (!width || !height) throw new Error("Invalid video resolution.");
  const templateVersion = boundTemplate?.label ??
    (typeof request.content.templateVersion === "string" && request.content.templateVersion.trim()
      ? request.content.templateVersion.trim()
      : VIDEO_TEMPLATE_VERSION);
  const detectedFormat = width > height ? "horizontal" : "vertical";
  const sourceHashValue = sourceHash({
    sourceId: typeof request.content.sourceId === "string" ? request.content.sourceId : "",
    sourceUrl,
    text,
  });
  const contentHashValue = videoContentHash({
    category: request.category,
    sourceId: typeof request.content.sourceId === "string" ? request.content.sourceId : "",
    text,
    format: detectedFormat,
    templateVersion,
    language: typeof request.content.language === "string" ? request.content.language : "ar",
    style: boundTemplate?.config.assetKey ??
      (typeof request.content.style === "string" ? request.content.style : ""),
  });
  request.content = {
    ...request.content,
    templateVersion,
    sourceHash: sourceHashValue,
    contentHash: contentHashValue,
  };

  const temp = await mkdtemp(tmpdir() + "/zikr-template-video-");
  /**
 * Where libass looks for caption fonts.
 *
 * The repo vendors the Noto Arabic faces under public/fonts because the Quran captions
 * need a font with the Uthmani glyphs; libass is given that directory and still
 * finds the system fonts through fontconfig, so the non-Quran captions keep Noto.
 */
/**
 * The fonts directory for this render, after proving the family the captions ask
 * for is actually in it. A missing font is a render that would otherwise burn
 * notdef boxes into every caption and still exit 0.
 */
function captionFontDirFor(family: string): string {
  const dir = resolveCaptionFontDir();
  assertCaptionFontAvailable(family, dir);
  return dir;
}

function resolveCaptionFontDir(): string {
  const vendored = path.join(process.cwd(), "public", "fonts");
  return existsSync(vendored) ? vendored : "/usr/share/fonts/truetype/noto";
}

const assPath = temp + "/captions.ass";
  const outputPath = temp + "/video.mp4";
  const audioPath = temp + "/narration.mp3";
  let aiVideoPath: string | null = null;
  try {
    const isTemplatePreview = request.content.templatePreview === true;
    let aiPlan: AiVideoPlan = { ...DEFAULT_AI_VIDEO_PLAN };
    try {
      if (!isTemplatePreview && !isLaylProgram && !isHadyProgram && !isProphetStoryRequest) aiPlan = await generateAiVideoPlan(request, signal);
      throwIfVideoLeaseAborted(signal);
      request.content = {
        ...request.content,
        ai: {
          provider: isTemplatePreview ? "template-preview" : isLaylProgram ? "layl-local-template" : isHadyProgram ? "hady-local-cartoon" : isProphetStoryRequest ? "source-locked-symbolic-template" : "deterministic-fallback",
          model: null,
          reflection: aiPlan.reflection || null,
          socialCaption: aiPlan.socialCaption || null,
          scene: aiPlan.scene,
          motion: aiPlan.motion,
          generatedAt: new Date().toISOString(),
          sourceLocked: true,
          policyVersion: AI_VISUAL_POLICY_VERSION,
        },
      };
    } catch (error) {
      throwIfVideoLeaseAborted(signal);
      console.warn("[template-video] Gemini plan skipped for " + request.id + ": " + (error instanceof Error ? error.message : String(error)));
    }

    const persistedAi = request.content?.ai && typeof request.content.ai === "object"
      ? (request.content.ai as Partial<AiVideoPlan> & { scene?: AiVideoPlan["scene"]; motion?: AiVideoPlan["motion"]; provider?: string })
      : null;
    const hasGeminiCreativePlan = persistedAi?.provider === "google-gemini";
    const isKnownScene = (value: unknown): value is AiVideoPlan["scene"] =>
      isVideoSceneAllowedForAudience(value, request.content?.audience);
    const scene = boundTemplate
      ? videoTemplateScene(boundTemplate.config.assetKey)
      : hasGeminiCreativePlan && isKnownScene(persistedAi?.scene)
        ? persistedAi.scene
        : deterministicScene(request);
    const motion = boundTemplate
      ? boundTemplate.config.motion
      : hasGeminiCreativePlan && (persistedAi?.motion === "fade" || persistedAi?.motion === "slow")
        ? persistedAi.motion
        : resolveDeterministicVideoMotion(request.id);
    const audience: VideoTemplateAudience = request.content?.audience === "kids" ? "kids" : "general";
    const requestedVisualTheme = typeof request.content?.visualTheme === "string" && isVideoTemplateAssetAllowedForAudience(request.content.visualTheme as VideoTemplateAsset, audience)
      ? request.content.visualTheme as VideoTemplateAsset
      : null;
    const visualTheme = boundTemplate?.config.assetKey ?? requestedVisualTheme ?? resolveDeterministicVideoVisualTheme({
      id: request.id,
      category: request.category,
      audience,
    });
    request.content = {
      ...request.content,
      visualTheme,
      ...(persistedAi ? { ai: { ...persistedAi, scene, motion } } : {}),
    };
    const isVertical = height >= width;

    const narrationProfile = narrationProfileForRequest(request);
    // An adhkar film's length is the dhikr's length, so the count is decided here, from the row's own
    // text, before a voice is spent on it. The card draws the count; the narration says the words.
    const adhkarBaseText = request.category === "adhkar" ? contentText(request) : "";
    const adhkarStatedCount = Math.max(
      1,
      Math.trunc(Number(request.content?.countAr ?? (request.content as { count?: unknown } | null | undefined)?.count ?? 1) || 1),
    );
    // The count the row records, when it records one. It is kept unless the window answers a different
    // count, and the change is written onto the row rather than made quietly: a re-render that said the
    // dhikr a different number of times while its record still claimed the old one would be a film whose
    // own record is wrong.
    const adhkarRecordedRepetitions = Math.trunc(Number(request.content?.adhkarRepetitions ?? 0)) || 0;
    let narrationText: string;
    if (request.category === "adhkar") {
      const fit = adhkarRepetitionsInWindow({
        text: adhkarBaseText,
        statedCount: adhkarStatedCount,
        floorSeconds: AUTO_FILM_MIN_SECONDS,
        ceilingSeconds: AUTO_FILM_MAX_SECONDS,
      });
      // The starting count only. The authoritative answer is the measured one, further down, once the
      // voice has actually spoken: this estimate is a rate applied to characters and the voice does not
      // keep it. When the estimate finds no count, the row is still narrated once so the measurement
      // has a real number to answer from.
      const startingRepetitions = fit.fits ? fit.repetitions : Math.max(1, adhkarRecordedRepetitions || 1);
      narrationText = adhkarNarrationText(adhkarBaseText, startingRepetitions);
      if (startingRepetitions !== adhkarRecordedRepetitions) {
        request.content = {
          ...request.content,
          adhkarRepetitions: startingRepetitions,
          ...(adhkarRecordedRepetitions > 0 ? { adhkarRepetitionsFrom: adhkarRecordedRepetitions } : {}),
        };
        if (adhkarRecordedRepetitions > 0) {
          console.log(
            `[template-video] ${request.id}: the row recorded ${adhkarRecordedRepetitions} repetitions of the dhikr; the ${AUTO_FILM_MIN_SECONDS}-${AUTO_FILM_MAX_SECONDS}s window answers ${startingRepetitions}, and the row is updated to say so.`,
          );
        }
      }
    } else {
      narrationText = contentText(request);
    }
    // The card and the narration are the same string, and two of the doors that write an adhkar request
    // run this guard. The render did not, so a row written by any other door - a seeder, a migration, the
    // studio route before it called it - drew an empty card and narrated its description. This is the
    // last place before the words become a film.
    if (request.category === "adhkar") {
      assertAdhkarCardText(narrationText, String(request.id ?? request.title ?? "adhkar render"));
    }
    // The same hole, one category over. Three refusals guard a quran film's body, and all three run at
    // the seeder: resolveQuranFilmBody before the row is written, the no-ayahs check in the branch loop,
    // and the label check at creation. The render had none, so a quran row written by any other door -
    // and every row seeded before 2026-12-18 - still drew its own label in the verse panel, which is how
    // films published showing «سورة الماعون، الآيات ١-٧» twice and no ayah; the header of
    // quran-film-body.ts carries the count of rows seeded and of rows published before anyone looked at
    // a frame. That header also said the render refused a row with no ayahs, and until this check it did
    // not - a docstring promising a guarantee nobody implemented is a check that reads as passing. The
    // predicate is the seeder's own, so a row it would have refused is refused here too.
    if (request.category === "quran") {
      const quranBody = resolveQuranFilmBody({
        surahId: Number(request.content?.surahId) || 0,
        cardText: String(request.title ?? ""),
        bodyText: narrationText,
        ayahs: request.content?.quranAyahs,
        // A row written before quranAyahs existed carries the verse and not the list. The mushaf is
        // here, so the list is read back out of the body - exactly, or the refusal names the word that
        // differs. Without this the render refuses such a row for a corpus that has every ayah of it.
        corpus: mushafCorpus(),
        fromAyah: request.content?.fromAyah,
        toAyah: request.content?.toAyah,
      });
      if (!quranBody.ok) {
        throw new Error(
          "quran film " + String(request.id ?? request.title ?? "?") + " would draw its label instead of its verse: " + quranBody.reasonAr,
        );
      }
      if (quranBody.derived) {
        // Recorded on the row, so a reader can tell a row that carried its ayahs from a row whose
        // ayahs were read back out of its body. The ayahs themselves are not written here: the row
        // keeps the shape it was written with, and this says what the render made of it.
        request.content = { ...request.content, quranAyahsDerived: quranBody.derived };
      }
    }
    const narrationTextQuality = evaluateArabicNarrationText(narrationText, request.category);
    if (!narrationTextQuality.ok) {
      throw new Error("Narration content QA failed: " + narrationTextQuality.errors.join(" | "));
    }

    let audioUrl = await contentAudioUrl(request);
    if (request.category === "quran" && !audioUrl) {
      // The audio below is the bundled chapter file, so the reciter is the one who recorded it -
      // not whatever the row recorded when the CDN was still the source. Keeping the row's old code
      // here would print one reciter's name over another's voice.
      const reciter = bundledQuranReciterForRender();
      // The span fetch below goes to the verified recitation CDN, which needs the CDN's own reciter
      // code rather than the bundled file's: the two names must not be swapped, so they are two
      // variables and each is used only where its own audio is fetched.
      const spanReciter = resolveQuranVideoReciter(request.content?.reciterCode);
      // A span is whole ayahs: every ayah in it is fetched from the verified recitation and
      // joined in order, so the narration is the passage itself and never a trimmed one.
      const spanFrom = Number(request.content?.fromAyah ?? request.content?.ayahNumber);
      const spanTo = Number(request.content?.toAyah ?? request.content?.ayahNumber);
      const spanAyahs = Number.isInteger(spanFrom) && Number.isInteger(spanTo) && spanTo > spanFrom
        ? Array.from({ length: spanTo - spanFrom + 1 }, (_, index) => spanFrom + index)
        : [];
      if (spanAyahs.length > 1) {
        const spanUrls: string[] = [];
        for (const ayahNumber of spanAyahs) {
          const partUrl = await getVerifiedQuranAyahAudioUrl(
            Number(request.content?.surahId),
            ayahNumber,
            spanReciter.code,
            signal,
          );
          throwIfVideoLeaseAborted(signal);
          if (!partUrl) throw new Error("Verse span recitation is missing for ayah " + ayahNumber + ".");
          spanUrls.push(partUrl);
        }
        request.content = { ...request.content, spanAudioUrls: spanUrls, spanAyahs };
      }
      const verifiedAyahAudio = await getVerifiedQuranAyahAudioUrl(
        Number(request.content?.surahId),
        Number(request.content?.ayahNumber),
        reciter.code,
        signal,
      );
      throwIfVideoLeaseAborted(signal);
      if (verifiedAyahAudio) {
        audioUrl = verifiedAyahAudio;
        const attribution = quranReciterAttribution(reciter);
        const existingLabel = typeof request.content?.sourceLabel === "string" ? request.content.sourceLabel : "";
        request.content = {
          ...request.content,
          audioUrl: verifiedAyahAudio,
          audioSource: "bundled_quran_recitation",
          reciterCode: reciter.code,
          reciterNameAr: reciter.nameAr,
          reciterNameEn: reciter.nameEn,
          reciterSource: writableQuranReciterSource(reciter),
          reciterAudit: quranReciterAuditTrail(reciter),
          sourceLabel: existingLabel.includes(attribution) || !existingLabel
            ? existingLabel || attribution
            : existingLabel + " — " + attribution,
        };
      }
    }
    if (request.category === "quran" && !audioUrl) {
      throw new Error("Quran video rejected: verified human recitation audio is unavailable; TTS is never used for Quran.");
    }
    if (
      !isTemplatePreview &&
      boundTemplate?.config.audioPolicy === "verified-audio-only" &&
      !audioUrl
    ) {
      throw new Error("Template audio policy requires a verified source or human recording; synthetic narration is disabled.");
    }

    // The reciter the audio URL actually names, which is the only evidence of who is reciting.
    // contentAudioUrl is read first and the reciter-resolution branch only runs when it is empty,
    // so request.content.reciterCode can name a different man than the file that was fetched: on
    // 2026-12-13, 15 of 22 published Quran rows did exactly that, every one of them Alafasy audio.
    if (request.category === "quran") {
      request.content = {
        ...request.content,
        audioUrl: audioUrl ?? null,
        reciterAudioCode: reciterCodeFromAudioUrl(audioUrl),
      };
    }
    // Judged from the audio, not from the category label. Deriving this from the category made
    // video-audio-policy.ts's own refusal ("Canonical Quran audio cannot be used as a substitute for
    // a non-Quran category source") unreachable: a row labelled "other" that played a recitation file
    // was classified as generic source audio, and the policy that would have refused it never ran.
    const spanAudioCount = Array.isArray(request.content?.spanAudioUrls) ? request.content.spanAudioUrls.length : 0;
    const audioIsRecitation =
      Boolean(audioUrl) &&
      (request.category === "quran" ||
        spanAudioCount > 0 ||
        request.content?.audioSource === "bundled_quran_recitation" ||
        isRecitationAudioUrl(audioUrl));
    const audioSourceKind = audioUrl
      ? audioIsRecitation
        ? "quran_ayah_cdn" as const
        : request.content?.audioSource === "human_recording"
          ? "human_recording" as const
          : "source_audio" as const
      : null;
    const audioPolicy = resolveVideoAudioRenderPolicy({
      category: request.category,
      audience: request.content?.audience,
      requestedProfileId: narrationProfile.id,
      hasVerifiedAudioSource: Boolean(audioUrl),
      audioSourceKind,
    });
    const ttsVoice = audioPolicy.ttsVoice ?? "";
    const ttsRate = audioPolicy.ttsRate;
    const ttsPitch = audioPolicy.ttsPitch;

    // LTX is gone: its licence was never read, so a row hint naming it cannot select a provider.
    const preferredProvider =
      request.content.aiProviderHint === "hf_wan" ? ("hf_wan" as const) : undefined;
    const clipLibraryEnabled = engineConfig().clipLibraryEnabled;
    const preferredClipId =
      typeof request.content?.preferredClipId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(request.content.preferredClipId)
        ? request.content.preferredClipId
        : undefined;
    // Source-locked religious content never ships a generative provider visual. The
    // provider can invent imagery, and on 2026-12-02 a Quran render came back with
    // giant garbled Latin letters behind the verse. Approved clip-library footage is
    // still allowed; generative providers are not.
    const sourceLockedVisualCategory =
      ["quran", "hadith", "dua", "adhkar", "story"].includes(String(request.category)) &&
      !generativeVisualProgram;
    const canUseAiProvider =
      engineConfig().aiEnabled &&
      !["quran", "hadith", "dua", "adhkar"].includes(String(request.category)) &&
      engineConfig().order.some((provider) => provider !== "template" && provider !== "clip_library") &&
      aiAttemptsUsed < getAiAttemptsPerRunLimit();

    if (
      !isTemplatePreview &&
      (generativeVisualProgram
        ? canUseAiProvider || (clipLibraryEnabled && Boolean(preferredClipId))
        : (!boundTemplate || (Boolean(preferredClipId) && clipLibraryEnabled))) &&
      (clipLibraryEnabled || canUseAiProvider)
    ) {
      // Manual reviewed clips do not consume the AI attempt budget and remain available
      // when VIDEO_AI_ENABLED=false. Generative providers retain the existing free/AI gate.
      if (canUseAiProvider) aiAttemptsUsed += 1;
      const router = createVideoProviderRouter(
        async () => ({
          ok: false,
          provider: "template" as const,
          error: "The existing template renderer is handled by this worker.",
        }),
        process.env,
        {
          clipStore: clipLibraryEnabled ? new SupabaseClipLibraryStore() : null,
          // Kids films never take the ZeroGPU exemption: the free quota is a budget, not a guarantee.
          kidsOnly: request.content?.audience === "kids",
        },
      );
      const aiResult = await router.generate({
        requestId: request.id,
        title: request.title,
        description: request.description || "",
        category: request.category,
        text,
        audience: request.content?.audience === "kids" ? "kids" : "general",
        seriesTitle: typeof request.content?.seriesTitle === "string" ? request.content.seriesTitle : undefined,
        episodeNumber: Number.isInteger(Number(request.content?.episodeNumber)) ? Number(request.content.episodeNumber) : undefined,
        learningObjective: typeof request.content?.learningObjective === "string" ? request.content.learningObjective : undefined,
        sourceId:
          typeof request.content.sourceId === "string"
            ? request.content.sourceId
            : typeof request.content.curatedSourceId === "string"
              ? request.content.curatedSourceId
              : undefined,
        sourceUrl,
        format: isVertical ? "vertical" : "horizontal",
        durationSeconds: TARGET_VIDEO_SECONDS,
        language: "ar",
        style: scene,
        preferredProvider: clipLibraryEnabled ? "clip_library" : preferredProvider,
        preferredClipId,
      });
      throwIfVideoLeaseAborted(signal);
      if (aiResult.ok && sourceLockedVisualCategory && aiResult.provider !== "clip_library") {
        request.content = {
          ...request.content,
          aiProvider: aiResult.provider,
          aiProviderJobId: aiResult.providerJobId ?? null,
          clipLibraryRights: null,
          aiFallbackReason: "generated-visual-blocked-for-source-locked-content",
        };
        aiVideoPath = null;
      } else if (aiResult.ok && aiResult.localPath) {
        aiVideoPath = aiResult.localPath;
        // The same second write as the URL branch below: a provider that writes a local file is
        // still making a scene that would otherwise be deleted with the temp directory.
        if (shouldCaptureGeneratedScene(aiResult.provider)) {
          try {
            const size = (await stat(aiResult.localPath)).size;
            if (size > 0 && size <= MAX_PROVIDER_VIDEO_BYTES) {
              await captureGeneratedScene({
                bytes: await readFile(aiResult.localPath),
                clipPath: aiResult.localPath,
                request,
                title: request.title,
                visualTheme,
                planScene: typeof (aiResult as { scene?: unknown }).scene === "string" ? String((aiResult as { scene?: string }).scene) : undefined,
                signal,
              });
            }
          } catch (error) {
            console.warn("[video-worker] Scene capture from the provider file failed and was ignored: " + (error instanceof Error ? error.message : String(error)));
          }
        }
      } else if (aiResult.ok && aiResult.videoUrl) {
        // A clip-library result can carry several approved clips. Each is downloaded and
        // cut into one sequence, so a two-minute episode changes shot instead of looping a
        // single eight-second clip. Every URL goes through the same allowlist check.
        const remoteVideoUrls = (aiResult.videoUrls && aiResult.videoUrls.length > 0
          ? aiResult.videoUrls
          : [aiResult.videoUrl])
          // The free_api branch went with the provider: what remains can only be the clip
          // library, whose URLs must be our own Cloudinary host.
          .map((url) => aiResult.provider === "clip_library"
            ? assertCloudinaryVideoUrl(url, "Clip library", process.env.CLOUDINARY_CLOUD_NAME)
            : null);
        if (remoteVideoUrls.length === 0 || remoteVideoUrls.some((url) => !url)) {
          throw new Error("Video provider returned a URL outside its configured HTTPS media allowlist.");
        }
        const downloadedPaths: string[] = [];
        for (const [index, remoteVideoUrl] of remoteVideoUrls.entries()) {
          const response = await fetch(remoteVideoUrl as string, {
            redirect: "error",
            signal: videoOperationSignal(signal, 60_000),
          });
          if (!response.ok) {
            throw new Error("Video provider returned a media URL that could not be downloaded.");
          }
          const videoBytes = await readBoundedMediaResponse(response, MAX_PROVIDER_VIDEO_BYTES);
          if (videoBytes.byteLength < 1024) {
            throw new Error("Video provider media download is empty or suspiciously small.");
          }
          const clipPath = remoteVideoUrls.length > 1
            ? temp + "/ai-source-" + index + ".mp4"
            : temp + "/ai-source.mp4";
          await writeFile(clipPath, videoBytes);
          downloadedPaths.push(clipPath);
          // Keep the scene. A clip that is cut into one render and dropped is paid for once and
          // used once; the library is what makes the second video cheaper than the first. Only a
          // provider that made this clip may store it: a clip-library result is already a row.
          if (shouldCaptureGeneratedScene(aiResult.provider)) {
            await captureGeneratedScene({
              bytes: videoBytes,
              clipPath,
              request,
              title: request.title,
              visualTheme,
              planScene: typeof (aiResult as { scene?: unknown }).scene === "string" ? String((aiResult as { scene?: string }).scene) : undefined,
              signal,
            });
          }
        }
        const allowlistedUrls = remoteVideoUrls as string[];
        if (shouldBuildClipSequence(aiResult.provider, allowlistedUrls) && downloadedPaths.length > 1) {
          aiVideoPath = await buildClipSequence({
            tempDir: temp,
            inputPaths: downloadedPaths,
            width,
            height,
            signal,
          });
        } else {
          aiVideoPath = downloadedPaths[0];
        }
      }
      request.content = {
        ...request.content,
        aiProvider: aiResult.ok ? aiResult.provider : null,
        aiProviderJobId: aiResult.providerJobId ?? null,
        clipLibraryRights: aiResult.ok ? aiResult.clipLibraryRights ?? null : null,
        aiFallbackReason: aiResult.ok
          ? null
          : aiResult.error || "AI providers unavailable",
      };
    } else if (!isTemplatePreview && !isLaylProgram && !boundTemplate && engineConfig().aiEnabled && aiAttemptsUsed >= getAiAttemptsPerRunLimit()) {
      request.content = {
        ...request.content,
        aiProvider: null,
        aiFallbackReason: "AI per-run budget exhausted; deterministic template fallback used.",
      };
    }
    throwIfVideoLeaseAborted(signal);
    let audioKind = contentAudioKind(request, audioUrl);
    const spanAudioUrls = Array.isArray(request.content?.spanAudioUrls)
      ? (request.content.spanAudioUrls as unknown[]).filter((value): value is string => typeof value === "string")
      : [];
    if (spanAudioUrls.length > 1) {
      // Download every ayah of the span, then join them in order. Each part is capped like a
      // single narration, so a span cannot smuggle an oversized file past the audio limit.
      const partPaths: string[] = [];
      let spanBytes = 0;
      for (const [index, partUrl] of spanAudioUrls.entries()) {
        const response = await fetch(partUrl, { headers: { Accept: "audio/*" }, redirect: "error", signal: videoOperationSignal(signal, 60_000) });
        if (!response.ok) throw new Error("Verse span audio download failed (HTTP " + response.status + ").");
        const bytes = await readBoundedAudioResponse(response, MAX_VIDEO_AUDIO_BYTES);
        spanBytes += bytes.byteLength;
        if (spanBytes > MAX_VIDEO_AUDIO_BYTES) {
          throw new Error("Verse span audio exceeded the 15 MiB narration limit.");
        }
        const partPath = audioPath + ".part" + index + ".mp3";
        await writeFile(partPath, bytes);
        partPaths.push(partPath);
      }
      await concatAudioFiles(partPaths, audioPath, videoOperationSignal(signal, 120_000));
      for (const partPath of partPaths) await rm(partPath, { force: true });
    } else {
      // A clip plays the film's own audio window, taken from the master that was published.
      //
      // The film's audio is a build product - a concatenation of per-ayah parts, or a window of a chapter
      // file - so rebuilding it for a fifteen-second clip would mean reproducing the film's timeline to the
      // frame, which is the kind of second implementation that drifts. The master already is that timeline:
      // the window is cut from it, and the cut is the one the clip was planned with.
      const clipAudio = (() => {
        const block = request.content?.clip;
        if (!block || typeof block !== "object" || Array.isArray(block)) return null;
        const entry = block as Record<string, unknown>;
        const masterUrl = typeof entry.masterUrl === "string" ? entry.masterUrl.trim() : "";
        const inSeconds = Number(entry.inSeconds);
        const outSeconds = Number(entry.outSeconds);
        if (!masterUrl || !Number.isFinite(inSeconds) || !Number.isFinite(outSeconds) || outSeconds <= inSeconds) {
          return null;
        }
        return { masterUrl, inSeconds, outSeconds };
      })();
      const bundledAudioSurahId = bundledQuranSurahIdFromAudioUrl(audioUrl);
      const bundledAyah = parseBundledQuranAyahUrl(audioUrl);
      const bundledAudioPath = bundledAyah
        ? bundledQuranAyahLocalPath(bundledAyah.surahId, bundledAyah.ayahNumber)
        : bundledAudioSurahId === null ? null : bundledQuranLocalPath(bundledAudioSurahId);
      if (clipAudio) {
        const response = await fetch(clipAudio.masterUrl, {
          headers: { Accept: "video/mp4" },
          redirect: "error",
          signal: videoOperationSignal(signal, 120_000),
        });
        if (!response.ok) throw new Error("Clip master download failed (HTTP " + response.status + ").");
        const masterPath = audioPath + ".master.mp4";
        await writeFile(masterPath, Buffer.from(await response.arrayBuffer()));
        try {
          await execFileAsync(
            "ffmpeg",
            [
              "-y", "-loglevel", "error",
              "-ss", clipAudio.inSeconds.toFixed(3),
              "-t", (clipAudio.outSeconds - clipAudio.inSeconds).toFixed(3),
              "-i", masterPath,
              "-vn", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
              audioPath,
            ],
            { signal, timeout: 120_000 },
          );
        } finally {
          await rm(masterPath, { force: true });
        }
      } else if (audioUrl && bundledAudioPath) {
        // Read from the checkout, never over the network: the site's bot filter would refuse
        // the worker's own request and fail every render.
        const bundledBytes = await readFile(bundledAudioPath);
        if (!bundledBytes.byteLength) throw new Error("The bundled recitation file is empty: " + bundledAudioPath);
        if (bundledBytes.byteLength > MAX_VIDEO_AUDIO_BYTES) {
          throw new Error("The bundled recitation exceeds the 15 MiB narration limit: " + bundledAudioPath);
        }
        // A window film plays part of the chapter recording, cut at the measured boundary the splitter
        // planned. It re-encodes rather than stream-copying, and that is measured rather than assumed:
        // stream copy at a seek leaves a 623-sample fragment of a 1152-sample frame at the head, while the
        // encode lands exactly on the requested length and opens on the same short priming frame the
        // bundled file itself opens with. The head is silence either way (-51 dB for the first 0.35s), so
        // the fragment is inaudible - but a film should start on a frame, not inside one.
        const windowStartMs = Number(request.content?.audioStartMs);
        const windowEndMs = Number(request.content?.audioEndMs);
        const isWindowFilm =
          Number.isFinite(windowStartMs) && Number.isFinite(windowEndMs) && windowEndMs > windowStartMs;
        if (isWindowFilm) {
          await execFileAsync(
            "ffmpeg",
            [
              "-y", "-loglevel", "error",
              "-ss", (windowStartMs / 1000).toFixed(3),
              "-t", ((windowEndMs - windowStartMs) / 1000).toFixed(3),
              "-i", bundledAudioPath,
              "-c:a", "libmp3lame",
              "-q:a", "2",
              audioPath,
            ],
            { signal, timeout: 120_000 },
          );
        } else {
          await writeFile(audioPath, bundledBytes);
        }
      } else if (audioUrl) {
      const response = await fetch(audioUrl, { headers: { Accept: "audio/*" }, redirect: "error", signal: videoOperationSignal(signal, 60_000) });
      if (!response.ok) throw new Error("Audio download failed (HTTP " + response.status + ").");
      const declaredAudioBytes = Number(response.headers.get("content-length") ?? 0);
      if (Number.isFinite(declaredAudioBytes) && declaredAudioBytes > MAX_VIDEO_AUDIO_BYTES) {
        throw new Error("Audio download exceeded the 15 MiB narration limit.");
      }
      const bytes = await readBoundedAudioResponse(response, MAX_VIDEO_AUDIO_BYTES);
      await writeFile(audioPath, bytes);
    } else {
      if (audioPolicy.sourceMode !== "arabic_tts" || !audioPolicy.ttsVoice) {
        throw new Error("A verified recording is required by the selected audio policy; TTS fallback is disabled.");
      }
      try {
        await execFileAsync(
          getArabicTtsPython(),
          [
            "scripts/generate-arabic-voice.py",
            "--text", narrationText,
            "--output", audioPath,
            "--voice", ttsVoice,
            `--rate=${ttsRate}`,
            `--pitch=${ttsPitch}`,
          ],
          { maxBuffer: 4 * 1024 * 1024, signal },
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(
          "Arabic TTS failed (profile=" + narrationProfile.id + ", python=" + getArabicTtsPython() + "): " + message,
        );
      }
      audioKind = "arabic_tts_narration";
    }
    }

    await assertNarrationQuality(audioPath, narrationText, request.category, request.content?.audience, signal);
    throwIfVideoLeaseAborted(signal);
    const audioProbe = await probeMedia(audioPath, signal);
    let audioDuration = Number(audioProbe.format?.duration ?? 0);
    // The window, on the audio the voice actually produced rather than on the estimate above.
    //
    // This is the check that makes "the factory produces films that clear the gate" true rather than
    // hoped for. The estimate is a rate applied to characters, and this voice reads slower than it: the
    // two adhkar films of 23 December read 98 characters in 11.496 seconds and 30 in 3.072, which is 8.5
    // and 9.8 characters a second against the estimator's 11. So a count chosen to sit at 26 estimated
    // seconds can arrive at 35, and the gate refuses the finished film for passing a ceiling nothing
    // warned about. Here the film's length is known before a frame is drawn: if the count the voice was
    // given does not land inside the window, the count the measurement answers is synthesised once, and
    // a dhikr with no such count is refused with its numbers instead of encoded, uploaded and refused.
    if (request.category === "adhkar") {
      const insideWindow = (seconds: number) => seconds >= AUTO_FILM_MIN_SECONDS && seconds <= AUTO_FILM_MAX_SECONDS;
      if (!insideWindow(audioDuration + RENDER_AUDIO_TAIL_SECONDS)) {
        const spoken = Math.max(1, Number(request.content?.adhkarRepetitions ?? 1) || 1);
        const onePassSeconds = audioDuration / spoken;
        const measured = adhkarRepetitionsForSeconds({
          onePassSeconds,
          statedCount: adhkarStatedCount,
          floorSeconds: AUTO_FILM_MIN_SECONDS,
          ceilingSeconds: AUTO_FILM_MAX_SECONDS,
        });
        if (!measured.fits || audioKind !== "arabic_tts_narration") {
          // A recording this film does not own cannot be re-said, so its length is a fact rather than a
          // choice: it is refused here with the numbers, and the row says why in one sentence.
          throw new AdhkarWindowRefusalError({
            reason: measured.fits ? "overshoots-ceiling" : measured.reason,
            statedCount: measured.statedCount,
            shortestSeconds: onePassSeconds,
            longestSeconds: Math.max(onePassSeconds, audioDuration),
            floorSeconds: AUTO_FILM_MIN_SECONDS,
            ceilingSeconds: AUTO_FILM_MAX_SECONDS,
          });
        }
        narrationText = adhkarNarrationText(adhkarBaseText, measured.repetitions);
        request.content = { ...request.content, adhkarRepetitions: measured.repetitions, adhkarRepetitionsFrom: spoken };
        console.log(
          `[template-video] ${request.id}: the voice read the dhikr in ${onePassSeconds.toFixed(2)}s, so ${spoken} repetition(s) measured ${audioDuration.toFixed(2)}s against a ${AUTO_FILM_MIN_SECONDS}-${AUTO_FILM_MAX_SECONDS}s window; saying it ${measured.repetitions} time(s) is ${measured.seconds.toFixed(2)}s, and the voice is asked again.`,
        );
        await execFileAsync(
          getArabicTtsPython(),
          [
            "scripts/generate-arabic-voice.py",
            "--text", narrationText,
            "--output", audioPath,
            "--voice", ttsVoice,
            `--rate=${ttsRate}`,
            `--pitch=${ttsPitch}`,
          ],
          { maxBuffer: 4 * 1024 * 1024, signal },
        );
        await assertNarrationQuality(audioPath, narrationText, request.category, request.content?.audience, signal);
        const reprobe = await probeMedia(audioPath, signal);
        audioDuration = Number(reprobe.format?.duration ?? 0);
        if (!insideWindow(audioDuration + RENDER_AUDIO_TAIL_SECONDS)) {
          // The measurement was taken from the first reading and the voice is not perfectly steady, so
          // the second reading can land outside the window by a fraction. That is still a film the gate
          // would refuse, and it is refused here instead of after the encode.
          throw new AdhkarWindowRefusalError({
            reason: audioDuration + RENDER_AUDIO_TAIL_SECONDS > AUTO_FILM_MAX_SECONDS ? "overshoots-ceiling" : "cannot-reach-floor",
            statedCount: adhkarStatedCount,
            shortestSeconds: audioDuration / Math.max(1, measured.repetitions),
            longestSeconds: audioDuration,
            floorSeconds: AUTO_FILM_MIN_SECONDS,
            ceilingSeconds: AUTO_FILM_MAX_SECONDS,
          });
        }
      }
    }
    // A quran span is rendered up to the minute; a chapter is not padded at all and ships at the length its
    // recitation is. The gate reads the same distinction - durationEnvelope holds a span to
    // QURAN_FILM_MIN_SECONDS and gives a chapter no floor - so the renderer now reads it from the same
    // place the rest of the worker does: the film's own content, through quranWindowFromContent.
    // The length class is a fact about the film's own length, and the gate reads it off the row. The seeder
    // declares it for every row it writes, and has since 21 December; the rows the factory has to rebuild
    // were written before that, and the gate answers a row that says nothing with "the shorts envelope
    // applies" - a 43-second story refused at a 30-second ceiling it was never meant to meet. The render
    // knows the narration's length before it draws a frame, so it states the class here, by the same rule the
    // studio route and the seeder use, and only when the row says nothing: a class a person set is not the
    // render's to overwrite.
    if (typeof request.content?.longForm !== "boolean" && request.category !== "quran") {
      const measuredLengthClass = declaredLengthClass(audioDuration + RENDER_AUDIO_TAIL_SECONDS, request.category);
      if (measuredLengthClass) {
        request.content = { ...request.content, longForm: measuredLengthClass === "long" };
        console.log(
          `[template-video] ${request.id}: the row declared no length class; the narration measures ${(audioDuration + RENDER_AUDIO_TAIL_SECONDS).toFixed(1)}s, so the film is recorded as ${measuredLengthClass}-form.`,
        );
      }
    }
    // The window, for every short-family film and not only for adhkar.
    //
    // The adhkar branch above can repeat a dhikr by its own stated count and climb into the window. A dua, a
    // hadith or a story has no repetition to spend, so a text whose own narration is under the floor is a text
    // that cannot become a film - and rendering it spends an encode to be told so three steps later. It is
    // refused here, in the gate's own sentence and with its numbers, so the row says why it cannot be made
    // rather than the slot being silently empty. Five duas in the dead-master set are exactly this: 78 to 117
    // characters, 8.8 to 14.6 seconds, and no count to repeat them to.
    if (request.category !== "quran" && request.content?.longForm === false) {
      const shortFamilySeconds = audioDuration + RENDER_AUDIO_TAIL_SECONDS;
      if (shortFamilySeconds < AUTO_FILM_MIN_SECONDS || shortFamilySeconds > AUTO_FILM_MAX_SECONDS) {
        throw new AdhkarWindowRefusalError({
          reason: shortFamilySeconds < AUTO_FILM_MIN_SECONDS ? "cannot-reach-floor" : "overshoots-ceiling",
          statedCount: 1,
          shortestSeconds: shortFamilySeconds,
          longestSeconds: shortFamilySeconds,
          floorSeconds: AUTO_FILM_MIN_SECONDS,
          ceilingSeconds: AUTO_FILM_MAX_SECONDS,
        });
      }
    }
    const quranIsSpan = quranWindowFromContent(request.content, bundledQuranAyahCount) !== null;
    const duration = resolveRenderDuration(
      audioDuration,
      TARGET_VIDEO_SECONDS,
      maxDurationSeconds,
      quranFilmFloorSeconds(request.category === "quran" && quranIsSpan),
    );
    const storyboard = !isTemplatePreview &&
      !isLaylProgram &&
      !isHadyProgram &&
      !isProphetStoryRequest &&
      !aiVideoPath
      ? buildVideoStoryboard({
          requestId: request.id,
          category: request.category,
          audience: request.content?.audience === "kids" ? "kids" : "general",
          durationSeconds: duration,
          // The film's own ceiling, not a constant: a quran chapter may run to 300 seconds and an
          // adhkar film is still held to 135.
          maxDurationSeconds,
          assetTopic: resolveVideoAssetTopic({
            category: request.category,
            audience: request.content?.audience === "kids" ? "kids" : "general",
            contentType: request.content?.type,
            sourceType: request.content?.sourceType,
            aiMode: request.content?.aiMode,
          }),
          templateAssetKey: boundTemplate?.config.assetKey ?? null,
          visualTheme: requestedVisualTheme,
          ...(kidsProductionManifest ? {
            visualBeats: kidsProductionManifest.scenePack.safeVisualBeats.map((beat): VideoStoryboardVisualBeat => ({
              id: beat.id,
              narrationAnchor: beat.narrationAnchor,
              assetKey: beat.assetKey,
              characterCues: beat.characterCues,
            })),
          } : {}),
        })
      : null;
    // Render check: a source-locked video whose background came from a generative
    // provider is refused here, before any frame is drawn, so it can never reach
    // review or publishing.
    if (sourceLockedVisualCategory && aiVideoPath && request.content?.aiProvider !== "clip_library") {
      throw new Error(
        "Source-locked religious content cannot render a generated provider visual (provider=" +
          String(request.content?.aiProvider ?? "unknown") + ").",
      );
    }
    // The full-frame look draws its picture from the background store. A topic with no usable sequence
    // keeps the existing background path rather than falling back to a flat plate: a film that looks like
    // today is better than a film that looks still.
    // One family per film, and never the family the previous film used while another can serve it. The
    // choice records every family it passed over and why, so "why is it always clay" is a count later.
    // The type's own family, when the types screen has set one. Null - no row, no value, or a failed
    // read - is the behaviour this worker had before the setting existed, so a missing table cannot
    // change a single film.
    const studioType = studioTypeForRequest(request);
    const preferredFamily = studioType ? ((await loadTypeBackgroundFamilies()).get(studioType) ?? null) : null;
    const backgroundChoice = fullFrameLook().enabled
      ? pickFilmSequence(loadBackgroundStore(), backgroundTopicFor(request), request.id, {
          previousFamily: lastBackgroundFamily,
          platesNeeded: 4,
          preferredFamily,
        })
      : { sequence: null, family: null, considered: [] };
    const backgroundSequence: BackgroundSequence | null = backgroundChoice.sequence;
    if (backgroundSequence) {
      lastBackgroundFamily = backgroundChoice.family;
      console.log(
        `[video-worker] background family ${backgroundChoice.family} sequence ${backgroundSequence.id} for ${request.id}: ${backgroundSequence.plateIds.join(", ")}`,
      );
      for (const entry of backgroundChoice.considered) {
        console.log(`[video-worker] background family ${entry.family}: ${entry.reason}`);
      }
    }
    const backgroundPath = backgroundSequence
      ? await renderSequenceBackground(
          temp,
          backgroundSequence.plateIds.map((id) => {
            const plate = loadBackgroundStore().plates.find((candidate) => candidate.id === id);
            if (!plate) throw new Error("Background sequence names a plate the store does not hold: " + id);
            return path.join(process.cwd(), plate.path);
          }),
          width,
          height,
          signal,
        )
      : aiVideoPath || (
          storyboard
            ? await renderStoryboardBackground(temp, storyboard, width, height, signal)
            : await renderBackground(temp, scene, width, height, request.content, signal)
        );
    // Record the background the render actually drew, so the publish gate reviews
    // the shipped asset instead of a stale template pin.
    const renderedBackgroundKey = aiVideoPath
      ? null
      : storyboard
        ? (storyboard.scenes[0]?.assetKey ?? null)
        : renderAssetKeyFromTemplatePath(backgroundAsset(scene, request.content));
    const renderAssetBinding = resolveRenderAssetBinding({
      renderedAssetKey: renderedBackgroundKey,
      pinnedAssetKey: typeof request.content?.templateAssetKey === "string" ? request.content.templateAssetKey : null,
    });
    // With the picture filling the frame there is nowhere to hide a flat background, so the look renders
    // the scene plate through the same storyboard path the programmes use instead of a plain fill.
    const animatedBackground = Boolean(backgroundSequence) || (isHadyProgram && !aiVideoPath) || Boolean(storyboard) || fullFrameLook().enabled;
    throwIfVideoLeaseAborted(signal);
    // The studio can send a per-video look without pinning a template version, so the
    // override is read from the request itself and wins over the template's own block.
    // Without this the panel would accept numbers the render never reads.
    const requestedComposition = parseVideoCompositionOverrides(request.content?.composition);
    let lookDefaults: unknown = null;
    if (process.env.VIDEO_LOOK_DEFAULTS) {
      try {
        lookDefaults = JSON.parse(process.env.VIDEO_LOOK_DEFAULTS);
      } catch {
        console.warn("[video-worker] VIDEO_LOOK_DEFAULTS is not valid JSON; the renderer preset is used.");
      }
    }
    // Precedence: this video's own block, then the template version's block, then the
    // operator's saved default. A default never overwrites a deliberate choice.
    const effectiveComposition =
      requestedComposition ??
      boundTemplate?.config.composition ??
      parseVideoCompositionOverrides(lookDefaults);
    const compositionTemplate =
      boundTemplate?.config || effectiveComposition
        ? { ...(boundTemplate?.config ?? {}), ...(effectiveComposition ? { composition: effectiveComposition } : {}) }
        : undefined;
    const composition = resolveVideoComposition({
      category: request.category,
      audience: request.content?.audience,
      seed: request.id,
      width,
      height,
      template: compositionTemplate,
    });
    await writeFile(
      assPath,
      makeAss(
        text,
        request.title,
        typeof request.content?.sourceLabel === "string" && request.content.sourceLabel.trim() ? request.content.sourceLabel : sourceUrl,
        aiPlan.reflection || null,
        duration,
        audioDuration,
        composition,
        request.category,
        request.content?.audience,
        request.id,
        request.content?.hookStyle === "question" || request.content?.hookStyle === "reflection" || request.content?.hookStyle === "action"
          ? request.content.hookStyle
          : "balanced",
        typeof request.content?.hookLine === "string" ? request.content.hookLine : undefined,
        request,
        maxDurationSeconds,
      ),
      "utf8",
    );

    // Prove a glyph actually reaches the frame before the encode spends minutes on
    // it. Every check above this line reads a shape: the family is vendored, the
    // file exists, the filter has a fontsdir. Three videos shipped with notdef
    // boxes while all of those were true, so the probe renders one frame with this
    // composition's own styles and reads the pixels.
    {
      const probeFontDir = captionFontDirFor(composition.fontFamily);
      const probe = await probeCaptionRendering({
        assSource: await readFile(assPath, "utf8"),
        fontDir: probeFontDir,
        width,
        height,
        writeProbe: (ass: string) => {
          const probePath = path.join(temp, "caption-probe.ass");
          writeFileSync(probePath, ass, "utf8");
          return probePath;
        },
        run: async ({ assPath: probePath, fontDir, width: probeWidth, height: probeHeight }) => {
          const rawPath = path.join(temp, "caption-probe.gray");
          await execFileAsync(
            "ffmpeg",
            ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x101010:s=" + probeWidth + "x" + probeHeight + ":d=0.1",
             "-vf", "ass=filename=" + probePath + ":fontsdir=" + fontDir + CAPTION_SHAPING, "-frames:v", "1",
             "-f", "rawvideo", "-pix_fmt", "gray", rawPath],
            { maxBuffer: 8 * 1024 * 1024, signal },
          );
          return new Uint8Array(await readFile(rawPath));
        },
      });
      assertCaptionRendersArabic(probe, probeFontDir);
      // Boxes are not the only way Arabic can reach the frame wrong. On 2026-12-14 a Quran
      // verse published with every diacritic detached from its letter, and every check above
      // was green: the glyphs were real, the family was vendored, the file was on disk. This
      // reads where the marks sit against a frame that was looked at, and refuses the render
      // when they are not on their letters. A family nobody has verified is refused too,
      // rather than drawn unmeasured.
      // The weight is part of the face. Regular and bold Naskh are different fonts with different
      // advances, so a reference read from one and a probe drawn in the other reports marks that
      // moved because the face changed. On 2026-12-15 that refused every adhkar render with a
      // "detached marks" count while nothing was detached.
      const markLookup = captionMarkReferencesFor(composition.fontFamily, composition.captionBold);
      if (markLookup.status === "verified") {
        // Every verified verse is measured, not just the first. One verse is what let the defect
        // through: 108:1 comes out acceptable in Amiri on a renderer that drops mark offsets, so a
        // single-verse check was green on a video whose diacritics were detached.
        for (const reference of markLookup.references) {
          // Always the canonical frame, including the verse the glyph probe happens to use. Reusing
          // that probe for 108:1 kept the request's own caption style in the measurement and refused
          // a correct render at 18 of 31 marks - the same numbers the style mismatch produced before.
          const markProbe = await probeCaptionRendering({
                // The canonical style, not the request's: the reference was read from a frame drawn
                // this way, and a boxed caption would move the band the marks are measured against.
                assSource: buildCanonicalMarkProbeAss({
                  family: composition.fontFamily,
                  // The reference's own size, not the composition's: mark attachment is a shaping
                  // property and does not change with size, while the measurement does. Drawing at
                  // the composition's size measures pixel quantisation and reports it as detached
                  // marks - 5 of 28 at worst 0.169 for adhkar's 58 against a 64 reference.
                  size: reference.size,
                  text: reference.text,
                  width,
                  height,
                  bold: composition.captionBold,
                }),
                fontDir: probeFontDir,
                width,
                height,
                text: reference.text,
                override: canonicalMarkProbePosition(width, height),
                writeProbe: (ass: string) => {
                  const probePath = path.join(temp, "caption-marks-probe.ass");
                  writeFileSync(probePath, ass, "utf8");
                  return probePath;
                },
                run: async ({ assPath: probePath, fontDir, width: probeWidth, height: probeHeight }) => {
                  const rawPath = path.join(temp, "caption-marks-probe.gray");
                  await execFileAsync(
                    "ffmpeg",
                    ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x101010:s=" + probeWidth + "x" + probeHeight + ":d=0.1",
                     "-vf", "ass=filename=" + probePath + ":fontsdir=" + fontDir + CAPTION_SHAPING, "-frames:v", "1",
                     "-f", "rawvideo", "-pix_fmt", "gray", rawPath],
                    { maxBuffer: 8 * 1024 * 1024, signal },
                  );
                  return new Uint8Array(await readFile(rawPath));
                },
              });
          assertCaptionMarksAttached({ width, height, gray: markProbe.gray }, reference.layout, composition.fontFamily);
        }
      } else if (markLookup.status === "unverified_weight") {
        // The face is known, this weight of it is not. Refusing is the only honest option:
        // measuring against the other weight's references is what produced the false refusal.
        const drawn = composition.captionBold === 1 ? "bold" : "regular";
        const read = composition.captionBold === 1 ? "regular" : "bold";
        throw new Error(
          "caption marks: the " + drawn + " weight of \"" + composition.fontFamily + "\" has no " +
            "verified mark frame. The references for this face were read from its " + read + " weight, " +
            "and the two weights do not lay the same marks in the same pixels, so comparing them " +
            "reports moved marks that never moved. Draw this weight with " +
            "`node scripts/make-caption-mark-fixtures.mjs fixed`, look at the frame, read the marks " +
            "off it, and add the layout to caption-mark-reference.ts before it draws.",
        );
      } else if (request.category === "quran" && composition.fontFamily !== "Noto Sans Arabic") {
        // Every other category keeps the face it has always drawn with. The Quran path is the
        // one that must have been looked at: a face nobody verified is refused rather than
        // drawn unmeasured.
        throw new Error(
          "caption marks: no verified mark layout for \"" + composition.fontFamily + "\" on the Quran " +
            "path. Render the probe verse in it, look at the frame, and add the layout to " +
            "caption-mark-reference.ts before it draws a verse.",
        );
      }
    }

    const fadeOutStart = Math.max(0, duration - 0.8);
    const motionFilters = motion === "fade"
      ? ["fade=t=in:st=0:d=0.7", "fade=t=out:st=" + fadeOutStart.toFixed(2) + ":d=0.8"]
      : ["fade=t=in:st=0:d=0.5"];
    const panelX = composition.panelLeft;
    const panelY = composition.panelTop;
    const panelW = composition.panelPixelWidth;
    const panelH = composition.panelPixelHeight;
    const accentX = panelX + Math.round(panelW * 0.055);
    const accentY = panelY + Math.round(panelH * 0.075);
    const accentW = Math.max(24, Math.round(panelW * 0.28));
    // The full-frame look carries its own drift, measured rather than inherited: a slow zoom alone leaves a
    // flat plate looking still, so the frame also travels across the picture while it zooms.
    const fullFrame = fullFrameLook();
    // The camera's clock is the FILM's length, not a fixed frame count. `min(on/300,1)` reached the end
    // of its travel at ten seconds, so a 285-second film drifted for ten of them; the triangle wave runs
    // for the whole film and never pins at either end. Measured on the first long film: 8.8% of pixels
    // changing at 0:30, 0.0% at 3:20 and 0.0% at 4:30.
    const filmFrames = Math.max(30, Math.round(duration * 30));
    const motionCycle = lookMotionCycleExpression(filmFrames);
    const cameraX = fullFrame.enabled
      ? `(${fullFrame.panFromX}+${(fullFrame.panToX - fullFrame.panFromX).toFixed(3)}*${motionCycle})`
      : composition.cameraPath === "left-to-right" ? "(0.12+0.76*min(on/1800,1))"
        : composition.cameraPath === "right-to-left" ? "(0.88-0.76*min(on/1800,1))" : "0.50";
    const cameraY = fullFrame.enabled
      ? `(${fullFrame.panFromY}+${(fullFrame.panToY - fullFrame.panFromY).toFixed(3)}*${motionCycle})`
      : composition.cameraPath === "top-to-bottom" ? "(0.12+0.76*min(on/1800,1))"
        : composition.cameraPath === "bottom-to-top" ? "(0.88-0.76*min(on/1800,1))" : "0.50";
    // A zoom slow enough to be invisible between frames measures as a still, which is why the card films
    // read as frozen. The full-frame look steps the zoom per frame so consecutive frames differ.
    // The picture draws the same look the caption does: the clip band for a clip and for a vertical film at
    // or under a minute, the film band for everything else. The two resolve it from the same function, so the
    // scrim and the words cannot disagree about which band they are in.
    const look = lookForFilmShape({
      width,
      height,
      durationSeconds: duration,
      clip: Boolean(request.content?.clip),
    });
    const zoomStep = look.enabled ? look.zoomStepPerFrame : composition.zoomIncrement;
    const zoomCeiling = look.enabled ? look.zoomMax : 1.06;
    // `zoom+step` accumulates only inside one zoompan block, and with d=1 every frame is its own block, so
    // it reset to 1 each frame and the frame never moved - which is exactly the "frozen card" the
    // measurement found. Driving the zoom from the output frame number moves every frame by construction.
    // The zoom follows the same cycle, so it travels its whole range over the film instead of reaching
    // the ceiling in the first two seconds and stopping there.
    const zoomExpression = look.enabled
      ? "(1+" + (zoomCeiling - 1).toFixed(3) + "*" + motionCycle + ")"
      : "min(1+" + zoomStep + "*on," + zoomCeiling + ")";
    const cameraFilter =
      "zoompan=z='" + zoomExpression + "':x='(iw-iw/zoom)*" +
      cameraX + "':y='(ih-ih/zoom)*" + cameraY +
      "':d=1:s=" + width + "x" + height + ":fps=30";
    // A storyboard film has a camera too. This branch used to stop at scale and crop, so every quran,
    // adhan and story film - the ones with a storyboard - was drawn on a completely still plate: the
    // only movement in them was the crossfade between plates, which is why the measurement found 8.8% at
    // 0:30 where a cut happens and 0.0% everywhere else. The camera runs ACROSS the whole film rather
    // than resetting per plate, because a reset at each crossfade makes the picture lurch at every cut
    // while a continuous drift reads as one shot of the world behind the verse.
    const sourceFilter = storyboard
      ? `fps=30,scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,${cameraFilter}`
      : aiVideoPath || animatedBackground
        ? `fps=30,scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,${cameraFilter}`
        : cameraFilter;
    // The card is a rectangle covering 41% of the height with the picture behind it and empty space around
    // it. The full-frame look drops the card and keeps only a scrim under the caption, so the picture is
    // the frame rather than a picture inside a box. The geometry lives in the look, because clip mode needs
    // a second one: a film anchors the band to the frame, a clip anchors it to the caption's own bottom edge
    // and fades it out below that edge so nothing draws a line across the picture.
    const scrimBoxes = fullFrameScrimBoxes({ width, height, look });
    const panelBoxes = look.enabled
      ? scrimBoxes
      : [
          `drawbox=x=${panelX}:y=${panelY}:w=${panelW}:h=${panelH}:color=0x${composition.panelHex}@${composition.panelOpacity}:t=fill`,
          `drawbox=x=${panelX}:y=${panelY}:w=${panelW}:h=${panelH}:color=0x${composition.accentHex}@0.38:t=2`,
          `drawbox=x=${accentX}:y=${accentY}:w=${accentW}:h=${composition.accentThickness}:color=0x${composition.accentHex}@0.92:t=fill`,
          `drawbox=x=${panelX + panelW - composition.accentThickness - Math.round(panelW * 0.055)}:y=${panelY + Math.round(panelH * 0.075)}:w=${composition.accentThickness}:h=${Math.round(panelH * 0.28)}:color=0x${composition.accentHex}@0.62:t=fill`,
        ];
    const filter = [
      sourceFilter,
      ...panelBoxes,
      "eq=contrast=" + composition.contrast + ":saturation=" + composition.saturation + ":brightness=0.00",
      "unsharp=5:5:0.25:5:5:0.0",
      "vignette=PI/5",
      ...motionFilters,
      "ass=filename=" + assPath + ":fontsdir=" + captionFontDirFor(composition.fontFamily) + CAPTION_SHAPING,
      "format=yuv420p",
    ].join(",");
    // A fixed bitrate ceiling lets a two-minute episode outgrow the 50 MiB storage
    // ceiling, so the ceiling is derived from this render's own length.
    const renderBitrateCapBps = resolveRenderVideoBitrateCap(duration, isVertical);
    const args = [
      "-y", ...(aiVideoPath || animatedBackground ? ["-stream_loop", "-1", "-i", backgroundPath] : ["-loop", "1", "-framerate", "30", "-i", backgroundPath]), "-i", audioPath,
      "-map", "0:v:0",
      "-map", "1:a:0",
      "-t", duration.toFixed(2),
      "-vf", filter,
      "-c:v", "libx264", "-preset", "medium", "-crf", String(VIDEO_OUTPUT_CRF), "-profile:v", "high",
      "-maxrate", String(renderBitrateCapBps), "-bufsize", String(renderBitrateCapBps * 2),
      "-pix_fmt", "yuv420p", "-r", "30", "-movflags", "+faststart",
      "-metadata:s:v:0", "language=ara",
      "-c:a", "aac", "-b:a", VIDEO_AUDIO_BITRATE, "-ar", "48000", "-ac", "2",
      "-af", [
        "highpass=f=65",
        "lowpass=f=16000",
        "acompressor=threshold=-18dB:ratio=2.5:attack=20:release=250:makeup=2",
        "loudnorm=I=-16:TP=-1.5:LRA=11",
        `afade=t=out:st=${Math.max(0, audioDuration - 0.55).toFixed(2)}:d=${Math.min(0.55, Math.max(0.15, audioDuration)).toFixed(2)}`,
        `apad=whole_dur=${duration.toFixed(2)}s`,
      ].join(","),
      "-metadata:s:a:0", "language=ara",
      "-metadata", "title=" + request.title.slice(0, 180),
      "-metadata", "comment=ZIKR template " + VIDEO_TEMPLATE_VERSION,
      outputPath,
    ];
    await execFileAsync("ffmpeg", args, { maxBuffer: 4 * 1024 * 1024, signal });
    const renderedDurationSeconds = await assertPlayableOutput(outputPath, width, height, maxDurationSeconds, signal);
    // The look promises motion, so the delivered film is measured for it - across its whole length, and
    // on its lowest sampled second rather than its average. The first long film made under the look moved
    // for two seconds and sat still for 283; a mean would have called that acceptable.
    if (look.enabled) {
      // The shape decides how long a page may hold still. A long-form film holds one page across a whole
      // long ayah; a card film turns its page every few seconds, and the seconds between two turns
      // measure as still even though the film is exactly what it should be. The rule used to demand a
      // change in every second, which refused the form - see film-motion.ts for the measurements.
      const stillRunLimitSeconds = request.content.longForm === true
        ? MOTION_LONG_FORM_STILL_RUN_LIMIT_SECONDS
        : MOTION_STILL_RUN_LIMIT_SECONDS;
      const motion = measureFilmMotion(outputPath, renderedDurationSeconds, { limitSeconds: stillRunLimitSeconds });
      if (!motion.ok) throw new Error(`Film rejected at render: ${motion.reason}`);
      console.log(
        `[template-video] motion ${request.id}: longest still stretch ${motion.runs.longestStillSeconds}s of a ` +
          `${stillRunLimitSeconds}s limit, ${motion.runs.movingSeconds} of ${motion.runs.totalSeconds} seconds moving, ` +
          `over ${renderedDurationSeconds.toFixed(1)}s`,
      );
    }
    await assertAudibleAudio(outputPath, signal);
    const endCardInk = await assertEndCardReadable(outputPath, assPath, renderedDurationSeconds, width, height, temp, signal, {
      backgroundPath,
      backgroundInputFlags: aiVideoPath || animatedBackground
        ? ["-stream_loop", "-1", "-i", backgroundPath]
        : ["-loop", "1", "-framerate", "30", "-i", backgroundPath],
      filter,
    });
    // A clip is the form that publishes without a human reading it first, so its caption is checked on the
    // frame rather than assumed from the layout.
    if (look.clip) {
      await assertClipCaptionReadable({
        assPath,
        backgroundPath,
        backgroundInputFlags: aiVideoPath || animatedBackground
          ? ["-stream_loop", "-1", "-i", backgroundPath]
          : ["-loop", "1", "-framerate", "30", "-i", backgroundPath],
        filter,
        width,
        height,
        temp,
        signal,
      });
    }
    throwIfVideoLeaseAborted(signal);
    const renderDurationMs = Date.now() - renderStartedAt;

    const outputStats = await stat(outputPath);
    console.log(
      "[template-video] Rendered " + request.id + ": " + (outputStats.isFile() ? outputStats.size + " bytes" : "no regular file") +
        " for " + duration.toFixed(1) + "s at a " + Math.round(renderBitrateCapBps / 1000) + "kbps ceiling.",
    );
    if (!outputStats.isFile() || outputStats.size < 1024 || outputStats.size > MAX_PROVIDER_VIDEO_BYTES) {
      throw new Error(
        "Rendered MP4 must be between 1 KiB and 50 MiB before it is read into memory (got " +
          (outputStats.isFile() ? outputStats.size + " bytes" : "no regular file") +
          " for " + duration.toFixed(1) + "s at a " + Math.round(renderBitrateCapBps / 1000) + "kbps ceiling).",
      );
    }
    // Generated provider or clip-library footage can genuinely carry burned-in
    // captions; a project template background cannot, so its findings are warnings.
    // Layl draws its own captions into a band this composition computes. That band is our
    // layer, not footage, so the burned-in text screen ignores exactly it.
    const captionBand = isLaylProgram ? resolveCaptionBandRatio(composition) : null;
    // A clip that has been screened and cleared does not get re-litigated by the negative screen on
    // every render; an unscreened or flagged one still does. See clip-library-text-screen-trust.
    const textScreen = await textScreenForRender(request);
    // Every render draws its own card, and every card sits in a band this composition computes.
    // That band is our layer too, not footage, so the negative screen gets it as well - otherwise a
    // render that took clip footage screens its own card as someone else's burned-in caption and
    // refuses a correct film. Measured 2026-12-17 on a published dhikr render: 2 of 6 sampled frames
    // carry the card, and the same render passes when the lettering is down on the sampled frames,
    // which is why this read as an intermittent failure rather than a wall. Clamped so the
    // exclusion can never grow into switching the screen off.
    const ownCaptionBand = clampCaptionBand(resolveCaptionBandRatio(composition));
    const videoTechnicalQa = await createVideoTechnicalQaSnapshot(
      outputPath,
      request.id,
      temp,
      signal,
      {
        visualMode: aiVideoPath ? "provider" : "template",
        excludedTextBands: captionBand ? [captionBand, ownCaptionBand] : [ownCaptionBand],
        maxDurationSeconds,
        textScreen,
        captionBand: ownCaptionBand,
      },
    );
    // A film shorter than the narration it plays is a truncated render, and this is the only place
    // that can say so: the media gate measures the film against a length envelope and its refusal
    // reads the same for a cut film and a short script. On 2026-12-23 it refused two adhkar films at
    // 12.3s and 10.0s and both were short scripts - the narration was 11.496s and 3.072s, and 12.3 is
    // 11.496 plus the tail - but nothing in the record separated that from a muxer that stopped early.
    // Checked here, before the upload, so a truncated render never becomes a row a publisher can pick up.
    assertFilmCarriesItsNarration(
      Number(videoTechnicalQa.media?.durationSeconds ?? 0),
      audioDuration,
      String(request.automation_key ?? request.id ?? "this film"),
    );
    request.content = {
      ...request.content,
      videoTechnicalQa,
      videoTechnicalQaStatus: "passed",
      // The band this render drew its captions into, recorded so a later measurement of the same
      // file screens it the same way instead of reading our captions as burned-in footage.
      //
      // It records ownCaptionBand - the band the QA actually asserted against - rather than captionBand,
      // which is the Layl composition's band and null for every other film. Writing the null meant every
      // non-Layl render recorded «no caption band», and the revalidation then rejected its own film with
      // «this render recorded no caption band to assert against»: a QA that could not run reporting a
      // conclusion it had not reached.
      captionBand: ownCaptionBand,
    };
    const bytes = await readFile(outputPath);
    const storageKey = request.automation_key || request.id;
    const uploadedMedia = await storeGeneratedVideo(bytes, storageKey, signal);
    throwIfVideoLeaseAborted(signal);
    request.content = {
      ...request.content,
      audio: {
        kind: audioKind,
        policyVersion: audioPolicy.version,
        sourceMode: audioPolicy.sourceMode,
        sourceKind: audioPolicy.sourceKind,
        quranTtsAllowed: audioPolicy.quranTtsAllowed,
        voice: audioKind === "arabic_tts_narration" ? ttsVoice || null : null,
        voiceProfile: audioPolicy.profile.id,
        rate: ttsRate,
        pitch: ttsPitch,
        voiceOverrideAllowed: audioPolicy.voiceOverrideAllowed,
        narrationTextAuthority: audioPolicy.narrationTextAuthority,
        durationSeconds: audioDuration,
        sourceUrl: audioUrl || null,
        generatedAt: new Date().toISOString(),
      },
      mediaStorage: {
        provider: "cloudinary",
        publicId: uploadedMedia.publicId,
        bytes: uploadedMedia.bytes,
        // The sha of the bytes this render produced, carried so the catalog write does not have to
        // re-hash the film to record where its master lives.
        sha256: uploadedMedia.sha256,
      },
      // The publication gate reads the pin and the visual asset list at the top
      // level of content, so the binding has to land there, not only under render.
      ...(renderAssetBinding.templateAssetKey ? { templateAssetKey: renderAssetBinding.templateAssetKey } : {}),
      ...(renderAssetBinding.dropStalePin ? { templateConfigSnapshot: null, templateBindingMode: null } : {}),
      ...(storyboard ? { visualAssetKeys: [...new Set(storyboard.scenes.map((scene) => scene.assetKey))] } : {}),
      render: {
        templateVersion,
        resolution: width + "x" + height,
        durationSeconds: renderedDurationSeconds,
        scene,
        motion,
        sourceLocked: ["quran", "hadith", "dua", "adhkar", "story"].includes(request.category),
        aiVisualPolicyVersion: AI_VISUAL_POLICY_VERSION,
        generatedAt: new Date().toISOString(),
        // The credit's measured ink, smallest line first, so the publish gate can compare against the
        // floor without re-measuring the frame - and so a master rendered before the rule carries
        // nothing rather than claiming a version it never had.
        ...(endCardInk && endCardInk.inkHeights.length > 0
          ? {
              creditRuleVersion: CREDIT_RULE_VERSION,
              creditInkPx: Math.min(...endCardInk.inkHeights),
              creditLineCount: endCardInk.inkHeights.length,
              creditFloorPx: endCardInk.floorPx,
            }
          : {}),
        renderDurationMs,
        composition: composition.key,
        cameraPath: composition.cameraPath,
        captionTiming: "approved-text-audio-duration-verified",
        // The exact string this render handed the card. The verse gate reads this before it reads
        // `textAr`, so a row edited between the seed and the render cannot be approved on the strength
        // of a field the card never drew.
        cardText: text,
        captionPolicyVersion: VIDEO_AUDIO_POLICY_VERSION,
        captionTextWordCount: narrationText.trim().split(/\\s+/u).filter(Boolean).length,
        ...(renderAssetBinding.templateAssetKey ? { templateAssetKey: renderAssetBinding.templateAssetKey } : {}),
        ...(renderAssetBinding.dropStalePin ? { templateConfigSnapshot: null, templateBindingMode: null } : {}),
        visualEngine: storyboard ? storyboard.version : (aiVideoPath ? "provider-video" : "single-template"),
        ...(storyboard ? { storyboard: {
          version: storyboard.version,
          sceneCount: storyboard.scenes.length,
          totalDurationSeconds: storyboard.totalDurationSeconds,
          overlapSeconds: storyboard.overlapSeconds,
          scenes: storyboard.scenes.map((scene) => ({
            id: scene.id,
            index: scene.index,
            assetKey: scene.assetKey,
            startSeconds: scene.startSeconds,
            durationSeconds: scene.durationSeconds,
            transitionIn: scene.transitionIn,
            cameraPath: scene.cameraPath,
          })),
        } } : {}),
      },
    };
    return {
      videoUrl: uploadedMedia.secureUrl,
      posterUrl: uploadedMedia.posterUrl ?? null,
      releaseFallback: uploadedMedia.releaseFallback ?? null,
      scene,
      durationSeconds: renderedDurationSeconds,
      renderDurationMs,
      composition: composition.key,
      sourceHash: sourceHashValue,
      contentHash: contentHashValue,
      templateVersion,
    };
  } finally {
    await rm(temp, { recursive: true, force: true });
    if (aiVideoPath && aiVideoPath.startsWith(tmpdir()) && !aiVideoPath.startsWith(temp)) await rm(path.dirname(aiVideoPath), { recursive: true, force: true });
  }
}

export function buildAutomatedVideoQaChecklist(
  request: GeneratedRequest,
  rendered: {
    videoUrl: string;
    posterUrl?: string | null;
    releaseFallback?: { reason: string; at: string } | null;
    scene: string;
    renderDurationMs: number;
    sourceHash: string;
    contentHash: string;
    templateVersion: string;
  },
): VideoApprovalChecklist & { visualFailures: string[] } {
  const content = request.content ?? {};
  const audio = content.audio && typeof content.audio === "object"
    ? content.audio as Record<string, unknown>
    : {};
  const render = content.render && typeof content.render === "object"
    ? content.render as Record<string, unknown>
    : {};
  const media = content.mediaStorage && typeof content.mediaStorage === "object"
    ? content.mediaStorage as Record<string, unknown>
    : {};
  const category = request.category.trim().toLowerCase();
  const sourceId = typeof content.sourceId === "string" && content.sourceId.trim()
    ? content.sourceId.trim()
    : typeof content.curatedSourceId === "string" && content.curatedSourceId.trim()
      ? content.curatedSourceId.trim()
      : "";
  const sourceUrl = typeof content.sourceUrl === "string" ? content.sourceUrl : "";
  const sourceLabel = typeof content.sourceLabel === "string" ? content.sourceLabel : "";
  const sourceCategories = new Set(["quran", "hadith", "dua", "adhkar", "story"]);
  const isKidsSeries = content.audience === "kids" &&
    content.aiMode === "original_kids_story" &&
    content.sourceType === "original_kids_fiction" &&
    typeof content.seriesId === "string" && Boolean(content.seriesId.trim()) &&
    typeof content.seriesTitle === "string" && Boolean(content.seriesTitle.trim()) &&
    typeof content.learningObjective === "string" && Boolean(content.learningObjective.trim()) &&
    Number.isInteger(Number(content.seasonNumber)) && Number(content.seasonNumber) > 0 &&
    Number.isInteger(Number(content.episodeNumber)) && Number(content.episodeNumber) > 0;
  const isOriginalEditorial = content.audience !== "kids" &&
    category === "other" &&
    content.aiMode === "general_reminder" &&
    content.sourceType === "editorial" &&
    sourceLabel === "محتوى تحريري أصلي من منصة ذِكر" &&
    !hasSuspiciousReligiousAttribution(contentText(request));
  // The promotional_product_video acceptance stood here. It verified a request against the concept
  // set that no longer exists (19 Dec 2026), so a row of that shape now has no way to prove its
  // source and is held rather than rendered. That is the point of removing the second path: the
  // only promo that can be produced is the one the renderer produces from the library.
  const laylEpisode = content.workflow === "layl-program" &&
    content.programId === LAYL_PROGRAM_ID &&
    content.seriesId === LAYL_PROGRAM_ID &&
    // The programme was renamed on 30 December; a queued row still carries the old title and must keep
    // being a layl film. See LAYL_PROGRAM_TITLES in layl-program.ts.
    LAYL_PROGRAM_TITLES.includes(String(content.seriesTitle ?? "")) &&
    Number(content.seasonNumber) === 1
    ? LAYL_EPISODES.find((episode) =>
        episode.number === Number(content.episodeNumber) &&
        // Compared through the shared fold plus digit normalisation, not with ===: a row written with
        // Latin digits and a catalogue entry written with Arabic-Indic ones are the same reference, and
        // an exact compare made the film silently stop being a layl film. See foldForCatalogueComparison.
        // The label a row carries may be one the episode has since corrected - a reference fix must not
        // orphan the films already queued against the old one. See referenceHistory in layl-program.ts.
        [episode, ...(episode.referenceHistory ?? [])].some((entry) =>
          sameCatalogueValue(entry.referenceLabel, sourceLabel) &&
          sameCatalogueValue(entry.referenceUrl, sourceUrl)) &&
        sameCatalogueValue(episode.editorialNote, typeof content.editorialNote === "string" ? content.editorialNote : null) &&
        episode.visualBackground === content.visualBackground)
    : undefined;
  const isVerifiedLaylEditorial = category === "other" &&
    content.audience !== "kids" &&
    content.sourceType === "editorial" &&
    content.voiceProfile === LAYL_VOICE_PROFILE &&
    Boolean(laylEpisode) &&
    !hasSuspiciousReligiousAttribution(contentText(request));
  const isLaylProgram = Boolean(isVerifiedLaylEditorial);
  const hadyReview = content.hadyReview && typeof content.hadyReview === "object"
    ? content.hadyReview as Record<string, unknown>
    : {};
  const hadySource = content.hadySourceReference && typeof content.hadySourceReference === "object"
    ? content.hadySourceReference as Record<string, unknown>
    : {};
  const hadyEpisode = content.hadyEpisode && typeof content.hadyEpisode === "object"
    ? content.hadyEpisode as Record<string, unknown>
    : {};
  const isVerifiedHadyEditorial = category === "other" &&
    content.workflow === "hady-program" &&
    content.hadyShowId === HADY_SHOW.id &&
    content.aiMode === "hady_program" &&
    content.sourceType === "editorial" &&
    content.voiceProfile === HADY_SHOW.host.hostVoiceProfile &&
    hadyReview.status === "approved" &&
    typeof hadyReview.reviewer === "string" && Boolean(hadyReview.reviewer.trim()) &&
    !hadyReview.reviewer.startsWith("system:") &&
    typeof hadyReview.reviewedAt === "string" && Number.isFinite(Date.parse(hadyReview.reviewedAt)) &&
    hadySource.id === content.sourceId &&
    hadySource.url === content.sourceUrl &&
    typeof hadySource.label === "string" && Boolean(hadySource.label.trim()) &&
    /^https:\/\//i.test(String(hadySource.url ?? "")) &&
    Array.isArray(hadyEpisode.segments) && hadyEpisode.segments.length === HADY_SHOW.segments.length &&
    !hasSuspiciousReligiousAttribution(contentText(request));
  const prophetReview = content.prophetSourceReview && typeof content.prophetSourceReview === "object"
    ? content.prophetSourceReview as Record<string, unknown>
    : null;
  const prophetCandidate = content.workflow === "prophet-story"
    ? buildProphetEpisodeCandidate(String(content.prophetId ?? ""), Number(content.prophetBeatSequence))
    : null;
  const prophetValidation = prophetCandidate
    ? validateProphetEpisodeForQueue(prophetCandidate, prophetReview as Parameters<typeof validateProphetEpisodeForQueue>[1])
    : { ok: false, errors: [] as string[] };
  const isVerifiedProphetStory = category === "other" &&
    content.audience === "kids" &&
    content.workflow === "prophet-story" &&
    content.aiMode === "source_locked" &&
    content.sourceType === "prophet_story" &&
    Boolean(prophetCandidate) &&
    prophetValidation.ok &&
    sourceId === prophetCandidate?.id &&
    contentText(request) === prophetCandidate?.researchSummaryAr &&
    sourceUrl === prophetCandidate?.sourceUrls[0] &&
    content.seriesId === prophetCandidate?.seriesId &&
    content.seriesTitle === prophetCandidate?.seriesTitleAr &&
    content.clayVisualGuidance === prophetCandidate?.clayVisualGuidance &&
    JSON.stringify(content.prophetVisualRules) === JSON.stringify(prophetCandidate?.visualRules) &&
    content.visualTheme === "kids-nature";
  const sourceVerified = sourceCategories.has(category)
    ? Boolean(sourceId && /^https:\/\//i.test(sourceUrl) && sourceLabel.trim() && render.sourceLocked === true)
    : isKidsSeries || isVerifiedProphetStory || isOriginalEditorial || isVerifiedLaylEditorial || isVerifiedHadyEditorial;

  const audioKind = typeof audio.kind === "string" ? audio.kind : "";
  const voiceProfile = typeof audio.voiceProfile === "string" ? audio.voiceProfile : "";
  const approvedVoiceProfiles = new Set([
    "quran_reciter", "hadith_male_msa", "documentary_male_msa", "kids_friendly",
    "documentary_female_msa", "egyptian_female_story", "egyptian_male_story", "levant_male_story",
  ]);
  const audioReviewed = approvedVoiceProfiles.has(voiceProfile) &&
    (!isLaylProgram || voiceProfile === LAYL_VOICE_PROFILE) &&
    (!isVerifiedHadyEditorial || voiceProfile === HADY_SHOW.host.hostVoiceProfile) &&
    (category === "quran"
      ? audioKind === "verified_quran_recitation"
      : audioKind === "arabic_tts_narration" ||
        (audioKind === "source_audio" && content.audioRightsVerified === true));

  const allowedProviders = new Set(["hf_ltx_fast", "hf_wan", "template", "clip_library"]);
  const aiProvider = typeof content.aiProvider === "string" ? content.aiProvider : "";
  const providerAllowed = !aiProvider || allowedProviders.has(aiProvider);
  const visualAudience: VideoTemplateAudience = content.audience === "kids" ? "kids" : "general";
  const clipLibraryRightsReviewed = aiProvider !== "clip_library" || isClipLibraryRightsSnapshotValid(
    content.clipLibraryRights,
    {
      clipId: typeof content.aiProviderJobId === "string" ? content.aiProviderJobId : "",
      category: visualAudience === "kids" ? "kids" : category,
      audience: visualAudience,
    },
  );
  const allowedScenes = new Set(["calm", "dawn", "night", "gold", "emerald", "paper", "rose"]);
  const allowedMotions = new Set(["fade", "slow"]);
  const parsedMediaUrl = (() => {
    try { return new URL(rendered.videoUrl); } catch { return null; }
  })();
  // The name is historical: the question is whether the master is one of ours, and since
  // 2026-12-20 that is either Cloudinary or our own media release. Left named as it was because
  // this boolean is a key in the stored QA snapshot and the approval fingerprint hashes it.
  const cloudinaryVerified = parsedMediaUrl?.protocol === "https:" &&
    (parsedMediaUrl.hostname === "res.cloudinary.com" || isMediaReleaseUrl(rendered.videoUrl)) &&
    (isMediaReleaseUrl(rendered.videoUrl) || parsedMediaUrl.pathname.includes("/video/upload/")) &&
    media.provider === "cloudinary" &&
    typeof media.publicId === "string" && Boolean(media.publicId.trim()) &&
    Number(media.bytes) >= 1024;
  const technicalQa = content.videoTechnicalQa && typeof content.videoTechnicalQa === "object" && !Array.isArray(content.videoTechnicalQa)
    ? content.videoTechnicalQa as QaSnapshot
    : null;
  const technicalQaPassed = Boolean(
    technicalQa &&
    content.videoTechnicalQaStatus === "passed" &&
    technicalQa.canaryId === request.id &&
    technicalQa.engine === VIDEO_FRAME_DIVERSITY_ENGINE &&
    technicalQa.version === VIDEO_FRAME_DIVERSITY_VERSION &&
    verifyQaSnapshot(technicalQa) &&
    technicalQa.report?.passed === true &&
    // The snapshot's own envelope, not the default: a long-form film is measured against the limit it
    // was rendered for. Without this the validator fell back to the 135-second ordinary cap, so a
    // 285-second film's media facts were "invalid" and the whole visual check failed on a duration the
    // render had already been granted. This is the sixth per-class ceiling found in one day, and the
    // first one that made a gate report a visual failure.
    isVideoMediaFactsValid(technicalQa.media, mediaDurationLimitFor(technicalQa.envelope)),
  );
  const renderDuration = Number(render.durationSeconds);
  // The QA's own duration ceiling, per class. It was 60 for everything that was not Layl or Hady, so a
  // 285-second quran film - a length #981 made legal and the storyboard ceiling already follows - came back
  // with visualsReviewed false and the publish held, with the reason reading as a visual problem rather
  // than a length one. This is the same defect as the 135 ceiling in the storyboard: a limit left behind
  // when the class ceiling moved.
  const maximumReviewedDuration = reviewedDurationCeilingSeconds({
    category: request.category,
    content,
    verifiedHadyEditorial: isVerifiedHadyEditorial,
  });
  const resolutionValid = render.resolution === "1080x1920" || render.resolution === "1920x1080";
  const visualTheme = typeof content.visualTheme === "string" ? content.visualTheme : "";
  const visualThemeReviewed = visualTheme
    ? isVideoTemplateAssetAllowedForAudience(visualTheme as VideoTemplateAsset, visualAudience)
    : allowedScenes.has(rendered.scene);
  // A single boolean named «visualsReviewed» cannot say WHY. On 2026-12-18 a 285-second film came back
  // with it false and the only way to find out which of twelve conditions failed was to read the source -
  // and the first answer I gave was wrong, because I picked the condition that looked most likely rather
  // than the one that was. So the conditions are named, and the QA record carries the ones that failed.
  const visualConditions: Record<string, boolean> = {
    technicalQaPassed,
    visualThemeReviewed,
    sceneAllowed: allowedScenes.has(rendered.scene),
    motionAllowed: allowedMotions.has(String(render.motion)),
    visualPolicyVersionCurrent: render.aiVisualPolicyVersion === AI_VISUAL_POLICY_VERSION,
    compositionNamed: typeof render.composition === "string" && Boolean(render.composition.trim()),
    providerAllowed,
    clipLibraryRightsReviewed,
    cloudinaryVerified,
    resolutionValid,
    durationWithinReviewedCeiling:
      Number.isFinite(renderDuration) && renderDuration >= 1 && renderDuration <= maximumReviewedDuration,
    templateVersionCurrent: rendered.templateVersion === render.templateVersion,
  };
  const visualFailures = Object.entries(visualConditions).filter(([, ok]) => !ok).map(([name]) => name);
  const visualsReviewed = visualFailures.length === 0;

  const narration = contentText(request);
  const narrationQuality = evaluateArabicNarrationText(narration, category);
  const ai = content.ai && typeof content.ai === "object" && !Array.isArray(content.ai)
    ? content.ai as Record<string, unknown>
    : {};
  const kidsEditorialTextSafe = content.audience !== "kids" || [
    request.title,
    request.description ?? "",
    narration,
    typeof ai.reflection === "string" ? ai.reflection : "",
    typeof ai.socialCaption === "string" ? ai.socialCaption : "",
  ].every((value) => !containsKidsPersonalDataSolicitation(value));
  const kidsManifest = content.audience === "kids" && content.kidsProductionManifest && typeof content.kidsProductionManifest === "object"
    ? content.kidsProductionManifest as Record<string, unknown>
    : null;
  const kidsManifestReviewed = !isKidsSeries || Boolean(
    kidsManifest &&
    kidsManifest.version === "kids-video-production-v1" &&
    typeof kidsManifest.manifestSha256 === "string" &&
    kidsManifest.manifestSha256 === content.kidsProductionManifestSha256 &&
    Array.isArray((kidsManifest.scenePack as Record<string, unknown> | undefined)?.safeVisualBeats) &&
    ((kidsManifest.scenePack as Record<string, unknown>).safeVisualBeats as unknown[]).length === 4 &&
    Array.isArray((kidsManifest.characterContinuity as Record<string, unknown> | undefined)?.characters) &&
    ((kidsManifest.characterContinuity as Record<string, unknown>).characters as unknown[]).length >= 2
  );
  const captionsReviewed = kidsEditorialTextSafe && narrationQuality.ok && kidsManifestReviewed &&
    narration.length >= 8 &&
    render.captionTiming === "approved-text-audio-duration-verified" &&
    render.captionPolicyVersion === VIDEO_AUDIO_POLICY_VERSION &&
    typeof render.composition === "string" && Boolean(render.composition.trim()) &&
    !/https?:\/\//i.test(narration);

  // No user-uploaded audio or custom video endpoints are auto-published.
  // Quran recitation must be the verified recitation track; other categories
  // use the approved ZIKR TTS profiles unless a source explicitly carries rights clearance.
  const rightsReviewed = sourceVerified &&
    audioReviewed &&
    providerAllowed &&
    clipLibraryRightsReviewed &&
    (audioKind !== "source_audio" || content.audioRightsVerified === true) &&
    audioKind !== "user_supplied_human_recording" &&
    cloudinaryVerified;

  return {
    sourceVerified,
    audioReviewed,
    visualsReviewed,
    captionsReviewed,
    rightsReviewed,
    visualFailures,
  };
}

/**
 * The credit that travels with a Quran video, built from the reciter the row was rendered
 * with.
 *
 * This used to name مشاري راشد العفاسي on every Quran video regardless of which reciter the
 * audio URL named. That is a false attribution rather than a missing credit, and a viewer
 * cannot detect it: the row carries the reciter, so the caption can carry the right one.
 *
 * The wording is the one the terms prescribe - "Quran data provided by Quran Foundation." -
 * plus the separate reciter credit §3.1 asks for ("Credit Quran Foundation and the reciter").
 */
export function quranFoundationCreditLine(reciterNameAr?: string | null): string {
  return verseCaptionCredit(reciterNameAr);
}

function buildAutomatedSocialCaption(request: GeneratedRequest, publicUrl: string) {
  const content = request.content ?? {};
  const ai = content.ai && typeof content.ai === "object" ? content.ai as Record<string, unknown> : {};
  const generatedCaption = typeof ai.socialCaption === "string" ? ai.socialCaption.trim() : "";
  // The promo download CTA was built here until 19 Dec 2026: "نزّل تطبيق ذِكر لأندرويد من الرابط
  // الرسمي" plus a store path, printed in the caption of every promo this worker published. It was
  // the same call to action the end-card rule forbids, and it only existed because the concept set
  // asked for it. The concept set is gone, so the caption no longer has a CTA to print.
  const hook = resolveDeterministicVideoHook({
    id: request.id,
    category: request.category,
    audience: content.audience,
    style: content.hookStyle === "question" || content.hookStyle === "reflection" || content.hookStyle === "action"
      ? content.hookStyle
      : "balanced",
  });
  const callToAction: Record<string, string> = {
    quran: "احفظ الآية وشاركها مع من تحب.",
    hadith: "تأمل المعنى وجرّب تطبيقه اليوم.",
    dua: "احفظ الدعاء وارجع إليه وقت الحاجة.",
    adhkar: "اجعل الذكر جزءًا ثابتًا من يومك.",
    story: "تابع القصة وشارك العبرة.",
    other: content.workflow === "hady-program" ? "تابع برنامج دقيقتين مع هادي." : content.audience === "kids" ? "شارك الحلقة مع الأسرة وتحدثوا عن فكرتها." : "احفظ الرسالة وشاركها لمن قد تنفعه.",
  };
  const tags: Record<string, string> = {
    quran: "#القرآن_الكريم #تدبر",
    hadith: "#السنة_النبوية #حديث",
    dua: "#دعاء #أدعية",
    adhkar: "#أذكار #ذكر",
    story: "#قصص_وعبر",
    other: content.audience === "kids" ? "#قصص_أطفال #تعليم" : "#رسالة_اليوم",
  };
  const visualDisclosure = content.aiProvider && ["hf_ltx_fast", "hf_wan"].includes(String(content.aiProvider))
    ? "المشاهد البصرية مولّدة بأدوات الذكاء الاصطناعي، والنص الديني مرتبط بمصدره الموضح."
    : "";
  if (request.category === "quran") {
    const verse = parseVerseTitle(request.title);
    if (verse) {
      return buildVerseCaption({
        verseText: verse.verseText,
        reflection: typeof ai.reflection === "string" ? ai.reflection : null,
        surahName: verse.surahName,
        ayahNumber: verse.ayahNumber,
        publicPath: new URL(publicUrl).pathname,
        canonicalOrigin: canonicalPublicOrigin(),
      });
    }
  }
  // The source line and the trailing link used to name the same origin twice whenever the content carried no
  // source URL: the disclosure fell back to our own origin as "المصدر", and the trailing link printed it again
  // with a path. Two link lines on one origin is exactly what the repair job removes, so the generator was
  // writing the repair job's candidates - two captions a day - and no description ever named the retired host.
  // The trailing link is now skipped when the caption already links the canonical origin, which is the same
  // rule the repair applies. The disclosure call keeps its shape, because the audience-aware rule it carries
  // (kids and editorial copy may not claim an external source) is pinned by its own test and unchanged.
  const sourceDisclosureLine = resolveVideoSourceDisclosureLine(content, contentSourceUrl(request));
  const linkLine = linkOriginsIn(sourceDisclosureLine).includes(canonicalPublicOrigin().toLowerCase())
    ? ""
    : publicUrl;
  return [
    hook,
    request.title.trim(),
    generatedCaption || request.description?.trim() || "",
    callToAction[request.category] ?? callToAction.other,
    visualDisclosure,
    tags[request.category] ?? tags.other,
    request.category === "quran"
      ? (isBundledQuranAudio(content)
          ? bundledQuranCaptionCredit()
          : quranFoundationCreditLine(
          // The reciter the audio actually names, when the row recorded it. A row that did not
          // record it has the pipeline's CDN reciter on the recording by construction, because
          // the resolver only accepts a URL canonical for that base - so the credit comes from
          // the same catalogue the resolver reads rather than from a name written here by hand.
          // In order of evidence: the code recorded at fetch time; then the code the row's own
          // audio URL names, which is what 24 rows on production have and nothing was reading;
          // then the pipeline's catalogue reciter, which is the invariant for a row with no URL.
          quranReciterArabicNameForCode(
            typeof request.content.reciterAudioCode === "string" && request.content.reciterAudioCode.trim()
              ? request.content.reciterAudioCode
              : reciterCodeFromAudioUrl(
                  typeof request.content.audioUrl === "string" ? request.content.audioUrl : null,
                ) ?? quranPipelineAudioReciter()?.code ?? null,
          ) ?? quranPipelineReciterNameAr(),
        ))
      : "",
    sourceDisclosureLine,
    linkLine,
  ].filter((value, index, values): value is string =>
    typeof value === "string" && value.trim().length > 0 && values.indexOf(value) === index
  ).join("\n\n").slice(0, 4500);
}

function resolveCloudinaryVideoPoster(videoUrl: string): string | null {
  try {
    const parsed = new URL(videoUrl);
    if (parsed.protocol !== "https:" || parsed.hostname !== "res.cloudinary.com" ||
        !parsed.pathname.includes("/video/upload/")) return null;
    const posterPath = parsed.pathname
      .replace("/video/upload/", "/video/upload/so_0/")
      .replace(/\.(mp4|webm|mov|m4v)$/i, ".jpg");
    const poster = parsed.origin + posterPath;
    // Flagged: frame after the fade-in with the hook on screen instead of the dark first frame.
    return isHookFramePosterEnabled()
      ? poster.replace("/video/upload/so_0/", "/video/upload/so_" + HOOK_FRAME_POSTER_SECONDS + "/")
      : poster;
  } catch {
    return null;
  }
}

const INTERNAL_VIDEO_CATEGORY_SLUG: Record<string, string> = {
  quran: "quran-verified",
  hadith: "sunnah-verified",
  story: "verified-stories",
  dua: "duas-adhkar",
  adhkar: "adhkar-verified",
  other: "general-reminders",
};

/**
 * The render facts a completed request already carries, in the shape registration takes.
 *
 * The reconciliation job re-registers films the factory finished but never wrote a catalog row for.
 * It must not re-derive the row's shape or its hashes: those are on the request, written at render
 * time, and the registration function is the one thing that knows how they become a catalog row. So
 * the job builds this object and calls the same function the render path calls.
 */
export function renderedFactsFromCompletedRequest(request: GeneratedRequest) {
  const content = (request.content ?? {}) as Record<string, unknown>;
  const videoUrl = String(request.video_url ?? "");
  return {
    videoUrl,
    posterUrl: resolveCloudinaryVideoPoster(videoUrl),
    releaseFallback: null,
    scene: String(request.scene ?? "template"),
    // The measured length, not a default. A missing duration is not zero seconds, and letting it become
    // one turned the catalog write into a throw about positivity instead of a refusal that names the row.
    durationSeconds:
      measuredRequestDurationSeconds(request.duration) ??
      measuredRequestDurationSeconds((request.content as Record<string, unknown> | null | undefined)?.["durationSeconds"]) ??
      0,
    renderDurationMs: Number(request.render_duration_ms) || 0,
    sourceHash: String(request.source_hash ?? content.sourceHash ?? ""),
    contentHash: String(request.content_hash ?? content.contentHash ?? ""),
    templateVersion: String(request.template_version ?? content.templateVersion ?? ""),
  };
}

export async function registerGeneratedVideoOnSite(
  request: GeneratedRequest,
  rendered: {
    videoUrl: string;
    posterUrl?: string | null;
    releaseFallback?: { reason: string; at: string } | null;
    scene: string;
    durationSeconds: number;
    renderDurationMs: number;
    sourceHash: string;
    contentHash: string;
    templateVersion: string;
  },
  options: {
    recoverPurgedRecord?: boolean;
    /**
     * Whether the site may queue this row for publication. False holds the row unpublished, which is
     * what a caller registering a film that no platform has released yet must ask for.
     */
    publish?: boolean;
    /**
     * The class envelope this row must fit, or null when the film has none.
     *
     * Undefined keeps the class's own envelope, which is what the render path wants. The reconciliation
     * pass decides this from the film's measurement and its class: an episode runs for as long as it runs.
     */
    durationEnvelopeSeconds?: number | null;
  } = {},
  signal?: AbortSignal,
) {
  const adminRequest = <T>(path: string, init?: RequestInit) => {
    throwIfVideoLeaseAborted(signal);
    return supabaseServerAdminRequest<T>(path, { ...(init ?? {}), ...(signal ? { signal } : {}) });
  };
  // A QA request exists to be read, not published. The background job renders and publishes in
  // the same pass, so no queue-row hold can catch it in time. The refusal belongs at the top of
  // this function, before the catalog row is written: stopping at the queue left an unpublished
  // draft `videos` row behind on 2026-12-15, which is a row nobody asked for even though it never
  // went live. The marker goes into the request content in memory as well as onto the row, because
  // the completion patch writes this object back and would otherwise erase it - measured on the
  // same day: the guard patched `sitePublishSkipped` and the completed row came back without it.
  if (request.content.qaOnly === true) {
    console.log(`[template-video] QA request ${request.id}: not registered for the site.`);
    request.content = { ...request.content, sitePublishSkipped: "qa_only" };
    return { videoId: "", published: false, queued: false };
  }
  const slug = "zikr-" + request.id.toLowerCase().replace(/[^a-z0-9-]/g, "");
  const existingRows = await adminRequest<Array<{
    id: string;
    published: boolean | null;
    updated_at: string | null;
    metadata: Record<string, unknown> | null;
  }>>(
    "/rest/v1/videos?slug=eq." + encodeURIComponent(slug) + "&select=id,published,updated_at,metadata&limit=1",
  );
  const existingVideo = existingRows?.[0] ?? null;
  let videoId = existingVideo?.id ?? "";
  const existingPublished = existingVideo?.published === true;
  if (existingPublished) {
    // This used to return here, which preserved the published row by never refreshing it: a
    // re-render left the catalog describing the previous render, with its old master, its old
    // approval fingerprint and its old QA snapshot. The publisher reads the catalog row, so a
    // correct re-render then failed its own approval gate and could never go out. Measured on
    // 2026-12-13: catalog v1797114907 / snapshot 412e2d26 against request v1797160672 / ddef55b7.
    //
    // Refresh only what describes the media and its approval. Everything the site shows — the
    // slug, the title, the published flag, the ordering — is left exactly as it is, which is what
    // the original guard was protecting.
    const approvalFields = [
      "approvalStatus",
      "approvalReviewerId",
      "approvalReviewedAt",
      "approvalSnapshotHash",
      "automatedVideoQa",
      "qualityReview",
    ] as const;
    const existingMetadata = (existingVideo?.metadata ?? null) as Record<string, unknown> | null;
    const publishedMediaUrl = String(existingMetadata?.generatedVideoUrl ?? existingMetadata?.videoUrl ?? "").trim();
    if (shouldPreserveReleaseMaster({ currentMediaUrl: publishedMediaUrl, incomingVideoUrl: rendered.videoUrl })) {
      // zikr-1878b2a5, 2026-12-20 11:43: a re-render whose release upload failed wrote the Cloudinary
      // fallback over the release master the row was serving, and the row's audit still said
      // release_ready. The render is not wasted - it is on Cloudinary - but the row keeps the master
      // that is already known to play from our own archive.
      console.error(
        "[video-worker] REFUSED to move a published film off the media release: this re-render is on Cloudinary (" +
          rendered.videoUrl + ") and the row serves " + publishedMediaUrl + ". The row is unchanged.",
      );
      const refusedRows = await adminRequest<Array<{ id: string }>>(
        "/rest/v1/videos?id=eq." + encodeURIComponent(videoId) + "&published=eq.true",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({
            metadata: {
              ...(existingMetadata ?? {}),
              mediaRefreshRefused: {
                at: new Date().toISOString(),
                reason: "release_upload_failed_on_re_render",
                keptVideoUrl: publishedMediaUrl,
                attemptedVideoUrl: rendered.videoUrl,
              },
            },
            updated_at: buildNextRowVersionUpdatedAt(existingVideo?.updated_at ?? null),
          }),
        },
      );
      if (!refusedRows?.[0]?.id) {
        throw new Error(
          "Published video catalog record " + videoId + " changed while refusing a Cloudinary refresh; preserving the newer row.",
        );
      }
      return { videoId, published: true, queued: false };
    }
    const refreshed: Record<string, unknown> = {
      generatedVideoUrl: rendered.videoUrl,
      videoUrl: rendered.videoUrl,
      master: masterRecordFor({
        url: rendered.videoUrl,
        sha256: (request.content?.mediaStorage as { sha256?: unknown } | undefined)?.sha256,
        bytes: (request.content?.mediaStorage as { bytes?: unknown } | undefined)?.bytes,
        recordedAt: new Date().toISOString(),
      }),
      thumbnailUrl: (rendered.posterUrl ?? resolveCloudinaryVideoPoster(rendered.videoUrl)),
      // A fallback is a fact about this film, not a log line: the row says which host it was meant
      // for and why it is on the other one.
      mediaFallback: rendered.releaseFallback
        ? mediaFallbackRecord(rendered.releaseFallback.reason, rendered.releaseFallback.at)
        : null,
      contentHash: rendered.contentHash,
      sourceHash: rendered.sourceHash,
      renderDurationSeconds: rendered.durationSeconds,
      renderDurationMs: rendered.renderDurationMs,
      templateVersion: rendered.templateVersion,
      // `now` is declared further down the function, after the record is built; this branch runs
      // before that. A fresh timestamp is the honest value either way: the media was produced now.
      generatedAt: new Date().toISOString(),
    };
    for (const key of approvalFields) {
      if (Object.prototype.hasOwnProperty.call(request.content, key)) {
        refreshed[key] = (request.content as Record<string, unknown>)[key];
      }
    }
    // The check at publish: a release master must not go out beside a Cloudinary poster.
    assertPublishedMediaIsReleaseBacked({
      videoUrl: rendered.videoUrl,
      thumbnailUrl: rendered.posterUrl ?? resolveCloudinaryVideoPoster(rendered.videoUrl),
    });
    const refreshRows = await adminRequest<Array<{ id: string }>>(
      "/rest/v1/videos?id=eq." + encodeURIComponent(videoId) + "&published=eq.true",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({
          // The merge refuses to produce a row with two masters or a stale approval fingerprint,
          // so a mistake here fails the render rather than the publish three steps later.
          metadata: mergePublishedCatalogRefresh({
            existingMetadata: existingVideo?.metadata ?? null,
            refreshed,
          }),
          thumbnail_url: (rendered.posterUrl ?? resolveCloudinaryVideoPoster(rendered.videoUrl)),
          updated_at: buildNextRowVersionUpdatedAt(existingVideo?.updated_at ?? null),
        }),
      },
    );
    if (!refreshRows?.[0]?.id) {
      throw new Error(
        "Published video catalog record " + videoId + " changed during a re-render refresh; preserving the newer row.",
      );
    }
    console.log(
      "[video-worker] Refreshed the published catalog record for a re-render:",
      videoId,
      rendered.videoUrl,
    );
    return { videoId, published: true, queued: false };
  }
  if (options.recoverPurgedRecord === true && existingVideo) {
    const metadata = existingVideo.metadata ?? {};
    const hasCurrentMediaUrl = [metadata.generatedVideoUrl, metadata.videoUrl].some(
      (value) => typeof value === "string" && value.trim().length > 0,
    );
    if (
      metadata.mediaState !== "purged" ||
      metadata.mediaPurgedFromPublished !== true ||
      hasCurrentMediaUrl
    ) {
      throw new Error(
        `Canonical video catalog record ${videoId} is no longer eligible for purged-media recovery; preserving its current media.`,
      );
    }
  }

  const isKidsVideo = request.content.audience === "kids";
  const categorySlug = isKidsVideo ? "kids-stories" : (INTERNAL_VIDEO_CATEGORY_SLUG[request.category] ?? "general-reminders");
  const categoryRows = await adminRequest<Array<{ id: string }>>(
    "/rest/v1/video_categories?slug=eq." + encodeURIComponent(categorySlug) + "&published=eq.true&select=id&limit=1",
  );
  const now = new Date().toISOString();
  const qaSnapshot = request.content.automatedVideoQa && typeof request.content.automatedVideoQa === "object" && !Array.isArray(request.content.automatedVideoQa)
    ? request.content.automatedVideoQa as Record<string, unknown>
    : {};
  const kidsSeriesMetadataComplete = isKidsVideo && hasCompleteKidsVideoSeriesMetadata(request.content);
  const kidsVideoQaStatus = !isKidsVideo
    ? null
    : kidsSeriesMetadataComplete &&
      request.content.kidsVideoQaStatus === "passed" &&
      qaSnapshot.status === "passed"
      ? "passed"
      : "blocked";
  const kidsStoryText = isKidsVideo
    ? (typeof request.content.textAr === "string"
        ? request.content.textAr
        : typeof request.content.script === "string" ? request.content.script : "")
        .trim()
        .slice(0, 3000)
    : null;
  const kidsSocialCaption = isKidsVideo && kidsVideoQaStatus === "passed" && request.content.approvalStatus === "approved"
    ? [
        buildAutomatedSocialCaption(request, `${siteUrl()}/kids/videos/${slug}`),
        typeof request.content.seriesTitle === "string" && request.content.seriesTitle.trim()
          ? `سلسلة أطفال: ${request.content.seriesTitle} — الموسم ${Number(request.content.seasonNumber) || 1}، الحلقة ${Number(request.content.episodeNumber) || 1}. الهدف: ${String(request.content.learningObjective || "قيمة تربوية")}`
          : "",
      ].filter(Boolean).join("\n\n").slice(0, 4500)
    : null;
  const metadata = {
    generator: "zikr_internal_video_factory",
    videoGenerationRequestId: request.id,
    generatedVideoUrl: rendered.videoUrl,
    videoUrl: rendered.videoUrl,
    // Where the master lives, recorded in the same write that publishes the row: url, host, the sha
    // of the bytes and the size. A master recorded afterwards is a master recorded only if someone
    // remembers, and 53 published rows with no master at all are what that costs.
    master: masterRecordFor({
      url: rendered.videoUrl,
      sha256: (request.content?.mediaStorage as { sha256?: unknown } | undefined)?.sha256,
      bytes: (request.content?.mediaStorage as { bytes?: unknown } | undefined)?.bytes,
      recordedAt: now,
    }),
    thumbnailUrl: (rendered.posterUrl ?? resolveCloudinaryVideoPoster(rendered.videoUrl)),
    mediaFallback: rendered.releaseFallback
      ? mediaFallbackRecord(rendered.releaseFallback.reason, rendered.releaseFallback.at)
      : null,
    caption: request.description ?? "",
    // The caption track is built from these two, never from the description: the transcript then carries
    // the same string the card draws, with the attribution under it.
    captionText: contentText(request),
    captionSourceLine:
      typeof request.content?.sourceLabel === "string" && request.content.sourceLabel.trim()
        ? request.content.sourceLabel.trim()
        : typeof request.content?.gradeAr === "string" ? request.content.gradeAr.trim() : "",
    durationSeconds: Number(request.content?.durationSeconds) || 0,
    storyText: kidsStoryText,
    socialCaption: kidsSocialCaption,
    sourceUrl: typeof request.content.sourceUrl === "string" ? request.content.sourceUrl : null,
    sourceLabel: typeof request.content.sourceLabel === "string" ? request.content.sourceLabel : null,
    sourceType: typeof request.content.sourceType === "string" ? request.content.sourceType : request.category,
    // Which curated entry made this video, and which verses of the story it covered. The series cursor is
    // derived from these on the published rows rather than kept in a counter: a counter can move without a
    // publish, and the way it drifts is by making the same episode forever. Recorded here so the record
    // exists from the first episode onward instead of only for videos made after the change.
    curatedSourceId: typeof request.content.curatedSourceId === "string" ? request.content.curatedSourceId : null,
    seriesSpanFrom: Number.isInteger(Number(request.content.seriesSpanFrom)) ? Number(request.content.seriesSpanFrom) : null,
    seriesSpanTo: Number.isInteger(Number(request.content.seriesSpanTo)) ? Number(request.content.seriesSpanTo) : null,
    seriesEpisode: Number.isInteger(Number(request.content.seriesEpisode)) ? Number(request.content.seriesEpisode) : null,
    // The reciter the audio URL names, derived from the file that was fetched, never from the
    // request's reciterCode: that field can name a man who is not on the recording. Null means the
    // audio came from outside the reciter registry, which the caption reports as an unnamed
    // reciter rather than guessing one.
    reciter: typeof request.content.reciterAudioCode === "string" && request.content.reciterAudioCode
      ? request.content.reciterAudioCode
      : typeof request.content.reciterCode === "string" ? request.content.reciterCode : null,
    audioUrl: typeof request.content.audioUrl === "string" ? request.content.audioUrl : null,
    // The credit on the public page is read from here. A page that says who recited, and
    // under which licence, cannot drift from the audio the film was built with.
    reciterNameAr: typeof request.content.reciterNameAr === "string" ? request.content.reciterNameAr : null,
    reciterLicence: typeof request.content.reciterLicence === "string" ? request.content.reciterLicence : null,
    publicPath: (isKidsVideo ? "/kids/videos/" : "/videos/") + slug,
    generatedAt: now,
    renderer: "template",
    templateVersion: rendered.templateVersion,
    sourceHash: rendered.sourceHash,
    contentHash: rendered.contentHash,
    renderDurationSeconds: rendered.durationSeconds,
    renderDurationMs: rendered.renderDurationMs,
    scene: rendered.scene,
    audience: request.content.audience === "kids" ? "kids" : "general",
    platformAudience: "general",
    publicDistributionAudience: "general",
    kidsSectionEligible: isKidsVideo &&
      kidsVideoQaStatus === "passed" &&
      request.content.approvalStatus === "approved" &&
      typeof request.content.approvalSnapshotHash === "string" &&
      request.content.approvalSnapshotHash === qaSnapshot.snapshotHash,
    kidsVideoQaStatus,
    seriesId: typeof request.content.seriesId === "string" ? request.content.seriesId : null,
    seriesTitle: typeof request.content.seriesTitle === "string" ? request.content.seriesTitle : null,
    seasonNumber: Number.isInteger(Number(request.content.seasonNumber)) ? Number(request.content.seasonNumber) : null,
    episodeNumber: Number.isInteger(Number(request.content.episodeNumber)) ? Number(request.content.episodeNumber) : null,
    learningObjective: typeof request.content.learningObjective === "string" ? request.content.learningObjective : null,
    factorySequence: Number.isInteger(Number(request.content.factorySequence)) ? Number(request.content.factorySequence) : null,
    aiDisclosure: request.content.aiDisclosure ?? null,
    automatedVideoQa: request.content.automatedVideoQa ?? null,
    // The reciter and the source the audio actually came from travel with the film onto the
    // catalog row. Without reciterSource here, a catalogue read on its own says a film declares
    // no source while the film declares one, and an audit for unlicensed audio flags the one
    // film that is correctly licensed.
    reciterSource: typeof request.content.reciterSource === "string" ? request.content.reciterSource : null,
    approvalStatus: typeof request.content.approvalStatus === "string" ? request.content.approvalStatus : null,
    approvalReviewerId: typeof request.content.approvalReviewerId === "string" ? request.content.approvalReviewerId : null,
    approvalReviewedAt: typeof request.content.approvalReviewedAt === "string" ? request.content.approvalReviewedAt : null,
    approvalSnapshotHash: typeof request.content.approvalSnapshotHash === "string" ? request.content.approvalSnapshotHash : null,
    qualityReview: request.content.qualityReview ?? null,
    contentFormat: typeof request.content.contentFormat === "string" ? request.content.contentFormat : null,
    aiMode: typeof request.content.aiMode === "string" ? request.content.aiMode : null,
    workflow: typeof request.content.workflow === "string" ? request.content.workflow : null,
    generationMode: typeof request.content.generationMode === "string" ? request.content.generationMode : null,
    prophetId: typeof request.content.prophetId === "string" ? request.content.prophetId : null,
    prophetBeatSequence: Number.isInteger(Number(request.content.prophetBeatSequence)) ? Number(request.content.prophetBeatSequence) : null,
    prophetSourceReview: request.content.prophetSourceReview ?? null,
    prophetVisualRules: request.content.prophetVisualRules ?? null,
    clayVisualGuidance: request.content.clayVisualGuidance ?? null,
    hadyShowId: request.content.hadyShowId ?? null,
    hadyReview: request.content.hadyReview ?? null,
    hadySourceReference: request.content.hadySourceReference ?? null,
    // Written forward, at the moment the film is made, from the request that made
    // it. Reconstructing this later from the request row would rewrite history the
    // first time a template or a palette changed, and "the exact text" would stop
    // being exact. This is also the record the nightly master retention reads to
    // decide whether a film can be rebuilt before its master is deleted.
    videoSpec: buildVideoFilmSpec({
      id: request.id,
      category: request.category,
      title: request.title,
      content: request.content as Record<string, unknown> | null | undefined,
    }),
    quality: {
      passed: true,
      checks: [
        "verified_source_or_editorial_contract",
        "arabic_narration_quality",
        "template_asset_policy",
        "render_completed",
        "cloudinary_delivery_verified",
        "internal_site_only",
      ],
    },
  };
  const record = {
    title: request.title,
    slug,
    description: request.description ?? null,
    youtube_id: null,
    thumbnail_url: (rendered.posterUrl ?? resolveCloudinaryVideoPoster(rendered.videoUrl)),
    duration: resolveVideoCatalogDuration(
      rendered.durationSeconds,
      options.durationEnvelopeSeconds === undefined
        ? renderEnvelopeSeconds(resolveVideoDurationClass({ category: request.category, content: request.content as Record<string, unknown> | null | undefined, verifiedHadyEditorial: request.content?.workflow === "hady-program" }))
        : options.durationEnvelopeSeconds,
    ),
    views: 0,
    published: false,
    category_id: categoryRows?.[0]?.id ?? null,
    metadata,
    created_at: now,
    updated_at: now,
  };

  if (!videoId) {
    const inserted = await adminRequest<Array<{ id: string }>>(
      "/rest/v1/videos",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify(record),
      },
    );
    videoId = inserted?.[0]?.id ?? "";
    if (!videoId) throw new Error("Generated video was uploaded but its ZIKR video record was not returned.");
  } else {
    const videoUpdateFilter = buildUnpublishedVideoCatalogUpdateFilter(videoId, existingVideo?.updated_at);
    if (!videoUpdateFilter) {
      throw new Error(`Generated video catalog record ${videoId} has no valid row revision; refusing an unfenced update.`);
    }
    const updatedVideoRows = await adminRequest<Array<{ id: string }>>(
      `/rest/v1/videos?${videoUpdateFilter}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({
          ...record,
          created_at: undefined,
          updated_at: buildNextRowVersionUpdatedAt(existingVideo?.updated_at ?? null),
        }),
      },
    );
    if (!updatedVideoRows?.[0]?.id) {
      throw new Error(`Generated video catalog record ${videoId} changed during registration; preserving the newer row.`);
    }
  }

  // Layl videos remain unpublished and outside the site-publication queue until a
  // human explicitly approves them from the Admin video review flow.
  // The same hold, for the same reason, when a caller says the film has not gone out: a page waits for
  // the film rather than the film arriving after a page nobody asked for.
  if (
    options.publish === false ||
    (request.content.workflow === "layl-program" && request.content.programId === LAYL_PROGRAM_ID)
  ) {
    return { videoId, published: false, queued: false };
  }

  const queueRows = await adminRequest<Array<{ id: string; status: string; updated_at: string | null }>>(
    "/rest/v1/content_publish_queue?content_table=eq.videos&content_id=eq." +
      encodeURIComponent(videoId) + "&select=id,status,updated_at&order=created_at.desc&limit=1",
  );
  const existingQueue = queueRows?.[0];
  if (!existingQueue) {
    await adminRequest("/rest/v1/content_publish_queue", {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({
        content_table: "videos",
        content_id: videoId,
        scheduled_at: now,
        status: "queued",
        created_at: now,
        updated_at: now,
      }),
    });
  } else if (
    existingQueue.status === "failed" ||
    (options.recoverPurgedRecord === true && existingQueue.status === "published")
  ) {
    const recoveryFilter = buildContentPublishQueueRecoveryFilter(existingQueue);
    if (!recoveryFilter) {
      throw new Error(`Content publication queue row ${existingQueue.id} has no valid revision; refusing an unfenced recovery.`);
    }
    const recoveredQueue = await adminRequest<Array<{ id: string }>>(
      `/rest/v1/content_publish_queue?${recoveryFilter}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({
          status: "queued",
          scheduled_at: now,
          error_message: null,
          updated_at: now,
        }),
      },
    );
    if (!recoveredQueue?.[0]?.id) {
      throw new Error(`Content publication queue row ${existingQueue.id} changed during recovery; preserving the newer queue state.`);
    }
  }

  return { videoId, published: false, queued: true };
}

type MissingMediaSocialQueueRow = {
  id: string;
  status: string;
  target_platforms: string[] | null;
  metadata: Record<string, unknown> | null;
  updated_at: string | null;
};

async function restoreMissingMediaSocialQueueItems(
  requestId: string,
  videoUrl: string,
  now: string,
  signal?: AbortSignal,
): Promise<{ recovered: number; failedUpdates: number }> {
  const adminRequest = <T>(path: string, init?: RequestInit) => {
    throwIfVideoLeaseAborted(signal);
    return supabaseServerAdminRequest<T>(path, { ...(init ?? {}), ...(signal ? { signal } : {}) });
  };
  const pageSize = 100;
  let lastSeenId: string | null = null;
  let recovered = 0;
  let failedUpdates = 0;

  while (true) {
    throwIfVideoLeaseAborted(signal);
    const cursorFilter: string = lastSeenId === null ? "" : "&id=gt." + encodeURIComponent(lastSeenId);
    const rows: MissingMediaSocialQueueRow[] = await adminRequest<MissingMediaSocialQueueRow[]>(
      "/rest/v1/social_publish_queue?content_id=eq." + encodeURIComponent(requestId) +
        "&metadata->>sourceMediaMissing=eq.true&status=in.(failed,partial)&select=id,status,target_platforms,metadata,updated_at&order=id.asc&limit=" +
        pageSize + cursorFilter,
    );
    if (!Array.isArray(rows) || rows.length === 0) break;

    for (const item of rows) {
      lastSeenId = item.id;
      const patch = buildMissingMediaQueueRecoveryPatch({ item, videoUrl, now });
      if (!patch) continue;
      try {
        const updateFilter = buildVideoSocialQueueUpdateFilter(item.id, item.status, item.updated_at);
        if (!updateFilter) continue;
        const updated = await adminRequest<Array<{ id: string }>>(
          "/rest/v1/social_publish_queue?" + updateFilter +
            "&metadata->>sourceMediaMissing=eq.true",
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Prefer: "return=representation" },
            body: JSON.stringify(patch),
          },
        );
        if (updated?.[0]?.id) recovered += 1;
      } catch (error) {
        throwIfVideoLeaseAborted(signal);
        failedUpdates += 1;
        console.error("[template-video] Could not release a source-media-held social queue row after verified recovery:", item.id, error);
      }
    }

    if (rows.length < pageSize) break;
  }

  return { recovered, failedUpdates };
}

async function findSocialQueueByAutomationKey(key: string, signal?: AbortSignal): Promise<SocialQueueRow | null> {
  throwIfVideoLeaseAborted(signal);
  const rows = await supabaseServerAdminRequest<SocialQueueRow[]>(
    `/rest/v1/social_publish_queue?automation_key=eq.${encodeURIComponent(key)}&select=id,status,target_platforms,metadata,updated_at,video_url&limit=1`,
    signal ? { signal } : undefined,
  );
  return rows?.[0] ?? null;
}

/** The surah a request films, when it films one. */
function quranSurahIdOf(request: GeneratedRequest): number | null {
  const raw = (request.content as Record<string, unknown> | null | undefined)?.surahId;
  const value = typeof raw === "number" ? raw : Number(raw);
  return Number.isInteger(value) && value > 0 ? value : null;
}

/**
 * The quran queue rows that publish on one Cairo day, with the surah each one films.
 *
 * The queue row stores the request id rather than the surah, so the surah comes from the generation request.
 * Both reads are bounded: a Cairo day holds a handful of films, so 200 is the shape of a day, not of the
 * table. A row whose request cannot be read keeps a null surah and is ignored by the conflict rule rather
 * than being guessed at.
 */
async function quranQueueRowsForDay(dayKey: string, signal?: AbortSignal): Promise<QuranQueueRow[]> {
  throwIfVideoLeaseAborted(signal);
  const rows = await supabaseServerAdminRequest<Array<{ id: string; content_id: string | null; scheduled_at: string | null }>>(
    "/rest/v1/social_publish_queue?content_type=eq.quran_video&status=in.(queued,partial,processing,published)&scheduled_at=not.is.null&select=id,content_id,scheduled_at&limit=200",
    signal ? { signal } : undefined,
  );
  const sameDay = (rows ?? []).filter((row) => cairoDayKey(row.scheduled_at) === dayKey);
  const ids = [...new Set(sameDay.map((row) => row.content_id).filter((id): id is string => Boolean(id)))];
  if (!ids.length) return [];
  const requests = await supabaseServerAdminRequest<Array<{ id: string; content: Record<string, unknown> | null }>>(
    `/rest/v1/video_generation_requests?id=in.(${ids.map((id) => encodeURIComponent(id)).join(",")})&select=id,content&limit=200`,
    signal ? { signal } : undefined,
  );
  const surahById = new Map<string, number>();
  const windowById = new Map<string, QuranWindow>();
  for (const row of requests ?? []) {
    const surah = Number(row.content?.surahId);
    if (Number.isInteger(surah) && surah > 0) surahById.set(row.id, surah);
    // A row that names its ayahs is matched by its passage, not only by its surah: two windows of one
    // chapter are two films, and the day rule has to see which one it is looking at.
    const window = quranWindowFromContent(row.content, bundledQuranAyahCount);
    if (window) windowById.set(row.id, window);
  }
  return sameDay.map((row) => ({
    id: row.id,
    scheduled_at: row.scheduled_at,
    surahId: row.content_id ? surahById.get(row.content_id) ?? null : null,
    window: row.content_id ? windowById.get(row.content_id) ?? null : null,
  }));
}

/**
 * A caption that renders as empty boxes must not reach a publish queue.
 *
 * The font fix stops a render that asks for a family the fonts directory does not have, but it
 * cannot see the case where the family is present and the *substitution* already happened: three
 * videos shipped with notdef boxes while every render exited 0. So the publish decision reads a
 * frame and asks the poster gate, which is a pure function over a grayscale buffer.
 *
 * This runs at the point the row would be queued, not in CI, so a bad render stops here rather
 * than being caught after it has gone out. A failure is recorded on the row with the numbers that
 * caused it, because "tofu" without the score is a verdict nobody can check.
 */
async function assertCaptionsRenderAsText(videoUrl: string, signal?: AbortSignal): Promise<void> {
  const framePath = path.join(tmpdir(), `caption-gate-${process.pid}-${Date.now()}.png`);
  try {
    await execFileAsync("ffmpeg", [
      "-y", "-loglevel", "error",
      "-ss", "3",
      "-i", videoUrl,
      "-frames:v", "1",
      "-vf", "scale=iw:ih",
      framePath,
    ], { signal, timeout: 60_000 });
    const png = PNG.sync.read(await readFile(framePath));
    const gray = new Uint8Array(png.width * png.height);
    for (let index = 0; index < gray.length; index += 1) {
      const offset = index * 4;
      const r = png.data[offset] ?? 0;
      const g = png.data[offset + 1] ?? 0;
      const b = png.data[offset + 2] ?? 0;
      // Rec. 601 luma, which is what the gate was calibrated on.
      gray[index] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    }
    const report = scorePosterGlyphs({ width: png.width, height: png.height, gray });
    if (report.tofu) {
      throw new Error(
        "Caption glyph gate: the rendered frame draws substituted boxes rather than letters " +
        `(boxRow ${report.boxRow}, lineShare ${report.lineShare.toFixed(2)}, boxGlyphs ${report.boxGlyphs}). ` +
        "Nothing was queued for publishing.",
      );
    }
  } catch (error) {
    // A runner without the binary is not a verdict on the render. It happened on 2026-12-16 in the
    // social publisher, whose job never installed ffmpeg: the handoff for request 4806ab4f failed
    // with "spawn ffmpeg ENOENT" at 16:46:29Z and the request sat in processing behind a finished
    // video. The message names the missing binary and the fix instead of leaving the next reader to
    // infer both from an errno.
    if ((error as NodeJS.ErrnoException | null)?.code === "ENOENT") {
      throw new Error(
        "Caption glyph gate could not run: this runner has no ffmpeg on PATH, so no frame was read " +
        "and nothing was queued. Install ffmpeg in the workflow that runs this job.",
      );
    }
    throw error;
  } finally {
    await rm(framePath, { force: true }).catch(() => {});
  }
}

/**
 * Queue a generated request's social rows: the caption, the credit line, the platforms, the slot.
 *
 * Exported, and it takes an explicit scheduledAt, because this is the only thing in the repository
 * that turns an approved video into a queue row. It used to be reachable only from the render path,
 * which is why 52 approved films with a video_url and no queue row could never be published by
 * anything: a row was a by-product of the run that had just rendered it, and nothing else could
 * make one. A backfill calls this with the request's own id and video_url and gets a row that is
 * indistinguishable from a worker's, because it is the same function that wrote the worker's.
 */
/**
 * The queue declining a film, with the two facts the caller needs: why, and whether an approval
 * may stand without a queue row. A QA-only row or a channel with external publishing switched off
 * was never meant to be queued, so its approval stands. A film with no platform target was meant to
 * publish and cannot, so its approval is held - that is the three-day film's exact shape.
 */
function notRequired(reason: string, approvalMayStand: boolean): SocialQueueOutcome {
  return { status: "not_required", reason, approvalMayStand };
}

export async function queueSocialItems(
  request: GeneratedRequest,
  videoUrl: string,
  signal?: AbortSignal,
  options?: { scheduledAt?: string },
): Promise<SocialQueueOutcome> {
  const adminRequest = <T>(path: string, init?: RequestInit) => {
    throwIfVideoLeaseAborted(signal);
    return supabaseServerAdminRequest<T>(path, { ...(init ?? {}), ...(signal ? { signal } : {}) });
  };
  throwIfVideoLeaseAborted(signal);
  if (request.content.qaOnly === true) {
    console.log(`[template-video] QA request ${request.id}: no external queue item was created.`);
    return notRequired("the request is QA-only", true);
  }
  if (!engineConfig().autoPublishEnabled) {
    console.log(`[template-video] External publishing is disabled for ${request.id}; internal video remains available.`);
    return notRequired("external publishing is disabled", true);
  }
  if (engineConfig().requiresApproval) {
    console.log(`[template-video] External publishing remains held by the explicit approval setting for ${request.id}.`);
    return notRequired("external publishing is held by the approval setting", true);
  }
  const content = request.content;
  const automatedQa = content.automatedVideoQa && typeof content.automatedVideoQa === "object"
    ? content.automatedVideoQa as Record<string, unknown>
    : {};
  // A decided film whose queue row has not landed yet is exactly the film the queue is for, so
  // `awaiting_publication_queue` counts as decided here: the recovery sweep retries those rows, and
  // when the queue row lands the approval is settled to `approved` beside it. What is not decided -
  // a blocked QA, a failed film - gets no queue row at all.
  const approvalIsDecided =
    content.approvalStatus === "approved" ||
    content.approvalStatus === APPROVAL_AWAITING_PUBLICATION_QUEUE;
  if (automatedQa.status !== "passed" || !approvalIsDecided) {
    console.log(`[template-video] Automated QA did not pass for ${request.id}; no external queue item was created.`);
    return notRequired("the film is not decided for publication", true);
  }
  const isKidsVideo = content.audience === "kids";
  const kidsSocialStoryContractPassed = !isKidsVideo || (
    hasCompleteKidsVideoSeriesMetadata(content) &&
    content.kidsVideoQaStatus === "passed"
  );
  if (!kidsSocialStoryContractPassed) {
    console.warn(`[template-video] Kids story contract did not pass for ${request.id}; no Kids social post was queued.`);
    return notRequired("the kids story contract did not pass", false);
  }
  if (content.skipSocialPublish === true) {
    console.log(`[template-video] Social publishing skipped for test request ${request.id}`);
    return notRequired("the request is marked skipSocialPublish", true);
  }
  // Before anything is queued: does the frame actually draw text? A render whose caption font was
  // substituted draws boxes and exits 0, so this is the only place the mistake can still be stopped.
  await assertCaptionsRenderAsText(videoUrl, signal);
  // Social must publish the media the public catalog actually shows. A request
  // rendered twice (retry or duplicate/purge recovery) mints a new Cloudinary
  // master while the already-published catalog row keeps the first one, and the
  // catalog-publication gate then blocks the queue row forever on a URL
  // mismatch (hadith 20788, 2026-12-02). Prefer the published catalog master.
  const catalogRows = await adminRequest<Array<{ published: boolean | null; metadata: Record<string, unknown> | null }>>(
    "/rest/v1/videos?slug=eq." + encodeURIComponent(generatedVideoCatalogSlug(request.id)) + "&select=published,metadata&limit=1",
  );
  const catalogRow = catalogRows?.[0] ?? null;
  const catalogMetadata = catalogRow?.published === true && catalogRow.metadata ? catalogRow.metadata : null;
  const catalogMasterUrl = catalogMetadata
    ? (typeof catalogMetadata.generatedVideoUrl === "string"
        ? catalogMetadata.generatedVideoUrl
        : typeof catalogMetadata.videoUrl === "string" ? catalogMetadata.videoUrl : null)
    : null;
  const mediaUrl = resolveSocialVideoMediaUrl({ queuedVideoUrl: videoUrl, catalogVideoUrl: catalogMasterUrl });
  if (mediaUrl !== videoUrl) {
    console.info(`[template-video] Queuing the published catalog master for ${request.id}; the newer render stays in the generation audit.`);
  }
  const key = request.automation_key || request.id;
  const publicPath =
    typeof content.publicPath === "string" && content.publicPath.startsWith("/")
      ? content.publicPath
      : "/videos";
  const targets: string[] = [];
  if (
    process.env.YOUTUBE_PUBLISHING_REQUESTED !== "false" &&
    process.env.YOUTUBE_CLIENT_ID &&
    process.env.YOUTUBE_CLIENT_SECRET &&
    await getYouTubeUploadRefreshToken()
  ) {
    targets.push("youtube");
  }
  // Only an OAuth-managed Page credential in Supabase may create Facebook publishing targets.
  const facebookCredentials = process.env.FACEBOOK_PUBLISHING_REQUESTED !== "false"
    ? await getOptionalFacebookPageCredentials()
    : null;
  throwIfVideoLeaseAborted(signal);
  // A row that reaches one platform says why in its own metadata. Without this the
  // claim-time default would expand it back to both and publish to a surface the
  // operator had deliberately left out.
  let facebookSkipReason: string | null = null;
  if (!shouldTargetFacebookVideo(content.aiProvider)) {
    facebookSkipReason = "owner decision: template renders are not sent to Facebook";
    console.info(`[template-video] Facebook skipped for ${request.id}: template renders are not sent to Facebook (owner decision).`);
  } else if (facebookCredentials?.isEnabled && facebookCredentials.pageId && facebookCredentials.accessToken) {
    // A Reel stops at 90 seconds; a longer film still reaches the same Page, as an ordinary video.
    // The surface is chosen from the film's own length rather than from the slot or the programme, so
    // one rule covers every category: a two-minute recitation is not a Reel, and it is not dropped
    // either. request.duration is the rendered length, written back by the render, not the target.
    const filmSeconds = Number(request.duration);
    const longerThanAReel = Number.isFinite(filmSeconds) && filmSeconds > FACEBOOK_REEL_MAX_SECONDS;
    if (longerThanAReel) {
      console.info(
        `[template-video] ${request.id} is ${filmSeconds}s, longer than a Reel's ${FACEBOOK_REEL_MAX_SECONDS}s ceiling: publishing to Facebook as an ordinary video, not facebook_reels.`,
      );
    }
    targets.push(content.videoFormat === "horizontal" || longerThanAReel ? "facebook" : "facebook_reels");
  } else {
    facebookSkipReason = "no enabled Facebook Page credential is stored, so the row carries YouTube only until the channel is configured";
  }
  if (!targets.length) return notRequired("no platform target is configured", false);

  const socialKey = `${key}:social-video`;
  const reserveScheduledAt = async (queueTargets: string[], excludeQueueId?: string, notBefore?: string) => {
    // The schedule is the table the control centre edits, not a constant. A run that cannot read it
    // throws here, before anything is queued, rather than publishing on times nobody can see.
    const publishSlots = await loadVideoPublishSlots();
    // `notBefore` is how a film that may not publish today asks for tomorrow: the reservation is made as if
    // the clock had reached the start of that day, so the answer is the first slot of the day it may use.
    const now = notBefore ? new Date(notBefore) : new Date();
    const cutoff = encodeURIComponent(new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString());
    const excluded = excludeQueueId ? "&id=neq." + encodeURIComponent(excludeQueueId) : "";
    const rows = await adminRequest<VideoPublishScheduleRow[]>(
      "/rest/v1/social_publish_queue?content_type=like.*_video&status=in.(queued,partial,processing,published)&created_at=gte." +
        cutoff +
        "&select=id,status,target_platforms,scheduled_at,published_at,created_at&order=created_at.desc&limit=1000" +
        excluded,
    );
    const programSlot = content.type === "quran" || content.type === "adhkar" || content.fridayProgram === true
      ? new Date(String(content.programScheduledAt ?? ""))
      : null;
    // A time the schedule does not hold is not a time the owner can see, so it is not a time this
    // publisher will use. On 2026-12-18 a Friday programme row was due at 16:00 Cairo - one of the
    // programme's four hours and none of the schedule's (06:30, 08:00, 18:00, 20:00) - so the control
    // centre could never have shown that publish. canReserveVideoPublishAt accepted it because it only
    // asks whether the slot is free, not whether the schedule contains it. The table is what the owner
    // edits, so the table wins and the row falls through to the next safe slot below.
    const namedSlot = programSlot;
    if (!notBefore && namedSlot && Number.isFinite(namedSlot.getTime())) {
      const namedMinute = cairoMinuteOfDayFor(namedSlot);
      const scheduleHoldsIt = publishSlots.some((slot) => slot.hour * 60 + slot.minute === namedMinute);
      if (!scheduleHoldsIt) {
        const clock = `${String(Math.floor(namedMinute / 60)).padStart(2, "0")}:${String(namedMinute % 60).padStart(2, "0")}`;
        console.info(
          `[template-video] ${request.id} names ${clock} Cairo, which video_publish_slots does not hold; the row takes the next safe slot rather than publishing at an hour the control centre cannot show.`,
        );
      } else if (
        canReserveVideoPublishAt({
          scheduledAt: namedSlot,
          now,
          rows: rows ?? [],
          targetPlatforms: queueTargets,
          slots: publishSlots,
          minimumLeadMinutes: 15,
        })
      ) {
        return namedSlot.toISOString();
      }
    }

    const scheduledAt = resolveNextVideoPublishAt({
      now,
      rows: rows ?? [],
      targetPlatforms: queueTargets,
      slots: publishSlots,
      minimumLeadMinutes: 15,
      searchDays: 60,
    });
    if (!scheduledAt) throw new Error("No safe Cairo publishing slot is available for the requested social platforms.");
    return scheduledAt;
  };
  // Nothing leaves the pipeline pointing at a host that no longer serves the app. The link repair job cleans
  // about 108 descriptions a day and the generator was putting two back, which is a leak being mopped: the
  // repair is right, but it must not be the first place a retired host is noticed. This runs on the caption
  // as it is queued, so a writer that still emits one is corrected before the row exists, and the log names
  // it rather than leaving the next day's repair to discover it.
  // The last thing that happens to a caption before it becomes a row: the retired-host repair, and
  // then the ad-block refusal. Both live here, at the funnel, so every queued caption goes through
  // them by construction rather than by each call site remembering to.
  const enqueueCaption = (caption: string): string => {
    let repaired = caption;
    try {
      const repair = repairPublishedDescription({ description: caption, canonicalOrigin: canonicalPublicOrigin() });
      if (repair.changed) {
        console.warn(
          `[template-video] ${request.id} caption was repaired before queueing: ${repair.hostReplacements} retired host link(s), ${repair.duplicateLinksRemoved} duplicate link line(s).`,
        );
      }
      repaired = repair.description;
    } catch (error) {
      console.warn(`[template-video] ${request.id} caption link check did not run: ${error instanceof Error ? error.message : String(error)}`);
    }
    // Outside the try: a caption carrying an affiliate host or the ad-block tag must stop the
    // queue, and a refusal swallowed into "the link check did not run" would let it through.
    return assertQueueCaption(repaired);
  };
  // A clip is a video row with its own content type. The approval gate reads `video_clip` to know the row
  // inherits its parent film's approval instead of carrying a quality review of its own; queued as
  // `<category>_video` the same row would be published with nothing checked at all.
  const clipParentUrl = (() => {
    const block = request.content?.clip;
    if (!block || typeof block !== "object" || Array.isArray(block)) return "";
    const url = (block as Record<string, unknown>).parentUrl;
    return typeof url === "string" ? url.trim() : "";
  })();
  const buildQueuePayload = (queueTargets: string[], queueAutomationKey: string, scheduledAt: string) => ({
    content_type: clipParentUrl ? "video_clip" : `${request.category || "content"}_video`,
    content_id: request.id,
    title: request.title,
    body: enqueueCaption([
      buildAutomatedSocialCaption(request, `${siteUrl()}${publicPath}`),
      // The clip's description points at the film it was cut from. The gate refuses a clip without it.
      clipParentUrl ? clipPointerLine(clipParentUrl) : "",
      content.audience === "kids" && typeof content.seriesTitle === "string"
        ? `سلسلة أطفال: ${content.seriesTitle} — الموسم ${Number(content.seasonNumber) || 1}، الحلقة ${Number(content.episodeNumber) || 1}. الهدف: ${String(content.learningObjective || "قيمة تربوية")}`
        : "",
    ].filter(Boolean).join("\n\n")),
    video_url: mediaUrl,
    target_platforms: queueTargets,
    status: "queued",
    scheduled_at: scheduledAt,
    metadata: {
      automationKey: queueAutomationKey,
      publicPath,
      videoFormat: content.videoFormat === "horizontal" ? "horizontal" : "vertical",
      sourceUrl: contentSourceUrl(request),
      // Why this row exists at a time its own type could not fill: the substitution travels with the film
      // from the request to the queue, so the row that publishes says it was a fallback and why.
      ...(content.slotTypeFallback && typeof content.slotTypeFallback === "object"
        ? { slotTypeFallback: content.slotTypeFallback }
        : {}),
      ...(queueTargets.some((platform) => platform.startsWith("facebook")) || !facebookSkipReason
        ? {}
        : { singlePlatformReason: facebookSkipReason }),
      authBlocked: false,
      attempts: 0,
      maxAttempts: 5,
      nextRetryAt: null,
      ai: content.ai && typeof content.ai === "object" ? content.ai : null,
      audience: content.audience === "kids" ? "kids" : "general",
      kidsContentQaStatus: isKidsVideo ? content.kidsVideoQaStatus : null,
      automatedVideoQa: content.automatedVideoQa,
      automatedVideoQaVersion: AUTOMATED_VIDEO_QA_VERSION,
      // The publish path can only tie a credit to the audio if the row carries the audio URL and
      // the reciter that URL names. Without these the guard has nothing to check against, and a
      // caption can name any of the ten reciters with nothing able to tell.
      audioUrl: typeof content.audioUrl === "string" ? content.audioUrl : null,
      reciter: typeof content.reciterAudioCode === "string" ? content.reciterAudioCode : null,
      // The recitation gate reads these on the row as well as on the request: the source the film
      // was cut to, and the chapters it actually recites. Without them a film that names a source
      // cannot be checked against that source's band, and the gate holds it.
      recitationSourceId: typeof content.recitationSourceId === "string" ? content.recitationSourceId : null,
      recitationChapters: Array.isArray(content.recitationChapters) ? content.recitationChapters : null,
      // The credit facts the publish gate reads, copied onto the row it already has: which rule the
      // render was made under and the smallest credit line's measured ink. A row without them predates
      // the rule, so the gate exempts and counts it rather than passing it silently.
      render: creditFactsForQueue(content),
    },
    automation_key: queueAutomationKey,
  });
  const existing = await findSocialQueueByAutomationKey(socialKey, signal);

  if (!existing) {
    let scheduledAt = options?.scheduledAt ?? (await reserveScheduledAt(targets));
    // One Cairo day publishes one film of a surah. Two paths film the same surah - the worker's bundled
    // recitation and a manual per-ayah film - and both films may exist, but the day's other slot is for a
    // different surah, not a second cut of this one. The film is not thrown away: it moves to the first slot
    // of the next day, because a film with no queue row is the stock that could never be published at all.
    const surahId = request.category === "quran" ? quranSurahIdOf(request) : null;
    if (surahId !== null) {
      const dayKey = cairoDayKey(scheduledAt);
      const window = quranWindowFromContent(request.content, bundledQuranAyahCount);
      const dayRows = dayKey ? await quranQueueRowsForDay(dayKey, signal) : [];
      const clash = dayKey ? conflictingQuranWindowRow(dayRows, { surahId, window }, dayKey) : null;
      if (clash && dayKey) {
        const nextDay = nextCairoDayStart(dayKey);
        if (nextDay) {
          const moved = await reserveScheduledAt(targets, undefined, nextDay);
          console.info(
            `[template-video] ${describeQuranDayClash(clash)} (queue row ${clash.rowId}); ${window ? quranWindowId(window) : `surah ${surahId}`} (${request.id}) moves to ${moved} rather than publishing the same passage twice in one Cairo day.`,
          );
          scheduledAt = moved;
        }
      } else if (dayKey && window) {
        // Another window of the same surah on the same day is allowed: it is the next passage, not a
        // duplicate. Nothing moves, and the line is here so the day rule's decision is visible - with the
        // seed loop emitting windows, this is the only place anyone can see that it allowed it on purpose.
        const neighbour = sameSurahDifferentWindowRow(dayRows, { surahId, window }, dayKey);
        if (neighbour) {
          console.info(
            `[template-video] ${quranWindowId(window)} publishes on ${dayKey} alongside ${neighbour.window ? quranWindowId(neighbour.window) : `surah ${surahId}`} (queue row ${neighbour.id}); two windows of surah ${surahId} are two passages, which the day rule allows.`,
          );
        }
      }
    }
    await adminRequest("/rest/v1/social_publish_queue", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(buildQueuePayload(targets, socialKey, scheduledAt)),
    });
    return { status: "queued" };
  }

  const existingTargets = Array.isArray(existing.target_platforms)
    ? existing.target_platforms.filter(Boolean)
    : [];
  const desiredTargets = [...new Set([...existingTargets, ...targets])];
  const platformResults =
    existing.metadata?.platformResults && typeof existing.metadata.platformResults === "object"
      ? (existing.metadata.platformResults as Record<string, unknown>)
      : {};

  const newlyEnabledTargets = desiredTargets.filter(
    target =>
      targets.includes(target) &&
      !existingTargets.includes(target) &&
      !(
        platformResults[target] &&
        typeof platformResults[target] === "object" &&
        (platformResults[target] as { ok?: unknown }).ok === true
      ),
  );

  const queueSupplementalTargets = async (lateTargets: string[]) => {
    for (const target of lateTargets) {
      throwIfVideoLeaseAborted(signal);
      const supplementalKey = `${socialKey}:late:${target}`;
      const supplemental = await findSocialQueueByAutomationKey(supplementalKey, signal);
      if (supplemental) continue;
      const scheduledAt = await reserveScheduledAt([target]);
      await adminRequest("/rest/v1/social_publish_queue", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify(buildQueuePayload([target], supplementalKey, scheduledAt)),
      });
    }
  };

  if (existing.status === "processing") {
    // Do not reset a live publisher lease. Queue only newly enabled targets
    // in separate idempotent rows so the active worker can finish its snapshot.
    if (newlyEnabledTargets.length > 0) await queueSupplementalTargets(newlyEnabledTargets);
    return { status: "queued" };
  }

  // The one sanctioned place the queue row is brought back into agreement with the master the request now
  // holds. A re-render swaps the file and used to leave this row naming the old one, so the publish gate
  // refused a file nobody had reviewed while the row looked reviewed.
  const masterMismatch = queueMasterMismatch({ queueVideoUrl: existing.video_url, requestVideoUrl: mediaUrl });
  if (masterMismatch) {
    if (existing.status === "published" || existing.status === "partial") {
      // A published row is a record of what went out. Changing its URL would rewrite history, so this is a
      // defect rather than a reconciliation.
      assertQueueMasterMatches({ queueVideoUrl: existing.video_url, requestVideoUrl: mediaUrl, where: `social queue ${existing.id}` });
    }
    const reconcileFilter = buildVideoSocialQueueUpdateFilter(existing.id, existing.status, existing.updated_at);
    if (reconcileFilter) {
      await adminRequest(`/rest/v1/social_publish_queue?${reconcileFilter}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({
          video_url: mediaUrl,
          status: "queued",
          error_message: null,
          updated_at: buildNextRowVersionUpdatedAt(existing.updated_at),
          metadata: {
            ...clearStaleApprovalVerdictOnRequeue(existing.metadata),
            masterReconciledAt: new Date().toISOString(),
            masterReconciledFrom: masterMismatch.queueVideoUrl,
            masterReconciledTo: masterMismatch.requestVideoUrl,
          },
        }),
      });
      console.info(
        `[template-video] Reconciled social queue row ${existing.id} to the current master: ` +
          `${masterMismatch.queueVideoUrl} -> ${masterMismatch.requestVideoUrl}`,
      );
      return { status: "queued" };
    }
  }

  if (desiredTargets.length !== existingTargets.length || newlyEnabledTargets.length > 0) {
    const updateFilter = buildVideoSocialQueueUpdateFilter(existing.id, existing.status, existing.updated_at);
    if (!updateFilter) {
      throw new Error(`Social queue target expansion could not be safely persisted for ${existing.id} (${existing.status}).`);
    }
    const updated = await adminRequest<Array<{ id: string }>>(
      `/rest/v1/social_publish_queue?${updateFilter}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({
          video_url: mediaUrl,
          target_platforms: desiredTargets,
          status: "queued",
          scheduled_at: await reserveScheduledAt(desiredTargets, existing.id),
          error_message: null,
          updated_at: buildNextRowVersionUpdatedAt(existing.updated_at),
          metadata: {
            ...(existing.metadata ?? {}),
            authBlocked: false,
            nextRetryAt: null,
          },
        }),
      },
    );
    if (!updated?.[0]?.id) {
      // The publisher may have claimed the row between our read and PATCH.
      // Re-read once and prove that every requested target is already durable
      // or can be added without invalidating the active publisher lease.
      const latest = await findSocialQueueByAutomationKey(socialKey, signal);
      if (!latest) {
        throw new Error(`Social queue row disappeared during target expansion for ${request.id}.`);
      }
      const latestTargets = Array.isArray(latest.target_platforms)
        ? latest.target_platforms.filter(Boolean)
        : [];
      const latestPlatformResults =
        latest.metadata?.platformResults && typeof latest.metadata.platformResults === "object"
          ? (latest.metadata.platformResults as Record<string, unknown>)
          : {};
      const latestNewTargets = targets.filter(
        target =>
          !latestTargets.includes(target) &&
          !(
            latestPlatformResults[target] &&
            typeof latestPlatformResults[target] === "object" &&
            (latestPlatformResults[target] as { ok?: unknown }).ok === true
          ),
      );
      if (latest.status === "processing" && latestNewTargets.length > 0) {
        await queueSupplementalTargets(latestNewTargets);
      } else if (latestNewTargets.length > 0) {
        const latestFilter = buildVideoSocialQueueUpdateFilter(
          latest.id,
          latest.status,
          latest.updated_at,
        );
        if (!latestFilter) {
          throw new Error(`Social queue target expansion lost its compare-and-set for ${latest.id}.`);
        }
        const latestDesiredTargets = [...new Set([...latestTargets, ...targets])];
        const retried = await adminRequest<Array<{ id: string }>>(
          `/rest/v1/social_publish_queue?${latestFilter}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Prefer: "return=representation" },
            body: JSON.stringify({
              video_url: mediaUrl,
              target_platforms: latestDesiredTargets,
              status: "queued",
              scheduled_at: await reserveScheduledAt(latestDesiredTargets, latest.id),
              error_message: null,
              updated_at: buildNextRowVersionUpdatedAt(latest.updated_at),
              metadata: {
                ...clearStaleApprovalVerdictOnRequeue(latest.metadata),
                authBlocked: false,
                nextRetryAt: null,
              },
            }),
          },
        );
        if (!retried?.[0]?.id) {
          throw new Error(`Social queue target expansion changed again during reconciliation for ${latest.id}.`);
        }
      }
      console.warn("[template-video] Social queue row changed during target expansion; reconciled once against the latest lease state:", existing.id);
    }
  }
  return { status: "queued" };
}


class VideoSocialQueueLeaseLostError extends Error {
  constructor(requestId: string) {
    super(`Social queue recovery lease was lost for video request ${requestId}.`);
    this.name = "VideoSocialQueueLeaseLostError";
  }
}

export async function recoverPendingVideoSocialQueueEnqueues(
  limit = 10,
  staleBefore = new Date(Date.now() - engineConfig().staleAfterMinutes * 60_000).toISOString(),
): Promise<{ recovered: number; deferred: number }> {
  // queueSocialItems classifies disabled or approval-held publishing as
  // not_required, allowing the processing row to close without creating a
  // social queue item or invoking an external provider.
  const publishAfter = resolveSocialPublishCutoff(process.env.SOCIAL_PUBLISH_AFTER);
  const candidateLimit = Math.max(1, Math.min(10, Math.floor(limit) || 1));
  const selectFields = "id,title,description,category,content,status,created_at,automation_key,error_message,error_details,video_url,generation_attempts,next_retry_at,updated_at,duration,source_hash,content_hash,template_version,scene,render_duration_ms";
  const [pendingRows, staleRows, retryWaitRows] = await Promise.all([
    supabaseServerAdminRequest<GeneratedRequest[]>(
      `/rest/v1/video_generation_requests?status=in.(processing,retry_wait)&video_url=not.is.null&created_at=gte.${encodeURIComponent(publishAfter)}&content->>socialQueueEnqueueStatus=eq.pending&select=${selectFields}&order=updated_at.asc&limit=${candidateLimit}`,
    ),
    supabaseServerAdminRequest<GeneratedRequest[]>(
      `/rest/v1/video_generation_requests?status=eq.processing&video_url=not.is.null&created_at=gte.${encodeURIComponent(publishAfter)}&content->>socialQueueEnqueueStatus=eq.processing&updated_at=lt.${encodeURIComponent(staleBefore)}&select=${selectFields}&order=updated_at.asc&limit=${candidateLimit}`,
    ),
    supabaseServerAdminRequest<GeneratedRequest[]>(
      `/rest/v1/video_generation_requests?status=eq.retry_wait&video_url=not.is.null&created_at=gte.${encodeURIComponent(publishAfter)}&content->>socialQueueEnqueueStatus=eq.processing&select=${selectFields}&order=updated_at.asc&limit=${candidateLimit}`,
    ),
  ]);
  const candidates = [...new Map(
    [...(pendingRows ?? []), ...(staleRows ?? []), ...(retryWaitRows ?? [])]
      .filter((request) => request && typeof request.id === "string")
      .map((request) => [request.id, request] as const),
  ).values()].slice(0, candidateLimit);

  let recovered = 0;
  let deferred = 0;
  for (const request of candidates) {
    const videoUrl = request.video_url?.trim() ?? "";
    const claimFilter = buildVideoSocialQueueRecoveryClaimFilter(request, staleBefore, publishAfter);
    if (!claimFilter || !videoUrl) continue;
    const claimNow = new Date().toISOString();
    const claimContent = {
      ...(request.content ?? {}),
      socialQueueEnqueueStatus: "processing",
      socialQueueEnqueueAttemptedAt: claimNow,
      socialQueueEnqueueLastError: null,
    };
    // The handoff is the other writer on these rows, so it gets the same instrument as the claim:
    // a slow one is a warning that contention has arrived, and it is the writer that will grow as
    // more videos are published per hour.
    const handoffStartedAt = Date.now();
    const claimedRows = await supabaseServerAdminRequest<Array<{
      id: string;
      updated_at: string | null;
      content: Record<string, unknown> | null;
    }>>(
      `/rest/v1/video_generation_requests?${claimFilter}&select=id,updated_at,content`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        retryable: true,
        retries: 0,
        timeoutMs: 8000,
        body: JSON.stringify({ status: "processing", content: claimContent, updated_at: buildNextRowVersionUpdatedAt(request.updated_at ?? null) }),
      },
    );
    const handoffMs = Date.now() - handoffStartedAt;
    if (handoffMs > CLAIM_SLOW_MS) {
      console.warn(`[template-video] Slow publish handoff for ${request.id}: ${handoffMs} ms (threshold ${CLAIM_SLOW_MS} ms).`);
    }
    const claimed = claimedRows?.[0];
    if (!claimed?.id) continue;
    let leaseUpdatedAt = claimed.updated_at?.trim();
    if (!leaseUpdatedAt) throw new VideoSocialQueueLeaseLostError(request.id);
    // The claim's own shape does not carry the attempt counter, so the lease body is typed as what it
    // is - the row's content record - rather than the narrower literal the claim happened to write.
    let leaseContent: Record<string, unknown> = claimed.content ?? claimContent;

    const patchWithLease = async (patch: Record<string, unknown>) => {
      const leaseFilter = buildVideoSocialQueueRecoveryLeaseFilter(
        request.id,
        videoUrl,
        leaseUpdatedAt,
      );
      if (!leaseFilter) throw new VideoSocialQueueLeaseLostError(request.id);
      const updated = await supabaseServerAdminRequest<Array<{
        id: string;
        updated_at: string | null;
        content: Record<string, unknown> | null;
      }>>(
        `/rest/v1/video_generation_requests?${leaseFilter}&select=id,updated_at,content`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({ ...patch, updated_at: buildNextRowVersionUpdatedAt(leaseUpdatedAt ?? null) }),
        },
      );
      const row = updated?.[0];
      if (!row?.id) throw new VideoSocialQueueLeaseLostError(request.id);
      const nextLeaseAt = row.updated_at?.trim();
      if (!nextLeaseAt) throw new Error(`Social queue recovery for ${request.id} did not return an updated_at lease.`);
      leaseUpdatedAt = nextLeaseAt;
      if (patch.content && typeof patch.content === "object" && !Array.isArray(patch.content)) {
        leaseContent = patch.content as Record<string, unknown>;
      } else if (row.content) {
        leaseContent = row.content;
      }
      return row;
    };

    try {
      const queueResult = await withVideoRequestLeaseHeartbeat(
        {
          intervalMs: getVideoRequestLeaseHeartbeatIntervalMs(engineConfig().staleAfterMinutes),
          renew: () => patchWithLease({}),
          onRenewalError: (error) => console.warn(
            `[template-video] Social queue recovery heartbeat failed for ${request.id}; ownership is uncertain and recovery is aborting:`,
            error,
          ),
        },
        (signal) => queueSocialItems(request, videoUrl, signal),
      );
      const queueRecoveredAt = new Date().toISOString();
      const recoveredContent = settleApprovalAfterQueue(
        {
          ...leaseContent,
          socialQueueEnqueueStatus: queueResult.status,
          socialQueueEnqueueLastError: null,
        },
        queueResult,
        queueRecoveredAt,
      );
      await patchWithLease({
        status: "completed",
        content: recoveredContent,
        error_message: null,
        error_details: null,
        next_retry_at: null,
      });
      recovered += 1;
      console.info(`[template-video] Recovered durable social queue handoff for video request ${request.id} (${queueResult.status}).`);
    } catch (error) {
      if (error instanceof VideoSocialQueueLeaseLostError) {
        deferred += 1;
        console.warn(`[template-video] Social queue recovery lease changed for ${request.id}; the newer owner was left untouched.`);
        continue;
      }
      const message = error instanceof Error ? error.message : String(error);
      // A handoff that cannot succeed must stop trying. Before this counter the social publisher's
      // fifteen-minute cron re-stamped the same row for ever: 4806ab4f sat from 00:04 to 16:46 with
      // "spawn ffmpeg ENOENT" rewritten every quarter hour, and the log read like activity while
      // nothing rendered. After SOCIAL_QUEUE_ENQUEUE_MAX_ATTEMPTS the row leaves the pending state
      // the recovery queries select, says once why it stopped, and goes quiet - recoverable by an
      // admin retry, not by a cron.
      const attempts = Number(leaseContent.socialQueueEnqueueAttempts ?? 0) + 1;
      const attemptLimit = SOCIAL_QUEUE_ENQUEUE_DETERMINISTIC.test(message) ? 1 : SOCIAL_QUEUE_ENQUEUE_MAX_ATTEMPTS;
      const gaveUp = attempts >= attemptLimit;
      try {
        await patchWithLease({
          content: {
            ...leaseContent,
            socialQueueEnqueueStatus: gaveUp ? "failed" : "pending",
            socialQueueEnqueueAttempts: attempts,
            socialQueueEnqueueLastError: message.slice(0, 500),
          },
          error_message: gaveUp
            ? `Social queue handoff gave up after ${attempts} attempt${attempts === 1 ? "" : "s"}`
            : "Social queue enqueue pending",
          error_details: message.slice(0, 2000),
        });
      } catch (leaseError) {
        if (leaseError instanceof VideoSocialQueueLeaseLostError) {
          deferred += 1;
          console.warn(`[template-video] Did not reset a newer social queue recovery lease for ${request.id}.`);
          continue;
        }
        throw leaseError;
      }
      deferred += 1;
      if (gaveUp) {
        console.error(`[template-video] Social queue handoff stopped for ${request.id} after ${attempts} attempts; an admin retry is required:`, message);
      } else {
        console.error(`[template-video] Social queue handoff remains pending for ${request.id} (attempt ${attempts}/${attemptLimit}):`, message);
      }
    }
  }
  return { recovered, deferred };
}

/**
 * Measures renders that predate the P08 gate.
 *
 * A completed request with a stored MP4 but no verified snapshot used to sit forever
 * as "no P08 report", which reads like the render is simply old and leaves the owner
 * with nothing to act on. The stored file is measured with the same gate: a pass
 * persists the snapshot so approval can proceed, and a genuine failure queues a fresh
 * render only when nothing was ever published for that request.
 */
/**
 * How many rows one revalidation run may measure.
 *
 * Derived, not round. The factory's own daily ceiling is four films - two quran, two adhkar - plus whatever
 * programmes, stories or episodes are placed, and the worker dispatches this pass up to four times a day, so a
 * run that measures twenty covers roughly five days of production. The population that had no recorded
 * measurement on 21 December was ten, so one run drains it with a day's headroom.
 *
 * The old cap was ten, which is the number that made it look adequate: it was exactly the backlog that day, so
 * a run would have measured nine of ten rows and left the newest - the one due that evening - unmeasured, with
 * nothing in the log to say so. A limit that happens to equal the backlog is not a limit, it is a coincidence.
 */
export const P08_REVALIDATION_MAX_ROWS = 20;

export async function revalidateLegacyRendersWithP08(
  limit = P08_REVALIDATION_MAX_ROWS,
): Promise<{ checked: number; passed: number; requeued: number; failed: number; needsReplacement: number; leftBehind: boolean }> {
  const rows = await supabaseServerAdminRequest<Array<{
    id: string;
    video_url: string | null;
    updated_at: string | null;
    content: Record<string, unknown> | null;
    template_version: string | null;
    category: string | null;
  }>>(
    // A candidate is a row with no recorded measurement of its file, and that is one condition rather than
    // two: a row with no snapshot at all, a row whose videoTechnicalQa is a refusal record (criterion,
    // measuredAt, p08Refused, and no media), and a row whose snapshot carries no durationSeconds all answer
    // null to this path. The older filter asked only for `videoTechnicalQa=is.null`, so a refusal record - an
    // object that exists - was invisible to the pass, and those rows could never be measured at all.
    "/rest/v1/video_generation_requests?status=eq.completed&video_url=not.is.null" +
      "&content->videoTechnicalQa->media->>durationSeconds=is.null" +
      // A film the owner has accepted as it stands is not screened again: the screen would refuse it a
      // second time and, before the placement guard below existed, put it straight back in the queue.
      "&content->ownerAcceptance=is.null&content->p08Refusal=is.null" +
      // One row more than the cap is read, and never processed: it costs one row of JSON and it is the only
      // way this run can say whether it drained the set or stopped at its limit. A pass that processes its
      // limit silently is how ten rows became a surprise on 21 December.
      "&select=id,video_url,updated_at,content,template_version,category&order=updated_at.asc&limit=" +
      String(Math.max(1, Math.min(P08_REVALIDATION_MAX_ROWS, limit)) + 1),
  );
  const cap = Math.max(1, Math.min(P08_REVALIDATION_MAX_ROWS, limit));
  const batch = (rows ?? []).slice(0, cap);
  const leftBehind = (rows ?? []).length > cap;
  let checked = 0;
  // The P08 screen measures the caption geometry the FACTORY drew, so a film the factory did not draw
  // cannot be screened by it. A handmade episode carries no `render` block and no composition, which is
  // why the caption band was absent and the QA reported «this render recorded no caption band to assert
  // against» on two Badr films on 2026-12-18: they are produced films sitting in a pass that measures
  // renders. Skipping them is the honest answer - screening them as provider footage is a different
  // question with a different screen, not this one.
  const isFactoryRender = (content: Record<string, unknown> | null): boolean => {
    const render = content && typeof content === "object" ? (content as Record<string, unknown>).render : null;
    return Boolean(render && typeof render === "object" && !Array.isArray(render));
  };
  let passed = 0;
  let requeued = 0;
  let failed = 0;
  let needsReplacement = 0;
  for (const row of batch) {
    if (!row?.id || !row.video_url || !row.updated_at) continue;
    checked += 1;
    // A produced episode is screened for everything that can be measured on a finished file - duration,
    // resolution, audio peak and mean, frame diversity, burned-in text - but not for a caption band it has
    // no composition to derive. Skipping it entirely would trade a false rejection for no check at all,
    // which is harder to notice; skipping only the band assertion keeps the measurement.
    const factoryRender = isFactoryRender(row.content);
    const temp = await mkdtemp(tmpdir() + "/zikr-p08-revalidate-");
    try {
      const response = await fetch(row.video_url, { headers: { "User-Agent": ZIKR_MEDIA_FETCH_USER_AGENT } });
      if (!response.ok) throw new Error("The stored MP4 could not be downloaded: HTTP " + String(response.status) + ".");
      const bytes = await readBoundedMediaResponse(response, MAX_PROVIDER_VIDEO_BYTES);
      const filePath = path.join(temp, "legacy.mp4");
      await writeFile(filePath, bytes);
      // A stored film is screened the way the render that made it was screened, and which screen
      // that is comes from whose footage it is rather than from this pass deciding again.
      const textScreen = factoryRender ? await textScreenForRender(row) : "provider-negative";
      const recordedBands = captionBandFromContent(row.content);
      // The envelope comes from what the row declares. A row that declares nothing is measured
      // against the ordinary envelope and says so, rather than being quietly filed as a short.
      const envelope = envelopeForRender(row);
      const previousQa = row.content && typeof row.content.videoTechnicalQa === "object" &&
          row.content.videoTechnicalQa !== null && !Array.isArray(row.content.videoTechnicalQa)
        ? row.content.videoTechnicalQa as Record<string, unknown>
        : null;
      const supersededRefusal = previousQa && !(previousQa.media && typeof previousQa.media === "object")
        ? previousQa
        : null;
      const snapshot = await createVideoTechnicalQaSnapshot(filePath, row.id, temp, undefined, {
        visualMode: "provider",
        excludedTextBands: textScreen === "provider-negative" ? recordedBands : undefined,
        maxDurationSeconds: envelope.maxDurationSeconds,
        lengthClass: envelope.lengthClass,
        textScreen,
        // A produced episode has no band to assert against, so it is screened as footage: the negative
        // screen asks «is there burned-in text where footage should be», which is a question about the file
        // rather than about a composition this pipeline never had.
        captionBand: factoryRender ? recordedBands?.[0] : undefined,
      });
      const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
        "/rest/v1/video_generation_requests?id=eq." + encodeURIComponent(row.id) +
          "&status=eq.completed&updated_at=eq." + encodeURIComponent(row.updated_at) +
          // The guard is the same condition as the select, deliberately. A widened select against an
          // unchanged guard finds the row, matches zero rows on the write, and reports "stale" - a silent
          // no-op that reads exactly like a pass that never ran.
          "&content->videoTechnicalQa->media->>durationSeconds=is.null",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({
            content: {
              ...(row.content ?? {}),
              // A refusal record is evidence, not a measurement. When a real measurement replaces one, the
              // note that says why the film was refused is kept rather than overwritten: this pass is allowed
              // to measure a row it has never measured, not to erase the record of a refusal.
              ...(supersededRefusal ? { videoTechnicalQaSuperseded: supersededRefusal } : {}),
              videoTechnicalQa: snapshot,
              videoTechnicalQaStatus: "passed",
            },
            updated_at: new Date().toISOString(),
          }),
        },
      );
      if (updated?.[0]?.id) {
        passed += 1;
        // One line a reader can check the first deploy by: which screen measured this film, which
        // envelope it was measured against, what the file actually is, and the band its captions
        // were asserted against. A pass with no such line is indistinguishable from an old pass.
        const band = recordedBands?.[0];
        console.log(
          "[template-video] P08 revalidation passed for " + row.id +
            ": " + (factoryRender ? "factory render" : "produced episode (no render record, band not asserted)") +
            " screen=" + textScreen +
            " envelope=" + String(snapshot.envelope?.maxDurationSeconds ?? MEDIA_MAX_DURATION_SECONDS) + "s" +
            " class=" + String(snapshot.envelope?.lengthClass ?? "undeclared") +
            " duration=" + String(snapshot.media?.durationSeconds ?? "?") + "s" +
            " captionBand=" + (band ? band.topRatio.toFixed(2) + "-" + band.bottomRatio.toFixed(2) : "none") +
            " supersededRefusal=" + (supersededRefusal ? "kept" : "none"),
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // Only a request that never reached a platform is safe to render again; anything
      // already public keeps its file, and its measured rejection reason is recorded.
      const publishedRows = await supabaseServerAdminRequest<Array<{ id: string }>>(
        "/rest/v1/social_publish_queue?content_id=eq." + encodeURIComponent(row.id) +
          "&status=in.(published,partial)&select=id&limit=1",
      ).catch(() => [] as Array<{ id: string }>);
      if ((publishedRows ?? []).length > 0) {
        failed += 1;
        console.warn("[template-video] P08 revalidation kept an already-published render for " + row.id + ": " + message);
        // Record the verdict on the film itself. On 19 December three of these existed only as log
        // lines: the audit could not find them in any table, while the publish-time automatedVideoQa on
        // the same films said passed. Two QA systems disagreeing silently is worse than either one being
        // wrong, so the refusal is written where the pass would have been written.
        //
        // `updated_at` is deliberately NOT bumped: the row's version is what the pass path guards on, and
        // a verdict is not a change to the film. A repeated identical verdict is dropped by
        // appendRevalidationEntry, so a film refused on every pass does not grow a row per run.
        try {
          const stored = await supabaseServerAdminRequest<Array<{ id: string }>>(
            "/rest/v1/video_generation_requests?id=eq." + encodeURIComponent(row.id) +
              "&status=eq.completed&updated_at=eq." + encodeURIComponent(row.updated_at),
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json", Prefer: "return=representation" },
              body: JSON.stringify({
                content: {
                  ...(row.content ?? {}),
                  videoTechnicalQaRevalidation: appendRevalidationEntry(
                    (row.content as { videoTechnicalQaRevalidation?: unknown } | null)?.videoTechnicalQaRevalidation,
                    revalidationEntry(message, new Date().toISOString()),
                  ),
                },
              }),
            },
          );
          if (!stored?.[0]?.id) {
            console.warn("[template-video] the revalidation verdict for " + row.id + " was not stored: the row moved under the write");
          }
        } catch (writeError) {
          // A verdict that could not be written must not turn into a second failure of the film, but it
          // must be visible: the log line above already carries the reason, and this says it was not kept.
          console.warn(
            "[template-video] the revalidation verdict for " + row.id + " could not be stored: " +
              (writeError instanceof Error ? writeError.message : String(writeError)),
          );
        }
        continue;
      }
      // A film placed by hand cannot be rendered again: the row holds the film and no narration, so
      // sending it back to pending only feeds the render queue work it can never do. Its own terminal
      // state names the criterion, and the row stays out of the queue until a person replaces the film.
      if (isPlacementOnlyRequest(row)) {
        const replaced = await supabaseServerAdminRequest<Array<{ id: string }>>(
          "/rest/v1/video_generation_requests?id=eq." + encodeURIComponent(row.id) +
            "&status=eq.completed&updated_at=eq." + encodeURIComponent(row.updated_at),
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Prefer: "return=representation" },
            body: JSON.stringify({
              status: "needs_replacement",
              next_retry_at: null,
              error_message: "الفيلم الموضوع يدويًا رفضه الفحص الفني P08، ويحتاج إلى استبدال بفيلم مصحح.",
              error_details: message.slice(0, 2000),
              updated_at: new Date().toISOString(),
            }),
          },
        ).catch(() => [] as Array<{ id: string }>);
        if (replaced?.[0]?.id) needsReplacement += 1;
        else failed += 1;
        continue;
      }
      const requeuedRows = await supabaseServerAdminRequest<Array<{ id: string }>>(
        "/rest/v1/video_generation_requests?id=eq." + encodeURIComponent(row.id) +
          "&status=eq.completed&updated_at=eq." + encodeURIComponent(row.updated_at),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({
            status: "pending",
            next_retry_at: null,
            error_message: "إعادة رندر: الفحص الفني P08 رفض الملف المنشور سابقًا.",
            error_details: message.slice(0, 2000),
            updated_at: new Date().toISOString(),
          }),
        },
      ).catch(() => [] as Array<{ id: string }>);
      if (requeuedRows?.[0]?.id) requeued += 1;
      else failed += 1;
    } finally {
      await rm(temp, { recursive: true, force: true }).catch(() => undefined);
    }
  }
  // What this run left behind, said out loud. A row still without a measurement after a pass is the fact a
  // reader needs, and the count is the difference between "the backlog is drained" and "the cap was hit".
  console.log(
    "[template-video] P08 revalidation: checked " + String(checked) + ", passed " + String(passed) +
      ", requeued " + String(requeued) + ", failed " + String(failed) +
      ", " + (leftBehind
        ? "and more rows still have no recorded duration - the next run takes the next " + String(cap)
        : "and every row with no recorded duration has now been measured"),
  );
  return { checked, passed, requeued, failed, needsReplacement, leftBehind };
}


/**
 * Give a claimed row back when a throw escapes the row loop.
 *
 * Two throws can escape it: a claim that came back without a row version, and a lease write that
 * failed for a reason other than losing the lease. Both used to leave the row in processing until
 * the next run's stale pass, thirty minutes later. The release is best effort and never replaces the
 * original error: if it cannot write, the stale pass still recovers the row.
 */
async function releaseClaimedRowAfterUnrecoverableThrow(
  request: { id: string; generation_attempts?: number | null },
  leaseUpdatedAt: string | null,
  leaseVideoUrl: string | null,
  error: unknown,
): Promise<void> {
  const attempts = (request.generation_attempts ?? 0) + 1;
  const terminal = attempts >= engineConfig().maxRetries;
  try {
    const result = await releaseClaimedRowAfterThrow({
      requestId: request.id,
      leaseUpdatedAt,
      leaseVideoUrl,
      attempts,
      terminal,
      nextRetryAt: terminal ? null : new Date(Date.now() + videoRetryDelayMinutes(attempts, request.id) * 60_000).toISOString(),
      message: error instanceof Error ? error.message : String(error),
      patch: (filter, body) => supabaseServerAdminRequest<Array<{ id: string }>>(
        `/rest/v1/video_generation_requests?${filter}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify(body),
        },
      ),
    });
    if (result.released) {
      console.warn(
        `[template-video] Released claim ${request.id} after a throw: status=${result.status} attempts=${attempts}` +
          (result.blind ? " (blind filter: the claim returned no row version)" : ""),
      );
    } else {
      console.warn(`[template-video] Could not release claim ${request.id} after a throw (${result.why}); the stale pass will recover it.`);
    }
  } catch (releaseError) {
    console.error(`[template-video] Release after a throw failed for ${request.id}; the stale pass will recover it:`, releaseError);
  }
}

/** A claim slower than this is worth a warning: it means the row was contended, not that the plan is bad. */
const CLAIM_SLOW_MS = 1500;
export async function claimVideoRequestRow(requestId: string, claimFilter: string, nextUpdatedAt: string, observe: ObserveClaim) {
  return attemptVideoQueueClaim({
    requestId,
    observe,
    wait: (attempt) => new Promise((resolve) => setTimeout(resolve, 300 * attempt + Math.floor(Math.random() * 250))),
    patch: () => supabaseServerAdminRequest<Array<{ id: string; updated_at: string | null; video_url: string | null }>>(
      `/rest/v1/video_generation_requests?${claimFilter}&select=id,updated_at,video_url`,
      {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        // Safe to repeat: the filter pins the row version, so a second attempt cannot double-claim.
        retryable: true,
        retries: 0,
        timeoutMs: 8000,
        body: JSON.stringify({
          status: "processing",
          error_message: null,
          error_details: null,
          updated_at: nextUpdatedAt,
        }),
      },
    ),
  });
}

/**
 * Read the row back after a lost compare-and-set and describe the difference, so
 * the log names what it actually compared instead of guessing who owns the lease.
 */
async function describeVideoRequestLeaseMismatch(
  requestId: string,
  expected: {
    updatedAt: string;
    videoUrl: string | null;
    patchKeys: string[];
    writeStartedAt: number;
    lastRenewalAt: number | null;
  },
): Promise<string> {
  let observed = "row unreadable";
  try {
    const rows = await supabaseServerAdminRequest<Array<{ status: string | null; updated_at: string | null; video_url: string | null }>>(
      `/rest/v1/video_generation_requests?id=eq.${encodeURIComponent(requestId)}&select=status,updated_at,video_url&limit=1`,
    );
    const row = rows?.[0];
    observed = row
      ? `row now status=${row.status ?? "null"}, updated_at=${row.updated_at ?? "null"}, video_url=${row.video_url ?? "null"}`
      : "row is missing";
  } catch (error) {
    observed = `row unreadable: ${error instanceof Error ? error.message.slice(0, 200) : String(error).slice(0, 200)}`;
  }
  const renewal = expected.lastRenewalAt === null
    ? "no heartbeat renewal preceded this write"
    : `last heartbeat renewal ${Math.max(0, expected.writeStartedAt - expected.lastRenewalAt)} ms before this write`;
  return `expected updated_at=${expected.updatedAt}, video_url=${expected.videoUrl ?? "null"}, patch=[${expected.patchKeys.join(",") || "empty"}]; ${observed}; ${renewal}`;
}

export async function processTemplateVideoQueue(limit = BATCH_SIZE, priorityDay: number | undefined, observeClaim: ObserveClaim) {
  if (engineConfig().dryRun) {
    console.log(`[template-video] dry-run enabled; no video generation, upload, or publishing will occur (limit=${limit}).`);
    return { processed: 0, succeeded: 0, failed: 0, failedItems: [] };
  }
  if (await isVideoGenerationPaused()) {
    console.log("[template-video] generation lock is active; no queue rows will be claimed.");
    return { processed: 0, succeeded: 0, failed: 0, skipped: 0, failedItems: [] };
  }
  // Pre-gate renders are measured before any new row is claimed. A failure here must
  // never stop the queue, so it is contained and logged.
  try {
    const p08Revalidation = await revalidateLegacyRendersWithP08(P08_REVALIDATION_MAX_ROWS);
    if (p08Revalidation.checked > 0) {
      console.info("[template-video] P08 revalidation of pre-gate renders:", JSON.stringify(p08Revalidation));
    }
  } catch (error) {
    console.error("[template-video] P08 revalidation pass failed; the render queue continues:", error);
  }
  const staleBefore = new Date(Date.now() - engineConfig().staleAfterMinutes * 60_000).toISOString();
  const socialQueueRecovery = await recoverPendingVideoSocialQueueEnqueues(
    Math.max(1, Math.min(10, limit)),
    staleBefore,
  );
  if (socialQueueRecovery.recovered > 0 || socialQueueRecovery.deferred > 0) {
    console.info("[template-video] Social queue handoff recovery:", JSON.stringify(socialQueueRecovery));
  }
  const stale = await supabaseServerAdminRequest<Array<{ id: string; generation_attempts?: number | null; updated_at?: string | null }>>(
    `/rest/v1/video_generation_requests?status=eq.processing&updated_at=lt.${encodeURIComponent(staleBefore)}&select=id,generation_attempts,updated_at,video_url&limit=50`,
  );
  for (const request of stale ?? []) {
    const recoveryFilter = buildStaleVideoRequestRecoveryFilter(request.id, request.updated_at, staleBefore);
    if (!recoveryFilter) continue;
    const attempts = (request.generation_attempts ?? 0) + 1;
    const terminalStatus = attempts >= engineConfig().maxRetries ? "failed" : "retry_wait";
    const recoveredAt = new Date().toISOString();
    const recovered = await supabaseServerAdminRequest<Array<{ id: string }>>(
      `/rest/v1/video_generation_requests?${recoveryFilter}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({
          status: terminalStatus,
          generation_attempts: attempts,
          next_retry_at: terminalStatus === "retry_wait" ? retryAtNextWorkerWindow(new Date(Date.now() + videoRetryDelayMinutes(attempts, request.id) * 60_000)).toISOString() : null,
          last_attempt_at: recoveredAt,
          error_message: terminalStatus === "failed" ? "تجاوزت عملية الفيديو حد المحاولات بعد الاستعادة." : "تمت استعادة عملية فيديو عالقة تلقائيًا.",
          error_details: "The worker reclaimed a stale processing item and counted the recovery as an attempt.",
          updated_at: recoveredAt,
        }),
      },
    );
    if (!recovered?.[0]) continue;
  }
  async function publishedCatalogSlugsForRequests(requests: GeneratedRequest[]): Promise<Set<string>> {
    const slugs = requests.map((request) => catalogSlugForRequestId(request.id));
    if (slugs.length === 0) return new Set();
    try {
      const published = await supabaseServerAdminRequest<Array<{ slug: string | null }>>(
        "/rest/v1/videos?select=slug&published=eq.true&slug=in.(" + slugs.map(encodeURIComponent).join(",") + ")",
      );
      return new Set((published ?? []).map((row) => row.slug ?? "").filter(Boolean));
    } catch (error) {
      // A guard that cannot read the catalog must not stop a run: fall back to the old behaviour.
      console.error("[template-video] could not check which claims are already published:", error);
      return new Set();
    }
  }
  const candidateLimit = Math.max(1, Math.min(10, limit));
  // Placement rows are read and then dropped instead of being excluded in the query: PostgREST's
  // `neq` does not match NULL, and "no placement key at all" is what a real render request carries.
  // The read is widened so a batch of placement rows cannot crowd real requests out of the claim.
  const readLimit = candidateLimit * 4;
  const eligibleFilter = `status=in.(pending,retry_wait)&or=(status.eq.pending,next_retry_at.lte.${encodeURIComponent(new Date().toISOString())})&select=id,title,description,category,content,status,automation_key,error_message,error_details,generation_attempts,next_retry_at,updated_at,duration&order=created_at.asc&limit=${readLimit}`;
  let rows: GeneratedRequest[] = [];

  if (Number.isInteger(priorityDay)) {
    // Today's scheduled jobs get first claim even when an older backlog exists.
    const prioritized = await supabaseServerAdminRequest<GeneratedRequest[]>(
      `/rest/v1/video_generation_requests?automation_key=like.*:${priorityDay}:*&${eligibleFilter}`,
    );
    rows = [...new Map((prioritized ?? []).map((request) => [request.id, request])).values()]
      .slice(0, readLimit);

    if (rows.length < readLimit) {
      const backlog = await supabaseServerAdminRequest<GeneratedRequest[]>(
        `/rest/v1/video_generation_requests?${eligibleFilter}`,
      );
      const seen = new Set(rows.map((request) => request.id));
      rows = [
        ...rows,
        ...(backlog ?? []).filter((request) => !seen.has(request.id)),
      ].slice(0, readLimit);
    }
  } else {
    rows = (await supabaseServerAdminRequest<GeneratedRequest[]>(
      `/rest/v1/video_generation_requests?${eligibleFilter}`,
    )) ?? [];
  }

  // A placement row records a film that already exists, so claiming one can only end in a refusal.
  const placementRows = rows.filter((request) => isPlacementOnlyRequest(request)).length;
  if (placementRows > 0) {
    console.log(`[template-video] skipped ${placementRows} placement row(s): a handmade film is not a render request.`);
  }
  rows = rows.filter((request) => !isPlacementOnlyRequest(request));
  // A request keeps status=retry_wait after its film publishes, so the pool used to hand back films
  // readers are already watching and the worker rendered them again. zikr-57c0230e and
  // zikr-1de536df came back that way on 2026-12-20 and were only stopped by the audioRights gate.
  const publishedSlugs = await publishedCatalogSlugsForRequests(rows);
  const poolSplit = splitAlreadyPublishedRequests(rows, publishedSlugs);
  if (poolSplit.skipped.length > 0) {
    console.log(
      "[template-video] skipped " + poolSplit.skipped.length + " request(s) whose film is already published: " +
        poolSplit.skipped.slice(0, 4).map((request) => request.id).join(", ") +
        " - claiming one can only re-render a live film.",
    );
  }
  rows = poolSplit.claimable.slice(0, candidateLimit);

  let processed = 0;
  let succeeded = 0;
  let failed = 0;
  let skipped = 0;
  // Rows this run parked in needs_source. Counted apart from `skipped` because that bucket holds
  // several different reasons, and this one is the only one whose growth means rows are being
  // written for sources we do not hold.
  let skippedForSource = 0;
  // The rows this run failed, by id, so the run verdict can name them instead of counting them.
  const failedItems: FailedVideoItem[] = [];
  for (const request of rows || []) {
    if (await isVideoGenerationPaused()) {
      console.log("[template-video] generation lock activated before the next queue claim; stopping this batch.");
      break;
    }
    const claimNow = new Date().toISOString();
    const claimFilter = buildVideoRequestClaimFilter(request, claimNow);
    if (!claimFilter) continue;
    // The claim is the one write the whole run depends on, and it used to be a single attempt: one
    // 57014 (a statement timeout while another writer held the row) took the run down and left the
    // request in limbo for the stale window. The filter carries the id, the status and the row
    // version, so repeating it is safe: the second attempt either claims the same row or matches
    // nothing, and a lost claim is visible rather than silent.
    const claimStartedAt = Date.now();
    const claimed = await claimVideoRequestRow(request.id, claimFilter, buildNextRowVersionUpdatedAt(request.updated_at ?? null), observeClaim);
    const claimMs = Date.now() - claimStartedAt;
    if (claimMs > CLAIM_SLOW_MS) {
      console.warn(`[template-video] Slow claim for ${request.id}: ${claimMs} ms (threshold ${CLAIM_SLOW_MS} ms).`);
    }
    if (!claimed?.[0]) continue;
    const claimUpdatedAt = claimed[0].updated_at?.trim();
    if (!claimUpdatedAt) {
      const missingLease = new Error(`Claimed video request ${request.id} did not return an updated_at lease.`);
      await releaseClaimedRowAfterUnrecoverableThrow(request, null, null, missingLease);
      throw missingLease;
    }
    // The row's own master at claim time, resolved by the same function the lease itself starts from, so the
    // pause-lock release and the post-claim writes cannot disagree about what the row holds.
    const claimVideoUrl = resolveClaimedLeaseVideoUrl(claimed[0].video_url);
    if (await isVideoGenerationPaused()) {
      const releaseFilter = buildProcessingVideoRequestLeaseFilter(request.id, claimUpdatedAt, claimVideoUrl);
      if (!releaseFilter) throw new Error(`Could not build the release lease for video request ${request.id}.`);
      const restored = await supabaseServerAdminRequest<Array<{ id: string }>>(
        `/rest/v1/video_generation_requests?${releaseFilter}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({
            status: request.status,
            error_message: request.error_message ?? null,
            error_details: request.error_details ?? null,
            updated_at: buildNextRowVersionUpdatedAt(claimUpdatedAt),
          }),
        },
      );
      if (!restored?.[0]) {
        skipped += 1;
        console.warn(`[template-video] pause-lock release lost ownership for ${request.id}; another worker changed the row.`);
        continue;
      }
      skipped += 1;
      console.log(`[template-video] released unstarted queue claim ${request.id} because the generation lock activated.`);
      continue;
    }
    processed += 1;
    const attemptStartedAt = Date.now();
    const stageTimer = createStageTimer();
    let leaseUpdatedAt = claimUpdatedAt;
    // Start the fence from the URL the claim left on the row. A re-render keeps the
    // video_url its previous attempt wrote, so starting from null made the fence
    // demand a NULL the row never had and every post-render write missed.
    let leaseVideoUrl: string | null = resolveClaimedLeaseVideoUrl(claimed[0].video_url);
    if (claimed[0].video_url && !leaseVideoUrl) {
      console.warn(
        `[template-video] Claimed request ${request.id} holds a video_url the lease fence cannot pin (${claimed[0].video_url.slice(0, 120)}); its post-render writes will report a lost compare-and-set rather than overwrite it.`,
      );
    }
    let lastHeartbeatRenewalAt: number | null = null;
    const patchProcessingRequestWithLease = createSerializedLeaseMutation(async (patch: Record<string, unknown>) => {
      // A write that replaces the master must carry the content that describes it. Two fields drifting
      // apart is how a row ends up naming a file while its review describes another, and the publish gate
      // then refuses a file nobody reviewed while the record looks reviewed.
      assertMasterWriteCarriesContent({
        requestId: request.id,
        nextVideoUrl: typeof patch.video_url === "string" ? patch.video_url : null,
        currentVideoUrl: leaseVideoUrl,
        patchHasContent: Object.prototype.hasOwnProperty.call(patch, "content"),
      });
      const leaseFilter = buildProcessingVideoRequestLeaseFilter(request.id, leaseUpdatedAt, leaseVideoUrl);
      if (!leaseFilter) throw new VideoRequestLeaseLostError(request.id);
      const expectedUpdatedAt = leaseUpdatedAt;
      const expectedVideoUrl = leaseVideoUrl;
      const writeStartedAt = Date.now();
      const rows = await supabaseServerAdminRequest<Array<{ id: string; updated_at: string | null }>>(
        `/rest/v1/video_generation_requests?${leaseFilter}&select=id,updated_at`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({ ...patch, updated_at: buildNextRowVersionUpdatedAt(leaseUpdatedAt) }),
        },
      );
      const row = rows?.[0];
      if (!row?.id) {
        throw new VideoRequestLeaseLostError(
          request.id,
          await describeVideoRequestLeaseMismatch(request.id, {
            updatedAt: expectedUpdatedAt,
            videoUrl: expectedVideoUrl,
            patchKeys: Object.keys(patch),
            writeStartedAt,
            lastRenewalAt: lastHeartbeatRenewalAt,
          }),
        );
      }
      const nextLeaseAt = row.updated_at?.trim();
      if (!nextLeaseAt) {
        throw new Error(`Lease update for video request ${request.id} did not return an updated_at value.`);
      }
      leaseUpdatedAt = nextLeaseAt;
      if (Object.prototype.hasOwnProperty.call(patch, "video_url")) {
        leaseVideoUrl = typeof patch.video_url === "string" && patch.video_url.trim()
          ? patch.video_url.trim()
          : null;
      }
      return row;
    });
    try {
      const withLeaseHeartbeat = <T>(operation: (signal: AbortSignal) => Promise<T>) =>
        withVideoRequestLeaseHeartbeat(
          {
            intervalMs: getVideoRequestLeaseHeartbeatIntervalMs(engineConfig().staleAfterMinutes),
            renew: () => {
              lastHeartbeatRenewalAt = Date.now();
              return patchProcessingRequestWithLease({});
            },
            onRenewalError: (error) => console.warn(
              `[template-video] Processing lease heartbeat failed for ${request.id}; ownership is uncertain and active work is aborting:`,
              error,
            ),
          },
          operation,
        );
      await applyHookExperiment(request);
      const rendered = await withLeaseHeartbeat((signal) => renderVideo(request, signal));
      stageTimer.mark("render");
      const qaChecklist = buildAutomatedVideoQaChecklist(request, rendered);
      // The five checks plus the named reasons behind the visual one, so a blocked QA says which
      // condition failed instead of which check was false.
      const { visualFailures: qaVisualFailures, ...qaChecks } = qaChecklist;
      const qaReviewedAt = new Date().toISOString();
      const isKidsVideo = request.content.audience === "kids";
      const kidsVideoQaStatus = isKidsVideo
        ? hasCompleteKidsVideoSeriesMetadata(request.content) &&
          REQUIRED_VIDEO_APPROVAL_CHECKS.every((key) => qaChecks[key] === true)
          ? "passed"
          : "blocked"
        : null;
      // The verse gate's producer: what the card drew, against the repository's mushaf (or the hadith
      // library row). Written on every render, not only when the switch is on - the measurement is the
      // evidence either way, and a film with no recorded measurement is refused the day
      // VIDEO_AUTO_APPROVAL is turned on rather than approved by default. A gate that cannot run writes
      // `not_measured`, never a hopeful `match`.
      let verseCheck: VerseGateCheck;
      try {
        verseCheck = await measureVerseCheck({
          content: request.content,
          corpus: mushafCorpus(),
          loadHadith: hadithRowForVerseGate,
        });
      } catch (error) {
        verseCheck = {
          state: "not_measured",
          detail: `the verse gate could not run: ${error instanceof Error ? error.message : String(error)}`,
        };
      }
      request.content = { ...request.content, autoApprovalVerseCheck: verseCheck };
      // A TTS film carries no recitation, and the publish gate refuses a film that stays silent
      // about it (recitation-approval.ts judgeRecitationSource, last branch). Declaring it here means
      // the film says so at the moment it is made, instead of someone reconstructing the declaration
      // from a queue afterwards - three films on 2026-12-20 were refused for exactly that gap.
      const audioRecord = request.content.audio;
      const recitationDeclaration = ttsRecitationDeclaration({
        audioKind:
          audioRecord && typeof audioRecord === "object" && !Array.isArray(audioRecord)
            ? (audioRecord as Record<string, unknown>).kind
            : null,
        hasRecitation: request.content.hasRecitation,
        // Read, not assumed: a row that carries recorded recitation must not declare that it has
        // none, and this is the only place the declaration can learn that.
        audioUrl: request.content.audioUrl,
        humanAudioUrl: request.content.humanAudioUrl,
        recitationAudioUrls: request.content.recitationAudioUrls,
        recitationSourceId: request.content.recitationSourceId,
        recitationChapters: request.content.recitationChapters,
        type: request.content.type,
        verseCheckState: verseCheck.state,
      });
      if (recitationDeclaration) {
        request.content = { ...request.content, ...recitationDeclaration };
      }
      // Who decides that this film may publish. Off (the default), nothing here changes and the QA checklist
      // decides as before. On, the predicate decides from measurements, and a refusal fails the film here with
      // the gate and the number that failed it - it does not go to a queue that only a person could empty.
      const autoApproval = videoAutoApprovalEnabled()
        ? decideFromRender(
            factsFromRenderContent({
              title: request.title,
              description: request.description ?? "",
              content: request.content,
              renderDurationMs: rendered.renderDurationMs,
              templateVersion: request.template_version ?? null,
              // The category picks the duration envelope: a quran film is measured from its recitation
              // floor to the render ceiling, not against the 25-30s shorts envelope it can never meet.
              category: request.category,
            }),
          )
        : null;
      // A copy problem is fixable in a way a bad render is not, so the copy gate cuts the first line to fit
      // instead of discarding the film. The repair is recorded with the original, and it is written onto the
      // row: the publisher reads the description column, not the record.
      const copyRepair = autoApproval?.record.gates.find((gate) => gate.id === "copy")?.repaired;
      const repairedDescription = autoApproval ? applyCopyRepair(request.description ?? "", copyRepair) : null;
      if (autoApproval && repairedDescription && repairedDescription !== request.description) {
        console.log(
          `[template-video] ${request.id}: the first line was ${copyRepair?.originalCharacters} characters; cut to ${copyRepair?.characters} at a word boundary rather than refusing the film.`,
        );
        request.description = repairedDescription;
        request.content = { ...request.content, autoApprovalCopyRepair: copyRepair };
      }
      // A refusal regenerates, but not forever: the same gate gets three attempts and the third stops
      // the row with the gate and the number that refused it. Per gate, because a film that failed
      // copy twice and verses once has not failed the same thing three times - and a film that failed
      // verses three times has, which is the row that stops instead of spending the day's quota on
      // one render. A refusal here never reaches the site or the queue: it is not an approval.
      if (autoApproval && !autoApproval.approved) {
        const refusedAt = new Date().toISOString();
        const retry = planAutoApprovalRetry(request.content, autoApproval, refusedAt);
        try {
          await patchProcessingRequestWithLease({
            content: retry.content,
            // An approved film is not sent to a terminal failure on an automated pass's word: the pass's
            // verdict is a note on the row, and the row rests where it was placed.
            status: retry.approvalPreserved
              ? retry.exhausted
                ? "completed"
                : "retry_wait"
              : retry.exhausted
                ? "failed"
                : "retry_wait",
            generation_attempts: (request.generation_attempts ?? 0) + 1,
            render_duration_ms: rendered.renderDurationMs,
            next_retry_at: retry.exhausted
              ? null
              : retryAtNextWorkerWindow(
                  new Date(Date.now() + videoRetryDelayMinutes(retry.attempt, request.id) * 60_000),
                ).toISOString(),
            last_attempt_at: refusedAt,
            error_message: retry.message,
            error_details: retry.detail.slice(0, 2000),
          });
        } catch (refusalError) {
          if (refusalError instanceof VideoRequestLeaseLostError) {
            skipped += 1;
            console.warn(`[template-video] Did not overwrite a newer queue owner after an auto-approval refusal for ${request.id}.`);
            continue;
          }
          await releaseClaimedRowAfterUnrecoverableThrow(request, leaseUpdatedAt, leaseVideoUrl, refusalError);
          throw refusalError;
        }
        failed += 1;
        failedItems.push({ id: request.id, reason: retry.message.slice(0, 200), permanent: retry.permanent });
        console.error(`[template-video] ${request.id} ${retry.message}`);
        continue;
      }
      const qaApproval = autoApproval && !autoApproval.approved ? null : createAutomatedVideoQaApproval({
        snapshot: {
          category: request.category,
          sourceHash: rendered.sourceHash,
          contentHash: rendered.contentHash,
          templateVersion: rendered.templateVersion,
          videoUrl: rendered.videoUrl,
          audience: isKidsVideo ? "kids" : "general",
          technicalQaDigest: typeof (request.content.videoTechnicalQa as QaSnapshot | undefined)?.digest === "string"
            ? (request.content.videoTechnicalQa as QaSnapshot).digest
            : null,
          ...(isKidsVideo ? { kidsVideoQaStatus } : {}),
        },
        checks: qaChecks,
        reviewedAt: qaReviewedAt,
      });
      const missingQaChecks = REQUIRED_VIDEO_APPROVAL_CHECKS.filter((key) => qaChecks[key] !== true);
      // A missing check is not always what it is named. When the only reason «visualsReviewed» is false is
      // that the film is longer than this class's reviewed ceiling, saying «the picture was not checked»
      // sends the next person to look at the picture. It happened on the first 285-second film: the QA
      // reported a visual problem and the truth was a 60-second constant that never moved.
      const renderedDurationSeconds = Number(
        (request.content.render as Record<string, unknown> | undefined)?.durationSeconds ?? Number.NaN,
      );
      const reviewedCeilingSeconds = reviewedDurationCeilingSeconds({
        category: request.category,
        content: request.content as Record<string, unknown> | null | undefined,
        // The hady ceiling is not resolved here: this site reports a reason, and it must not invent a
        // ceiling it did not check. Hady keeps its existing behaviour at this call site.
        verifiedHadyEditorial: false,
      });
      const durationOverReviewedCeiling =
        !qaChecks.visualsReviewed &&
        Number.isFinite(renderedDurationSeconds) &&
        renderedDurationSeconds > reviewedCeilingSeconds;
      const qaBlockReason = durationOverReviewedCeiling
        ? `مدة الفيلم ${renderedDurationSeconds.toFixed(1)} ثانية، والحد الأقصى المراجع لهذا النوع ${reviewedCeilingSeconds} ثانية. رُفض الفيلم لطوله لا لصورته.`
        : missingQaChecks.length > 0
          // Never a length number the gate never used: when the block is not duration, name the checks
          // that are actually missing. On 2026-12-20 a layl film was reported as "too long" when the
          // real failure was a source label that did not match its episode on the digit form.
          ? `لم تكتمل فحوص الجودة: ${missingQaChecks.join(", ")}. الفيلم لم يُنشر لأن هذه الفحوص ناقصة، لا لأن مدته تجاوزت السقف.`
          : null;
      const engagement = {
        openingHook: resolveDeterministicVideoHook({
          id: request.id,
          category: request.category,
          audience: request.content.audience,
          style: request.content.hookStyle === "question" || request.content.hookStyle === "reflection" || request.content.hookStyle === "action"
            ? request.content.hookStyle
            : "balanced",
        }),
        scene: rendered.scene,
        composition: request.content.render && typeof request.content.render === "object"
          ? (request.content.render as Record<string, unknown>).composition ?? null
          : null,
        durationSeconds: request.content.render && typeof request.content.render === "object"
          ? (request.content.render as Record<string, unknown>).durationSeconds ?? null
          : null,
      };
      request.content = qaApproval
        ? {
            ...request.content,
            ...qaApproval,
            ...(autoApproval ? autoApprovalContentPatch(autoApproval, qaReviewedAt) : {}),
            // Kids suitability is a website taxonomy, not a platform restriction.
            // Every generated ZIKR video is distributed to the general social audience.
            platformAudience: "general",
            publicDistributionAudience: "general",
            ...(isKidsVideo ? { kidsVideoQaStatus } : {}),
            automatedVideoQa: {
              ...(qaApproval.automatedVideoQa as Record<string, unknown>),
              // The ceiling this verdict was judged against, and the ceilings in force at the time.
              // A verdict that carries neither cannot show it used the current numbers, so a later
              // ceiling change re-judges its duration condition instead of inheriting it
              // (qa-duration-rejudgement.ts).
              reviewedCeilingSeconds,
              durationCeilingVersion: durationCeilingVersion(),
              engagement,
            },
          }
        : {
            ...request.content,
            ...(isKidsVideo ? { kidsVideoQaStatus: "blocked" } : {}),
            ...(autoApproval ? autoApprovalContentPatch(autoApproval, qaReviewedAt) : {}),
            // A QA pass may flag an approval a person made; it may not revoke it. When the row already
            // carries one this pass did not write, the status, its reviewer and its timestamp stay as the
            // person left them, and the checklist below records what the pass found.
            ...(automatedPassMayReplaceApproval(request.content)
              ? {
                  approvalStatus: "qa_failed",
                  approvalReviewerId: null,
                  approvalReviewedAt: null,
                  approvalSnapshotHash: null,
                }
              : {
                  autoApprovalApprovalPreserved: preservedApprovalNote({
                    authorship: approvalAuthorship(request.content) === "none"
                      ? "unattributed"
                      : (approvalAuthorship(request.content) as "owner" | "factory" | "unattributed"),
                    gate: "qualityReview",
                    reason: `the automated QA checklist blocked this render: ${missingQaChecks.join(", ") || "unnamed check"}`,
                    at: qaReviewedAt,
                  }),
                }),
            qualityReview: {
              ...qaChecks,
              reviewedAt: qaReviewedAt,
              mode: "automated",
              engine: AUTOMATED_VIDEO_QA_ENGINE,
              engineVersion: AUTOMATED_VIDEO_QA_VERSION,
            },
            automatedVideoQa: {
              status: "blocked",
              engine: AUTOMATED_VIDEO_QA_ENGINE,
              engineVersion: AUTOMATED_VIDEO_QA_VERSION,
              reviewedAt: qaReviewedAt,
              checks: qaChecks,
              missingChecks: missingQaChecks,
              visualFailures: qaVisualFailures,
              blockReason: qaBlockReason,
              // What refused it, and under which number: see qa-duration-rejudgement.ts.
              reviewedCeilingSeconds,
              durationCeilingVersion: durationCeilingVersion(),
              engagement,
            },
          };
      // Atomically claim the final rendered hash before creating a public site record.
      // A unique conflict means equivalent content already exists; retain this render on
      // its request row for review, but never publish or retry the duplicate.
      try {
        await patchProcessingRequestWithLease({ content_hash: rendered.contentHash });
      } catch (hashError) {
        if (!isContentHashConflict(hashError)) throw hashError;
        const duplicateRows = await supabaseServerAdminRequest<GeneratedRequest[]>(
          `/rest/v1/video_generation_requests?content_hash=eq.${encodeURIComponent(rendered.contentHash)}&id=neq.${encodeURIComponent(request.id)}&select=id,title,description,category,content,status,automation_key,video_url,generation_attempts,next_retry_at,updated_at,duration,source_hash,content_hash,template_version,scene,render_duration_ms&limit=1`,
        );
        const duplicate = duplicateRows?.[0];
        if (!duplicate) throw hashError;

        const duplicateSlug = "zikr-" + duplicate.id.toLowerCase().replace(/[^a-z0-9-]/g, "");
        const duplicateSiteRows = await supabaseServerAdminRequest<Array<{
          published: boolean | null;
          metadata: Record<string, unknown> | null;
        }>>(
          `/rest/v1/videos?slug=eq.${encodeURIComponent(duplicateSlug)}&select=published,metadata&limit=2`,
        );
        const duplicateSiteRecord = resolveUniqueDuplicateVideoSiteRecord(duplicateSiteRows);
        const canRecover = canRecoverDuplicateVideoRender({
          owner: duplicate,
          candidate: {
            category: request.category,
            contentHash: rendered.contentHash,
            sourceHash: rendered.sourceHash,
            templateVersion: rendered.templateVersion,
          },
          qaApproved: Boolean(qaApproval),
          siteRecord: duplicateSiteRecord,
        });
        const duplicateAt = new Date().toISOString();
        const attempts = (request.generation_attempts ?? 0) + 1;

        if (canRecover && qaApproval) {
          const duplicateRecoveryFilter = buildDuplicateVideoOwnerRecoveryFilter(
            duplicate.video_url,
            duplicate.updated_at,
          );
          if (!duplicateRecoveryFilter) {
            throw new Error(`Canonical duplicate request ${duplicate.id} has no valid row revision; refusing media recovery.`);
          }
          const recoveredContent = {
            ...(duplicate.content ?? {}),
            ...qaApproval,
            automatedVideoQa: {
              ...(qaApproval.automatedVideoQa as Record<string, unknown>),
              engagement,
            },
          };
          const recoveredRequest: GeneratedRequest = {
            ...duplicate,
            content: recoveredContent,
          };
          await patchProcessingRequestWithLease({});
          const recoveryResult = await withLeaseHeartbeat((signal) => registerGeneratedVideoOnSite(
            recoveredRequest,
            rendered,
            { recoverPurgedRecord: true },
            signal,
          ));

          if (!recoveryResult.published) {
            const restoredOwnerRows = await supabaseServerAdminRequest<Array<{ id: string }>>(
              `/rest/v1/video_generation_requests?id=eq.${encodeURIComponent(duplicate.id)}&${duplicateRecoveryFilter}`,
              {
                method: "PATCH",
                headers: { Prefer: "return=representation" },
                body: JSON.stringify({
                  status: "completed",
                  video_url: rendered.videoUrl,
                  scene: rendered.scene,
                  render_duration_ms: rendered.renderDurationMs,
                  source_hash: rendered.sourceHash,
                  content_hash: rendered.contentHash,
                  template_version: rendered.templateVersion,
                  content: recoveredContent,
                  next_retry_at: null,
                  last_attempt_at: duplicateAt,
                  error_message: null,
                  error_details: null,
                  updated_at: buildNextRowVersionUpdatedAt(duplicate.updated_at ?? null),
                }),
              },
            );
            if (!restoredOwnerRows?.[0]?.id) {
              throw new Error(`Canonical duplicate request ${duplicate.id} changed during media recovery; the render remains unapproved for distribution.`);
            }



            await patchProcessingRequestWithLease({
              status: "cancelled",
              video_url: null,
              scene: null,
              render_duration_ms: null,
              generation_attempts: attempts,
              next_retry_at: null,
              last_attempt_at: duplicateAt,
              error_message: "Duplicate render recovered into the canonical request",
              error_details: `Verified media was restored to canonical request ${duplicate.id}; no second video or social queue item was created.`,
            });
            let socialQueueRecovery = { recovered: 0, failedUpdates: 0 };
            try {
              socialQueueRecovery = await restoreMissingMediaSocialQueueItems(
                duplicate.id,
                rendered.videoUrl,
                duplicateAt,
              );
            } catch (queueRecoveryError) {
              console.error(`[template-video] Canonical media was restored, but held social queue rows need reconciliation for ${duplicate.id}:`, queueRecoveryError);
            }
            if (socialQueueRecovery.recovered > 0 || socialQueueRecovery.failedUpdates > 0) {
              console.info(`[template-video] Recovered ${socialQueueRecovery.recovered} held social queue row(s); ${socialQueueRecovery.failedUpdates} update(s) need reconciliation for ${duplicate.id}.`);
            }



            succeeded += 1;
            console.info(`[template-video] Recovered purged media for canonical request ${duplicate.id} from duplicate render ${request.id}.`);
            continue;
          }
        }

        await patchProcessingRequestWithLease({
          status: "cancelled",
          video_url: rendered.videoUrl,
          // The row is about to point at a different file, so it carries the verdict built for that file.
          // Without this the row kept a review of the old master while its URL named the new one.
          content: request.content,
          scene: rendered.scene,
          render_duration_ms: rendered.renderDurationMs,
          generation_attempts: attempts,
          next_retry_at: null,
          last_attempt_at: duplicateAt,
          error_message: "Duplicate generated content; publication skipped",
          error_details: `Rendered content hash already belongs to request ${duplicate.id} (${duplicate.status}); this render was retained for review.`,
        });
        skipped += 1;
        console.warn(`[template-video] Skipped duplicate rendered content for ${request.id}; existing request ${duplicate.id}.`);
        continue;
      }

      if (!qaApproval) {
        console.warn(
          `[template-video] Automated QA blocked external distribution for ${request.id}: ${missingQaChecks.join(", ")}` +
            (qaBlockReason ? ` - ${qaBlockReason}` : ""),
        );
      }
      if (qaApproval) {
        await patchProcessingRequestWithLease({});
        await withLeaseHeartbeat((signal) => registerGeneratedVideoOnSite(request, rendered, {}, signal));
        stageTimer.mark("register_site");
      } else {
        console.warn(`[template-video] Render retained in the generation audit only; automated QA blocked site and social publication for ${request.id}.`);
      }
      // Persist the generated media pointer and a handoff marker before the
      // optional social enqueue. The processing row protects the asset from
      // purge until the queue reference is durable or the handoff is recovered.
      // Which kind of empty this render leaves the shelf in. The provider that ran is recorded with the
      // reason it made nothing to keep, so a quiet shelf reads as "nothing generated" rather than as a
      // shelf nobody can find, and a failed write reads as a failure.
      const renderProvider = typeof request.content?.aiProvider === "string" ? request.content.aiProvider : "template";
      if (!isSceneCaptureRecorded(request.content)) {
        request.content = {
          ...request.content,
          sceneCapture: {
            outcome: "skipped",
            provider: renderProvider,
            reason: sceneCaptureSkipReason(renderProvider),
            at: new Date().toISOString(),
          },
        };
      }
      request.content = {
        ...bindRenderAssetsToContent(request.content),
        socialQueueEnqueueStatus: "processing",
        socialQueueEnqueueLastError: null,
        stageTimingsMs: stageTimer.snapshot(),
      };
      // The approval is written with the queue row it needs, never before it. This marker is the
      // handoff that protects the rendered asset from purge, so it goes down now - but a film that
      // has been decided carries `awaiting_publication_queue` here, not `approved`. If the enqueue
      // below never lands, the row stays visibly undecided instead of becoming an approved film no
      // path can publish, which is what happened on 2026-12-20 for three days.
      const approvalMarkerAt = new Date().toISOString();
      // The column holds what the file is, not what was asked for: see
      // measuredRequestDurationSeconds. The intention moves to content.requestedDurationSeconds
      // so a later reader can still see what the request wanted.
      const requestedDurationSeconds = Number(request.duration);
      const completedMediaFields = {
        duration: measuredRequestDurationSeconds(rendered.durationSeconds),
        video_url: rendered.videoUrl,
        scene: rendered.scene,
        render_duration_ms: rendered.renderDurationMs,
        source_hash: rendered.sourceHash,
        // Only when the copy gate cut the first line: the repaired caption has to reach the column the
        // publisher reads, and nothing else about the row's description changes.
        ...(request.content.autoApprovalCopyRepair ? { description: request.description } : {}),
        template_version: rendered.templateVersion,
        provider:
          typeof request.content.aiProvider === "string"
            ? request.content.aiProvider
            : "template",
        provider_job_id:
          typeof request.content.aiProviderJobId === "string"
            ? request.content.aiProviderJobId
            : null,
      };
      try {
        await patchProcessingRequestWithLease({
          ...completedMediaFields,
          content: holdApprovalForQueue(request.content, approvalMarkerAt),
          error_message: null,
          error_details: null,
        });
      } catch (persistError) {
        skipped += 1;
        if (persistError instanceof VideoRequestLeaseLostError) {
          console.warn(`[template-video] Media handoff lease changed before social enqueue for ${request.id}; the newer owner was left untouched.`);
        } else {
          console.error(`[template-video] Could not persist the generated media handoff for ${request.id}; stale recovery will reconcile it:`, persistError);
        }
        continue;
      }

      let socialQueueResult: SocialQueueOutcome;
      try {
        socialQueueResult = await withLeaseHeartbeat(
          (signal) => queueSocialItems(request, rendered.videoUrl, signal),
        );
      } catch (socialError) {
        const message = socialError instanceof Error ? socialError.message : String(socialError);
        // No queue row, no approval: the marker already holds the decision as
        // `awaiting_publication_queue`, so a failed enqueue cannot leave an approved film behind.
        // The recovery sweep owns the row from here and settles the approval when the row lands.
        request.content = holdApprovalForQueue(
          {
            ...request.content,
            socialQueueEnqueueStatus: "pending",
            socialQueueEnqueueLastError: message.slice(0, 500),
            publicationQueue: { status: "failed", reason: message.slice(0, 500), at: new Date().toISOString() },
          },
          new Date().toISOString(),
        );
        try {
          await patchProcessingRequestWithLease({
            content: request.content,
            error_message: "Social queue enqueue pending",
            error_details: message.slice(0, 2000),
          });
        } catch (handoffPersistError) {
          if (handoffPersistError instanceof VideoRequestLeaseLostError) {
            skipped += 1;
            console.warn(`[template-video] Did not overwrite a newer media handoff owner for ${request.id}.`);
            continue;
          }
          console.error(
            `[template-video] Could not persist the pending social handoff for ${request.id}; the stale processing marker will be recovered:`,
            handoffPersistError,
          );
        }
        skipped += 1;
        console.error(
          `[template-video] Internal video succeeded; social queue handoff remains pending for ${request.id}:`,
          message,
        );
        continue;
      }

      const queueSettledAt = new Date().toISOString();
      request.content = settleApprovalAfterQueue(
        {
          ...request.content,
          requestedDurationSeconds:
            Number.isFinite(requestedDurationSeconds) && requestedDurationSeconds > 0
              ? requestedDurationSeconds
              : null,
          socialQueueEnqueueStatus: socialQueueResult.status,
          socialQueueEnqueueLastError: null,
        },
        socialQueueResult,
        queueSettledAt,
      );
      if (qaApproval && request.content.approvalStatus !== "approved") {
        const queue = request.content.publicationQueue as Record<string, unknown> | undefined;
        console.warn(
          `[template-video] ${request.id} passed the factory's checks but has no publication queue row ` +
            `(${String(queue?.reason ?? "unknown reason")}); the approval is held as ${APPROVAL_AWAITING_PUBLICATION_QUEUE}.`,
        );
      }
      try {
        await patchProcessingRequestWithLease({
          status: "completed",
          ...completedMediaFields,
          content: request.content,
          error_message: null,
          error_details: null,
        });
      } catch (completionError) {
        skipped += 1;
        if (completionError instanceof VideoRequestLeaseLostError) {
          console.warn(`[template-video] Completion lease changed after durable social enqueue for ${request.id}; the newer owner was left untouched.`);
        } else {
          console.error(`[template-video] Social queue is durable but completion state could not be persisted for ${request.id}; stale recovery will finalize it:`, completionError);
        }
        continue;
      }
      // A film is not finished until its clips exist. The cut is planned here, from the master that was just
      // published and the page plan this render used, and written as one render request per unit: the
      // worker's own clip path draws them, and the publisher holds them until this film is approved.
      try {
        const clipOutcome = await queueFilmClipsForRequest({
          requestId: request.id,
          title: request.title,
          category: request.category,
          audience: String(request.content?.audience ?? "general"),
          videoUrl: rendered.videoUrl,
          parentApprovalSnapshotHash:
            buildVideoApprovalSnapshotHashForRequest({
              status: "completed",
              category: request.category,
              video_url: rendered.videoUrl,
              source_hash: rendered.sourceHash,
              content_hash: rendered.contentHash,
              template_version: rendered.templateVersion,
              content: request.content,
            }) ?? "",
          ayahs: Array.isArray(request.content?.quranAyahs) ? (request.content.quranAyahs as QuranFilmAyah[]) : [],
          compositionSeed: request.id,
          sourceHash: rendered.sourceHash,
          templateVersion: rendered.templateVersion,
          isClip: Boolean(request.content?.clip),
        });
        console.log(
          `[template-video] Clips for ${request.id}: ${clipOutcome.written} written of ${clipOutcome.planned} planned, ${clipOutcome.refusals.length} refused`,
        );
        for (const refusal of clipOutcome.refusals) {
          console.warn(`[template-video] Clip refused for ${request.id}: ${refusal.reason} - ${refusal.detail}`);
        }
      } catch (clipError) {
        // A film that published without its clips is a gap to fill from the film; it is not a reason to
        // hold a film that is already good.
        console.warn(`[template-video] Clip step failed for ${request.id}; the film stands and its clips can be cut from it:`, clipError);
      }
      succeeded += 1;
      console.log(`[template-video] Completed ${request.id}`);
    } catch (error) {
      if (error instanceof VideoRequestLeaseLostError) {
        skipped += 1;
        console.warn(`[template-video] Abandoned stale worker for ${request.id}; ${error.message}`);
        continue;
      }
      const message = error instanceof Error ? error.message : String(error);
      const failedScene = request.content?.ai && typeof request.content.ai === "object" && ["calm", "dawn", "night", "gold", "emerald", "paper", "rose"].includes(String((request.content.ai as { scene?: unknown }).scene))
        ? String((request.content.ai as { scene?: unknown }).scene)
        : deterministicScene(request);
      const attempts = (request.generation_attempts ?? 0) + 1;
      // A content gap is not a transient failure. Retrying a row that has no published
      // source costs three renders and then says «فاشل» about something a person can fix
      // in a minute, so it is recorded terminally, in its own state, with the reason in
      // the panel's own words instead of under a retry count.
      // A dhikr that cannot fit the gate's window is a fact about its own text, not a transient fault:
      // retrying measures the same dhikr. It carries its own terminal state the way a source gap does,
      // so it goes through the same verdict path as every other rejection rather than beside it.
      const verdict = error instanceof AdhkarWindowRefusalError
        ? { terminal: true, status: "failed" as const, summary: error.message }
        : classifyRequestRejection(message, { title: request.title });
      const terminalStatus = verdict.status ?? (attempts >= engineConfig().maxRetries ? "failed" : "retry_wait");
      try {
        await patchProcessingRequestWithLease({
          status: terminalStatus,
          scene: failedScene,
          render_duration_ms: Date.now() - attemptStartedAt,
          generation_attempts: attempts,
          next_retry_at: terminalStatus === "retry_wait" ? retryAtNextWorkerWindow(new Date(Date.now() + videoRetryDelayMinutes(attempts, request.id) * 60_000)).toISOString() : null,
          last_attempt_at: new Date().toISOString(),
          error_message: verdict.summary ?? "Template generation failed",
          error_details: message.slice(0, 2000),
        });
        // A row that stopped because its source is missing did not fail: nothing was rendered and
        // nothing about the pipeline is wrong. Counting it as a failure red-lined a whole run on
        // 2026-12-21 - one twelve-day-old row with no bundled recitation ended a run that had already
        // done its work, and every later run would have done the same. It is counted as a skip and
        // named with its row id and reason, and the row keeps its needs_source state so a person can
        // still find it. The number of rows parked there is printed at the end of every run, because
        // the skip column is exactly where a real regression would hide once it stops failing runs.
        if (!countsAsRunFailure(terminalStatus)) {
          skipped += 1;
          skippedForSource += 1;
          console.warn(
            `[template-video] Skipped ${request.id} for a missing source (needs_source, not a failure): ${verdict.summary ?? message}`,
          );
        } else {
          failed += 1;
          failedItems.push({ id: request.id, reason: message.slice(0, 200) });
        }
        // A slot that dies at the gate used to end the day one film short with nothing to show for
        // it: on 2026-12-19 the 08:00 film was refused at 03:22Z and no attempt followed, with two
        // and a half hours of runway left. The slot gets one more attempt while it is still ahead,
        // and the run says so, so a lost slot reads as a lost slot rather than as a quiet day.
        if (shouldRearmSlot(terminalStatus)) {
          const content = (request.content ?? {}) as Record<string, unknown>;
          const rearmsSoFar = Number((content.slotRearm as { attempt?: unknown } | undefined)?.attempt ?? 0);
          const decision = decideSlotRearm({
            now: new Date(),
            slotAt: typeof content.programScheduledAt === "string" ? content.programScheduledAt : null,
            rearmsSoFar,
          });
          if (decision.rearm) {
            try {
              await patchProcessingRequestWithLease({
                status: "pending",
                next_retry_at: null,
                generation_attempts: 0,
                content: {
                  ...content,
                  slotRearm: {
                    attempt: Math.min(MAX_SLOT_REARMS, rearmsSoFar + 1),
                    of: request.automation_key ?? request.id,
                    at: new Date().toISOString(),
                    reason: message.slice(0, 200),
                  },
                },
              });
              console.info(
                `[video-worker] ${request.automation_key ?? request.id} failed and its slot is still ahead: re-armed ${Math.min(MAX_SLOT_REARMS, rearmsSoFar + 1)} of ${MAX_SLOT_REARMS}, ${decision.minutesLeft} minute(s) of runway left.`,
              );
            } catch (rearmError) {
              console.warn(
                `[video-worker] ${request.automation_key ?? request.id} failed and could not be re-armed: ${rearmError instanceof Error ? rearmError.message : String(rearmError)}`,
              );
            }
          } else {
            console.info(
              `[video-worker] ${request.automation_key ?? request.id} failed; slot not re-armed (${decision.reason}).`,
            );
          }
        }
      } catch (leaseError) {
        if (leaseError instanceof VideoRequestLeaseLostError) {
          skipped += 1;
          console.warn(`[template-video] Did not overwrite a newer queue owner after failure for ${request.id}.`);
          continue;
        }
        await releaseClaimedRowAfterUnrecoverableThrow(request, leaseUpdatedAt, leaseVideoUrl, leaseError);
        throw leaseError;
      }
      if (countsAsRunFailure(terminalStatus)) {
        console.error(`[template-video] Failed ${request.id}: ${message}`);
      }
    }
  }
  // How many rows sit in needs_source right now, read from the table rather than from this run's own
  // arithmetic: a number that only ever grows is the signal that rows are being written for sources we
  // do not hold, and it is the one thing the skip column could otherwise hide.
  try {
    const parkedForSource = await supabaseServerAdminCount("video_generation_requests", "status=eq.needs_source");
    const line = `[video-worker] needs_source: ${parkedForSource} row(s) parked, ${skippedForSource} added by this run.`;
    if (parkedForSource > 0) {
      console.warn(`${line} A row lands here when its source is missing; the count must not grow run after run.`);
    } else {
      console.log(line);
    }
  } catch (countError) {
    console.warn(
      `[video-worker] could not count rows parked in needs_source: ${countError instanceof Error ? countError.message : String(countError)}`,
    );
  }
  return { processed, succeeded, failed, skipped, failedItems };
}
