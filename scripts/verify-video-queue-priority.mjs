import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const worker = readFileSync(join(root, "scripts/run-background-jobs.ts"), "utf8");
const queue = readFileSync(join(root, "scripts/jobs/template-video-automation.ts"), "utf8");
const claim = readFileSync(join(root, "src/features/videos/services/video-queue-claim.ts"), "utf8");

function assert(condition, message) {
  if (!condition) {
    console.error(`[video-queue-priority] FAIL: ${message}`);
    process.exitCode = 1;
  } else {
    console.log(`[video-queue-priority] PASS: ${message}`);
  }
}

const seedStart = worker.indexOf("seedAutomatedVideoRequests(settings.batchSize, { allTypes: true })");
const seedEnd = seedStart >= 0 ? worker.indexOf(";", seedStart) : -1;
const drainCall = worker.indexOf("const result = await drainQueue(settings.batchSize);");
assert(seedStart >= 0 && seedEnd > seedStart && drainCall > seedEnd, "seed scheduled requests before draining queue backlog");
assert(
  worker.includes("isVideoGenerationPaused() ? 0 : await seedAutomatedVideoRequests(settings.batchSize, { allTypes: true })"),
  "video purge lock is checked before scheduled requests are seeded",
);

assert(
  worker.includes('const priorityTimeZone = process.env.PROMO_VIDEO_TIMEZONE?.trim() || "Africa/Cairo";') &&
    worker.includes("resolveZonedDailyVideoQuotaWindow(new Date(), priorityTimeZone).dayIndex"),
  "worker computes the same Cairo-local day-index format as the video seeder",
);
assert(
  worker.includes("processTemplateVideoQueue(waveSize, priorityDay, observeClaim)"),
  "worker passes the current Cairo local day to the prioritized queue processor",
);
assert(
  worker.includes("const wave = [await processTemplateVideoQueue(waveSize, priorityDay, observeClaim)];"),
  "each bounded batch is selected in one worker invocation, avoiding duplicate concurrent reads",
);

