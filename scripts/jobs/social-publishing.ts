import { syncYoutubePublishedPostInsights } from "../../src/features/social/services/youtube-post-insights";
import { refreshYoutubePublicProfile } from "../../src/features/social/services/youtube-public-metrics";
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { YOUTUBE_UPLOADS_PER_QUOTA_DAY, YOUTUBE_PROVIDER_UPLOADS_PER_DAY, deferYoutubeLegToNextQuotaDay, youtubeQuotaDayStart, youtubeUploadsRemaining, youtubeUploadsUsedSince } from "../../src/features/social/services/youtube-quota-budget";
import { syncFacebookReelsInsights } from "../../src/features/social/services/facebook-reels-insights";
import { getFacebookPageProfile } from "../../src/features/social/integrations/facebook";
import { getEnabledSocialPlatforms } from "../../src/features/social/services/platform-availability";
import {
  AUTO_DELETE_SAFE_FAILED_AFTER_HOURS,
  AUTO_DELETE_SAFE_FAILED_BATCH_LIMIT,
  AUTO_DELETE_SAFE_FAILED_SCAN_LIMIT,
  selectAutoDeletableSafeFailedRows,
} from "../../src/features/social/services/social-queue-auto-deletion";
import { isKidsCatalogReconciliationEnabled } from "../../src/features/social/services/kids-social-catalog-reconciliation";
import { getFacebookProfileSyncFailureCount } from "../../src/features/social/services/social-insights-sync-status";
import { describePurgeLease, purgeLeaseBlocksGeneration, readPurgeLease } from "../../src/features/videos/services/video-purge-lease";
import { recoverPendingVideoSocialQueueEnqueues } from "./template-video-automation";
import {
  resolveNextVideoPublishAt,
  shouldRebalanceDueVideoRow,
  type VideoPublishScheduleRow,
} from "../../src/features/social/services/video-publishing-schedule";
import { loadVideoPublishSlots } from "../../src/features/social/services/video-publish-slots";
import {
  claimPendingSocialPublishItems,
  markVideoApprovalHolds,
  processSocialPublishItemAndRetireCache,
  retryPendingPublishedVideoCleanup,
  reconcilePublishedKidsVideoCatalog,
} from "../../src/features/social/services/social-publishing";

async function isVideoPurgeInProgress(): Promise<boolean> {
  try {
    const rows = await supabaseServerAdminRequest<Array<{ value: unknown; updated_at?: string; description?: string }>>(
      "/rest/v1/admin_settings?key=eq.video_purge_in_progress&select=value,updated_at,description&limit=1",
    );
    const lease = readPurgeLease(rows);
    if (lease.state !== "clear") console.log("[social-worker] " + describePurgeLease(lease));
    return purgeLeaseBlocksGeneration(lease);
  } catch (error) {
    console.error("[social-worker] Could not verify the video purge lock; failing closed:", error);
    return true;
  }
}

export async function reconcileKidsCatalogMetadata() {
  if (!isKidsCatalogReconciliationEnabled(process.env)) {
    return { enabled: false, scanned: 0, candidates: 0, synced: 0, pending: 0, held: 0, failed: 0, truncated: false };
  }
  if (await isVideoPurgeInProgress()) {
    return { enabled: true, scanned: 0, candidates: 0, synced: 0, pending: 0, held: 0, failed: 0, truncated: false, purgeLocked: true };
  }
  try {
    return await reconcilePublishedKidsVideoCatalog();
  } catch (error) {
    console.error("[social-worker] Kids catalog reconciliation unavailable:", error);
    return { enabled: true, scanned: 0, candidates: 0, synced: 0, pending: 0, held: 0, failed: 1, truncated: false };
  }
}

export async function syncSocialInsights() {
  let facebookProfileLookupFailed = false;
  const facebookProfile = await getFacebookPageProfile().catch((error: unknown) => {
    facebookProfileLookupFailed = true;
    console.error(
      "[social-worker] Facebook Page profile refresh unavailable:",
      error instanceof Error ? error.message : "Unknown Facebook profile error",
    );
    return null;
  });
  const facebookProfileSync = {
    configured: facebookProfile?.configured ?? false,
    stale: facebookProfile?.stale ?? true,
    syncedAt: facebookProfile?.syncedAt ?? null,
    hasLikesCount: facebookProfile?.likesCount !== null && facebookProfile?.likesCount !== undefined,
    hasFollowersCount: facebookProfile?.followersCount !== null && facebookProfile?.followersCount !== undefined,
    error: facebookProfile?.error ?? null,
  };
  console.log("[social-worker] Facebook Page profile sync:", JSON.stringify(facebookProfileSync));

  const facebookInsights = await syncFacebookReelsInsights(25).catch((error: unknown) => {
    console.error(
      "[social-worker] Facebook Reels insights sync unavailable:",
      error instanceof Error ? error.message : "Unknown Meta insights error",
    );
    return { configured: false, candidates: 0, fetched: 0, updated: 0, failed: 1 };
  });
  if (!facebookInsights.configured || facebookInsights.updated > 0 || facebookInsights.failed > 0) {
    console.log("[social-worker] Facebook Reels insights sync:", JSON.stringify(facebookInsights));
  }

  const insights = await syncYoutubePublishedPostInsights(100).catch((error: unknown) => {
    console.error(
      "[social-worker] YouTube public insights sync unavailable:",
      error instanceof Error ? error.message : "Unknown YouTube insights error",
    );
    return { configured: false, candidates: 0, fetched: 0, updated: 0, failed: 1 };
  });

  if (insights.updated > 0 || insights.failed > 0) {
    console.log("[social-worker] YouTube public post statistics synced:", JSON.stringify(insights));
  }

  // The channel profile row is refreshed on its own path: it used to live behind the
  // Data API and froze on 4 Dec while the Facebook row kept syncing.
  const youtubeProfile = await refreshYoutubePublicProfile().catch((error: unknown) => {
    console.error("[social-worker] YouTube profile refresh failed:", error instanceof Error ? error.message : error);
    return { subscribers: null, synced: false };
  });
  console.log("[social-worker] YouTube profile sync:", JSON.stringify(youtubeProfile));

  const facebookProfileFailed = getFacebookProfileSyncFailureCount({
    configured: facebookProfileSync.configured,
    stale: facebookProfileSync.stale,
    lookupFailed: facebookProfileLookupFailed,
  });
  return {
    facebookProfileSync,
    facebookInsights,
    youtubeInsights: insights,
    failed: facebookProfileFailed + Number(facebookInsights.failed ?? 0) + Number(insights.failed ?? 0),
  };
}

type DueVideoPublishQueueRow = VideoPublishScheduleRow & {
  id: string;
  updated_at: string | null;
  metadata: Record<string, unknown> | null;
};

function completedVideoPublishPlatforms(metadata: Record<string, unknown> | null): string[] {
  const results = metadata?.platformResults;
  if (!results || typeof results !== "object" || Array.isArray(results)) return [];
  return Object.entries(results as Record<string, unknown>)
    .filter(([platform, value]) => {
      if (!["youtube", "facebook_reels", "facebook", "tiktok"].includes(platform)) return false;
      if (!value || typeof value !== "object" || Array.isArray(value)) return false;
      const result = value as Record<string, unknown>;
      return result.ok === true && typeof result.remoteId === "string" && result.remoteId.trim().length > 0;
    })
    .map(([platform]) => platform);
}