assert(
  queue.includes("export async function processTemplateVideoQueue(limit = BATCH_SIZE, priorityDay: number | undefined, observeClaim: ObserveClaim"),
  "queue processor takes an optional daily priority key and a required claim observer",
);
// The promotional half of this inventory went with the promo concept set on 19 Dec 2026: the worker
// no longer seeds a promotional request, so there is no promo key to count separately. What stays is
// the shared daily quota, its deduplication, its Layl exclusion and its fail-closed inventory read.
assert(
  queue.includes("const dailyQuota = calculateDailyVideoQuotaState(todaysRows);") &&
    queue.includes("resolveZonedDailyVideoQuotaWindow(now, quotaTimeZone)") &&
    queue.includes("created_at=gte.${quotaDayStartIso}&created_at=lt.${quotaNextDayStartIso}") &&
    queue.includes("startsWith(\"layl-weekly:\")") &&
    queue.includes("const quotaInventoryRows = [...new Map(") &&
    queue.includes("created_at=gte.") &&
    queue.includes("if ((dailyRows ?? []).length >= 1000") &&
    queue.includes("async function loadTemplateSelectionCatalog(now: Date)") &&
    // The bind call gained the type's preferred template slug. The property is that the catalog, the
    // content, the category and the automation key all reach it - not that the call has four arguments,
    // which pinned a correct worker to a proof written before the field existed.
    /bindAutomatedVideoContent\(templateCatalog, content, String\(payload\.category\), key(, [A-Za-z0-9_.]+)?\)/.test(queue) &&
    queue.includes("const alreadySeededToday = dailyQuota.reservedCount;") &&
    queue.includes("const remainingRunBatch = batchSize;") &&
    !queue.includes("seedWeeklyPromotionalVideoRequests"),
  "daily video quota counts deduplicated requests, excludes terminal failed/cancelled requests while retaining their slot keys, fails closed on truncated inventory, and seeds no promotional request",
);
assert(
  queue.includes("const slot = dailyQuota.nextSlot + i;"),
  "replacement video requests use a fresh automation slot after terminal rows",
);
const priorityQuery = queue.indexOf("automation_key=like.*:${priorityDay}:*");
const fallbackQuery = queue.indexOf("const backlog =", priorityQuery);
assert(priorityQuery >= 0 && fallbackQuery > priorityQuery, "today's automation keys are selected before legacy backlog");
assert(
  queue.indexOf("rows = [...new Map((prioritized ?? []).map((request) => [request.id, request])).values()]") > priorityQuery,
  "priority candidates are deduplicated before filling the batch",
);
const claimGuard = queue.indexOf("if (!claimed?.[0]) continue;");
const claimedCounter = queue.indexOf("processed += 1;", claimGuard);
assert(claimGuard >= 0 && claimedCounter > claimGuard, "processed count increments only after a successful atomic claim");
// The claim order is the property: `processed` increments only after a successful atomic claim, which
// the assertion above checks by position. This one checks the summary still carries that count out -
// and it now carries `failedItems` too, the per-row failures the runner collects per wave
// (run-background-jobs.ts:311). Pinning the exact four-field shape made a correct worker fail a proof
// that was written before the field existed, so the shape is matched with the list and the four
// counters are each asserted by name below it.
assert(
  /return \{ processed, succeeded, failed, skipped(, failedItems)? \}/.test(queue),
  "the queue summary must still return processed, succeeded, failed and skipped",
);
for (const counter of ["processed", "succeeded", "failed", "skipped"]) {
  assert(
    new RegExp(`return \\{[^}]*\\b${counter}\\b`).test(queue),
    `the queue summary must still return ${counter}`,
  );
}
assert(
  queue.includes("select=id,generation_attempts,updated_at"),
  "stale recovery reads the exact row version before attempting a claim",
);
assert(
  queue.includes("buildStaleVideoRequestRecoveryFilter(request.id, request.updated_at, staleBefore)"),
  "stale recovery update is fenced by the selected updated_at value",
);
assert(
  queue.includes("buildVideoRequestClaimFilter(request, claimNow)"),
  "pending/retry claims recheck the selected row version and retry due time atomically",
);
assert(
  // The release is fenced by the row version and by the master the claim returned. It used to pass only the
  // timestamp, which made the filter assume the row was empty - the same assumption that discarded renders.
  queue.includes("buildProcessingVideoRequestLeaseFilter(request.id, claimUpdatedAt, claimVideoUrl)"),
  "pause-lock release cannot overwrite a request changed after the worker claim",
);
assert(
  // The lease starts from the master the claim returned, resolved by the same function the release uses.
  // Starting it at null made every post-render write demand a NULL the row never had.
  /let\s+leaseVideoUrl\s*:\s*string\s*\|\s*null\s*=\s*resolveClaimedLeaseVideoUrl\(claimed\[0\]\.video_url\)\s*;/.test(queue) &&
    queue.includes("buildProcessingVideoRequestLeaseFilter(request.id, claimUpdatedAt, claimVideoUrl)"),
  "the processing lease starts from the master the claimed row already holds, not from an empty row",
);
assert(
  queue.includes("pause-lock release lost ownership") && queue.includes("skipped += 1;"),
  "a superseded pause-lock release is skipped without failing or overwriting the newer owner",
);
const workerStart = queue.indexOf("export async function processTemplateVideoQueue");
const postClaimWorker = workerStart >= 0 ? queue.slice(workerStart) : "";
const hasRollingVideoLease =
  /let\s+leaseUpdatedAt\s*=\s*claimUpdatedAt\s*;/.test(postClaimWorker) &&
  /const\s+patchProcessingRequestWithLease\s*=\s*createSerializedLeaseMutation\s*\(\s*async/.test(postClaimWorker) &&
  /buildProcessingVideoRequestLeaseFilter\s*\(\s*request\.id\s*,\s*leaseUpdatedAt\s*,\s*leaseVideoUrl\s*\)/.test(postClaimWorker);
assert(hasRollingVideoLease, "post-claim writes use a rolling exact-row-version lease");
const hasLeaseFencedTransitions =
  /await\s+patchProcessingRequestWithLease\s*\(\s*\{\s*content_hash:\s*rendered\.contentHash\s*\}\s*\)/.test(postClaimWorker) &&
  /await\s+patchProcessingRequestWithLease\s*\(\s*\{\s*status:\s*["']completed["']\s*,/.test(postClaimWorker) &&
  /await\s+patchProcessingRequestWithLease\s*\(\s*\{\s*status:\s*terminalStatus\s*,/.test(postClaimWorker);
assert(hasLeaseFencedTransitions, "hash claim, completion and failure updates are fenced by the processing lease");
assert(
  /let\s+leaseVideoUrl\s*:\s*string\s*\|\s*null\s*=\s*resolveClaimedLeaseVideoUrl\(claimed\[0\]\.video_url\)/.test(postClaimWorker) &&
    queue.includes("&select=id,updated_at,video_url"),
  "the processing lease fence starts from the video_url the claimed row already holds, so a re-render of a used row is not abandoned at its first write",
);

const catalogRegistrationStart = queue.indexOf("async function registerGeneratedVideoOnSite");
const catalogRegistrationEnd = queue.indexOf("type MissingMediaSocialQueueRow", catalogRegistrationStart);
const catalogRegistration = queue.slice(catalogRegistrationStart, catalogRegistrationEnd).replace(/\s+/g, " ");
assert(
  catalogRegistration.includes("&select=id,published,updated_at,metadata&limit=1") &&
    catalogRegistration.includes('metadata.mediaState !== "purged"') &&
    catalogRegistration.includes("metadata.mediaPurgedFromPublished !== true") &&
    catalogRegistration.includes("buildUnpublishedVideoCatalogUpdateFilter(videoId, existingVideo?.updated_at)") &&
    catalogRegistration.includes('Prefer: "return=representation"') &&
    catalogRegistration.includes("if (!updatedVideoRows?.[0]?.id)"),
  "generated-video catalog recovery rechecks purged state and compare-and-sets the exact catalog row revision",
);
const normalizedPostClaimWorker = postClaimWorker.replace(/\s+/g, " ");
assert(
  normalizedPostClaimWorker.includes("await withLeaseHeartbeat((signal) => registerGeneratedVideoOnSite(request, rendered, {}, signal))") &&
    normalizedPostClaimWorker.includes("await withLeaseHeartbeat((signal) => registerGeneratedVideoOnSite( recoveredRequest, rendered, { recoverPurgedRecord: true }, signal, ))"),
  "normal and duplicate generated-video catalog registration run under the processing lease heartbeat",
);

assert(
  !postClaimWorker.includes("/rest/v1/video_generation_requests?id=eq.${encodeURIComponent(request.id)}"),
  "no post-claim ID-only PATCH can overwrite a newer worker",
);
assert(
  postClaimWorker.includes("error instanceof VideoRequestLeaseLostError"),
  "a worker that loses its lease is skipped without rewriting the newer owner",
);
assert(
  postClaimWorker.includes("withVideoRequestLeaseHeartbeat") &&
    postClaimWorker.includes("getVideoRequestLeaseHeartbeatIntervalMs(engineConfig().staleAfterMinutes)") &&
    /renew:\s*\(\)\s*=>\s*\{[^}]*lastHeartbeatRenewalAt\s*=\s*Date\.now\(\);[^}]*return\s+patchProcessingRequestWithLease\(\{\}\);/s.test(postClaimWorker),
  "long-running provider renders renew the exact processing lease before stale recovery can requeue them",
);
assert(
  claim.includes("updated_at=eq.") && claim.includes("next_retry_at=lte."),
  "video queue filters include optimistic row-version and retry-due predicates",
);

assert(
  queue.includes("recoverPendingVideoSocialQueueEnqueues(") &&
    queue.includes("content->>socialQueueEnqueueStatus=eq.pending") &&
    queue.includes("content->>socialQueueEnqueueStatus=eq.processing") &&
    queue.includes("resolveSocialPublishCutoff(process.env.SOCIAL_PUBLISH_AFTER)") &&
    (queue.match(/created_at=gte\.\$\{encodeURIComponent\(publishAfter\)\}/g) ?? []).length === 3 &&
    queue.includes("buildVideoSocialQueueRecoveryClaimFilter(request, staleBefore, publishAfter)") &&
    queue.includes("buildVideoSocialQueueRecoveryLeaseFilter("),
  "failed or interrupted social enqueue handoffs are retried under an exact-row-version lease",
);
const socialQueueHandoffContract =
  /let\s+socialQueueResult:\s*SocialQueueOutcome\s*;/.test(postClaimWorker) &&
  /socialQueueEnqueueStatus:\s*socialQueueResult\.status/.test(postClaimWorker) &&
  /catch\s*\(socialError\)[\s\S]*?socialQueueEnqueueStatus:\s*["']pending["'][\s\S]*?continue\s*;/.test(postClaimWorker);
assert(
  socialQueueHandoffContract,
  "video completion cannot hide a failed social queue handoff",
);
// The stronger rule that came out of the three-day invisible film: the approval is not written
// before the queue row exists. The marker persist holds the decision, and only the write after the
// queue attempt settles it.
const approvalWaitsForItsQueueRow =
  /holdApprovalForQueue\(request\.content,\s*approvalMarkerAt\)/.test(postClaimWorker) &&
  /settleApprovalAfterQueue\(/.test(postClaimWorker) &&
  postClaimWorker.indexOf("holdApprovalForQueue(request.content, approvalMarkerAt)") <
    postClaimWorker.indexOf("settleApprovalAfterQueue(");
assert(
  approvalWaitsForItsQueueRow,
  "an approval is held until the queue row that makes it publishable exists",
);
assert(
  claim.includes("video_url=eq.") &&
    claim.includes("created_at=eq.") &&
    claim.includes("content->>socialQueueEnqueueStatus=eq.processing"),
  "social queue recovery leases are fenced by the exact generated media URL and processing marker",
);

if (process.exitCode) {
  console.error("[video-queue-priority] Regression check failed.");
  process.exit(process.exitCode);
}
console.log("[video-queue-priority] All checks passed.");