async function rebalanceDueVideoPublishBacklog(): Promise<{ rescheduled: number; failed: number }> {
  const now = new Date();
  const cutoff = encodeURIComponent(new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000).toISOString());
  const rows = await supabaseServerAdminRequest<DueVideoPublishQueueRow[]>(
    "/rest/v1/social_publish_queue?content_type=like.*_video&status=in.(queued,partial,processing,published)&created_at=gte." +
      cutoff +
      "&select=id,status,target_platforms,scheduled_at,published_at,created_at,updated_at,metadata&order=created_at.asc,id.asc&limit=1000",
  );
  if ((rows ?? []).length >= 1000) {
    // The inventory may be truncated at the PostgREST page limit. Scheduling
    // against an incomplete set could double-book a platform slot.
    return { rescheduled: 0, failed: 1 };
  }
  const occupiedRows: DueVideoPublishQueueRow[] = (rows ?? []).map((row) => ({
    ...row,
    completed_platforms: completedVideoPublishPlatforms(row.metadata),
  }));
  const dueRows = occupiedRows.filter((row) =>
    (row.status === "queued" || row.status === "partial") &&
    shouldRebalanceDueVideoRow(row.scheduled_at, now) && Boolean(!row.scheduled_at || Date.parse(row.scheduled_at) <= now.getTime()) &&
    (row.target_platforms ?? []).some((platform) => !(row.completed_platforms ?? []).includes(platform)),
  );
  let rescheduled = 0;
  let failed = 0;
  // Read once, before the loop: the schedule is a table, and a rebalance pass that cannot read it
  // must fail loudly rather than move rows onto default times. Loaded only when there is work, so a
  // quiet tick costs nothing.
  const publishSlots = dueRows.length ? await loadVideoPublishSlots() : [];

  for (const row of dueRows) {
    const nextScheduledAt = resolveNextVideoPublishAt({
      now,
      rows: occupiedRows.filter((candidate) => candidate.id !== row.id),
      targetPlatforms: (row.target_platforms ?? []).filter((platform) => !(row.completed_platforms ?? []).includes(platform)),
      slots: publishSlots,
      minimumLeadMinutes: 15,
      searchDays: 60,
    });
    if (!nextScheduledAt) {
      failed += 1;
      continue;
    }
    const nextUpdatedAt = new Date().toISOString();
    const expectedVersion = row.updated_at
      ? "eq." + encodeURIComponent(row.updated_at)
      : "is.null";
    const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
      "/rest/v1/social_publish_queue?id=eq." + encodeURIComponent(row.id) +
        "&status=eq." + encodeURIComponent(row.status) +
        "&updated_at=" + expectedVersion,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ scheduled_at: nextScheduledAt, updated_at: nextUpdatedAt }),
      },
    );
    if (!updated?.[0]?.id) {
      // A different worker may have claimed or edited this row. Do not claim
      // any more due video rows until the next poll has reconciled that race.
      failed += 1;
      continue;
    }
    const replacement = { ...row, scheduled_at: nextScheduledAt, updated_at: nextUpdatedAt };
    const index = occupiedRows.findIndex((candidate) => candidate.id === row.id);
    if (index >= 0) occupiedRows[index] = replacement;
    rescheduled += 1;
  }
  return { rescheduled, failed };
}


/**
 * Moves failed queue rows that have been stuck for a day into a dead-letter state, so
 * nothing sits in the live queue forever and nothing unpublished is ever destroyed
 * (owner 47278369, 47290609).
 *
 * This used to delete them. On 2026-12-13 that nearly cost a real video: a row that had
 * never been attempted - no attempts, no platform results, a video that existed only in
 * that row's content_id - was one cutoff away from being erased, and the row it belonged
 * to was the only record that the video had been made. Unpublished work is not stale
 * state; it is work that has not happened yet.
 *
 * The policy for what is eligible is unchanged (the same one the owner's button uses:
 * anything partial, successful, ambiguous or missing platform data stays). What changed is
 * the outcome: the row keeps its record and its metadata, gets status "dead_letter" and a
 * deadLetteredAt marker, and is out of the claim path because the publisher only claims
 * queued and partial rows. Deletion now applies only to rows that actually published.
 */
export async function deadLetterSafeFailedQueueRows(now = new Date()) {
  const cutoffIso = new Date(now.getTime() - AUTO_DELETE_SAFE_FAILED_AFTER_HOURS * 60 * 60 * 1000).toISOString();
  let rows: Array<{
    id: string;
    title: string | null;
    status: string;
    target_platforms: string[] | null;
    metadata: Record<string, unknown> | null;
    updated_at: string | null;
  }> = [];
  try {
    rows = (await supabaseServerAdminRequest(
      "/rest/v1/social_publish_queue?status=eq.failed&updated_at=lt." + encodeURIComponent(cutoffIso) +
        "&select=id,title,status,target_platforms,metadata,updated_at&order=updated_at.asc&limit=" + AUTO_DELETE_SAFE_FAILED_SCAN_LIMIT,
    )) ?? [];
  } catch (error) {
    console.error("[social-worker] Could not read failed queue rows for automatic deletion:", error);
    return { scanned: 0, selected: 0, deleted: 0, stale: 0, uncertain: 0, failed: true };
  }

  const selected = selectAutoDeletableSafeFailedRows(rows, { now, limit: AUTO_DELETE_SAFE_FAILED_BATCH_LIMIT });
  let deleted = 0;
  let stale = 0;
  let uncertain = 0;
  for (const row of selected) {
    const expectedUpdatedAt = row.updated_at?.trim();
    if (!expectedUpdatedAt) {
      stale += 1;
      continue;
    }
    try {
      const marked = await supabaseServerAdminRequest<Array<{ id: string }>>(
        "/rest/v1/social_publish_queue?id=eq." + encodeURIComponent(row.id) +
          "&status=eq.failed&updated_at=eq." + encodeURIComponent(expectedUpdatedAt) + "&select=id",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({
            status: "dead_letter",
            updated_at: new Date(now).toISOString(),
            metadata: {
              ...(row.metadata ?? {}),
              deadLetteredAt: new Date(now).toISOString(),
              deadLetterReason: "failed_without_publishing",
              deadLetterNote:
                "Moved out of the live queue, never deleted: an unpublished row is the only record that this work exists.",
            },
          }),
        },
      );
      if (Array.isArray(marked) && marked.some((entry) => entry.id === row.id)) deleted += 1;
      else stale += 1;
    } catch (error) {
      uncertain += 1;
      console.error("[social-worker] Dead-lettering a safe failed row is uncertain:", row.id, error);
    }
  }

  if (deleted > 0) {
    try {
      await supabaseServerAdminRequest("/rest/v1/admin_audit_events", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          action: "social.queue.dead_letter_failed",
          resource_type: "social_publish_queue",
          outcome: "success",
          request_id: crypto.randomUUID(),
          metadata: {
            scanned: rows.length,
            selected: selected.length,
            deleted,
            stale,
            uncertain,
            olderThanHours: AUTO_DELETE_SAFE_FAILED_AFTER_HOURS,
            source: "social-worker",
          },
        }),
      });
    } catch (error) {
      console.error("[social-worker] Automatic deletion audit event failed:", error);
    }
  }

  return { scanned: rows.length, selected: selected.length, deleted, stale, uncertain, failed: false };
}

/**
 * The video rows that are past due and still queued.
 *
 * The verdict belongs here rather than in the background runner, because this module owns the queue:
 * the runner is not allowed to read social rows at all (verify-scheduler enforces it), and a pass that
 * ends green while a row sits past due is the shape that let the queue stall for hours on 2026-12-18.
 * The publisher took the rows, held them, and reported approvalBlocked:2 with no verdict anywhere.
 */
export async function listOverdueVideoQueueRows(graceMinutes = 90): Promise<Array<{
  id: string;
  title: string | null;
  scheduledAt: string | null;
  status: string;
  reason: string;
  /**
   * The row is waiting for a decision, not stalled. `approvalBlocked` is what the approval hold
   * writes, and a row carrying it is held on purpose: it must be counted and reported, and it must
   * not be reported as a stall. On 2026-12-20 a deliberate recitation hold looked identical to a
   * dead row, so the drain failed every pass for three and a half hours while nothing was wrong
   * with the queue itself.
   */
  held: boolean;
  /** The row says why it is waiting. A row that does not is an unexplained stall. */
  reasonRecorded: boolean;
}>> {
  const rows = await supabaseServerAdminRequest<Array<{
    id: string;
    title: string | null;
    scheduled_at: string | null;
    status: string;
    error_message: string | null;
    metadata: Record<string, unknown> | null;
  }>>(
    "/rest/v1/social_publish_queue?content_type=like.*_video&status=in.(queued,partial)" +
      "&scheduled_at=lte." + encodeURIComponent(new Date(Date.now() - graceMinutes * 60_000).toISOString()) +
      "&select=id,title,scheduled_at,status,error_message,metadata&order=scheduled_at.asc&limit=20",
  );
  return (rows ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    scheduledAt: row.scheduled_at,
    status: row.status,
    reason: row.error_message?.trim() || "no reason recorded on the row",
    held: Boolean(row.metadata && (row.metadata as Record<string, unknown>).approvalBlocked),
    reasonRecorded: Boolean(row.error_message?.trim()),
  }));
}

/**
 * The three states a past-due queue row can be in, told apart.
 *
 * On 2026-12-20 a deliberate recitation hold and a dead row were the same thing to the drain, so
 * the pass failed for three and a half hours while nothing was wrong with the queue. A hold is not
 * a stall: it is a row waiting for a decision, and it must be counted and reported rather than
 * either failing the pass or disappearing from it. Silencing it would be worse than the failure,
 * because a hold nobody can see is a hold that never gets released.
 */
export type OverdueRowState = "stall" | "explained" | "held";

export function overdueRowState(row: { held?: boolean; reasonRecorded?: boolean }): OverdueRowState {
  if (row.held) return "held";
  return row.reasonRecorded ? "explained" : "stall";
}

export function partitionOverdueQueueRows<T extends { held?: boolean; reasonRecorded?: boolean }>(
  rows: readonly T[],
): { stalls: T[]; explained: T[]; held: T[] } {
  const stalls: T[] = [];
  const explained: T[] = [];
  const held: T[] = [];
  for (const row of rows) {
    const state = overdueRowState(row);
    if (state === "held") held.push(row);
    else if (state === "explained") explained.push(row);
    else stalls.push(row);
  }
  return { stalls, explained, held };
}

/**
 * Keep YouTube inside its daily quota by deferring, not by failing.
 *
 * An upload is 1,600 units against 10,000 a day, so nine films cannot fit whatever the queue does with
 * them. When the day's budget is spent, every row that still wants YouTube moves to the next quota day
 * with its reason on it. A film deferred a day is invisible; a film that dies on a quota error at its
 * slot is what the owner sees.
 */
async function enforceYoutubeUploadQuota(): Promise<void> {
  const dayStart = youtubeQuotaDayStart(new Date());
  const used = await youtubeUploadsUsedSince(dayStart);
  if (youtubeUploadsRemaining({ used }) > 0) return;
  const nextDayStart = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
  const moved = await deferYoutubeLegToNextQuotaDay({
    nextDayStart,
    reason:
      `our cap of ${YOUTUBE_UPLOADS_PER_QUOTA_DAY} uploads a day is spent (${used} uploaded since the Pacific midnight); ` +
      `the YouTube leg moves to the next quota day while the film's other platforms publish now. ` +
      `The provider allows ${YOUTUBE_PROVIDER_UPLOADS_PER_DAY} uploads a day, so this is our choice, not its limit`,
  });
  if (moved > 0) {
    console.log(`[social-worker] YouTube quota cap: ${used} uploads spent today, ${moved} row(s) deferred to ${nextDayStart.toISOString()}.`);
  }
}

export async function processSocialPublishQueue(limit = 10) {
  if (await isVideoPurgeInProgress()) {
    console.log("[social-worker] Video purge lock is active; no social queue item will be claimed.");
    return { processed: 0, succeeded: 0, deferred: 0, authBlocked: 0, approvalBlocked: 0, failed: 0, purgeLocked: true };
  }
  // The quota cap is checked before anything is claimed, so a row is never half-published into a
  // budget that cannot pay for it.
  try {
    await enforceYoutubeUploadQuota();
  } catch (error) {
    console.error("[social-worker] Could not apply the YouTube quota cap; continuing:", error);
  }
  // Stuck failed rows that are provably safe to delete are cleared automatically.
  const deadLettering = await deadLetterSafeFailedQueueRows();
  if (deadLettering.deleted > 0 || deadLettering.uncertain > 0 || deadLettering.failed) {
    console.log("[social-worker] Failed rows moved to dead letter:", JSON.stringify(deadLettering));
  }
  // A completed render can outlive the generation toggle. Recover its durable
  // social handoff here as well as in the video worker so the separate social
  // workflow can finish it while new video generation is paused.
  try {
    const handoffRecovery = await recoverPendingVideoSocialQueueEnqueues(Math.max(1, Math.min(10, limit)));
    if (handoffRecovery.recovered > 0 || handoffRecovery.deferred > 0) {
      console.log("[social-worker] Video social handoff recovery:", JSON.stringify(handoffRecovery));
    }
  } catch (error) {
    console.error("[social-worker] Video social handoff recovery is unavailable; continuing existing queue processing:", error);
  }
  // Say why a video row is being skipped for approval before anything is claimed, so a slot that does not
  // publish leaves a reason in the queue history instead of looking like a row that never ran.
  try {
    const approvalHolds = await markVideoApprovalHolds(Math.max(1, Math.min(5, limit)));
    if (approvalHolds.held > 0) {
      console.log("[social-worker] Video rows held for approval:", JSON.stringify(approvalHolds));
    }
  } catch (error) {
    console.error("[social-worker] Approval-hold pass failed; queue processing continues:", error);
  }
  // Re-slot old due video rows before claiming them. This prevents historical
  // null/past-due rows from bypassing the new per-platform Cairo cadence.
  try {
    const backlogSchedule = await rebalanceDueVideoPublishBacklog();
    if (backlogSchedule.rescheduled > 0 || backlogSchedule.failed > 0) {
      console.log("[social-worker] Video publishing backlog schedule:", JSON.stringify(backlogSchedule));
    }
    if (backlogSchedule.failed > 0) {
      return { processed: 0, succeeded: 0, deferred: 0, authBlocked: 0, approvalBlocked: 0, failed: backlogSchedule.failed, backlogScheduleBlocked: true };
    }
  } catch (error) {
    console.error("[social-worker] Could not safely schedule the video backlog; no queue rows will be claimed:", error);
    return { processed: 0, succeeded: 0, deferred: 0, authBlocked: 0, approvalBlocked: 0, failed: 1, backlogScheduleBlocked: true };
  }
  // Reconcile deferred staging-cleanup metadata for posts already confirmed
  // on every target. The 48-hour retention worker removes only the redundant
  // Supabase staging copy; the public Cloudinary playback master is never deleted.
  const retentionMarkers = await retryPendingPublishedVideoCleanup(Math.max(25, Math.min(100, limit * 2)));
  if (retentionMarkers.attempted > 0) {
    console.log("[social-worker] Published video staging-retention markers refreshed:", JSON.stringify(retentionMarkers));
  }
  const enabledPlatforms = getEnabledSocialPlatforms(process.env);
  const items = enabledPlatforms.length > 0
    ? await claimPendingSocialPublishItems(limit, enabledPlatforms)
    : [];
  let succeeded = 0;
  let deferred = 0;
  let authBlocked = 0;
  let approvalBlocked = 0;
  let failed = 0;

  for (const item of items) {
    const outcome = await processSocialPublishItemAndRetireCache(item, { alreadyClaimed: true, enabledPlatforms });
    if (outcome === "published") succeeded += 1;
    else if (outcome === "deferred") deferred += 1;
    else if (outcome === "auth_blocked") authBlocked += 1;
    else if (outcome === "approval_blocked") approvalBlocked += 1;
    else failed += 1;
  }

  return { processed: items.length, succeeded, deferred, authBlocked, approvalBlocked, failed, enabledPlatforms };
}
