import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildSocialImage, socialImagePublicId } from "./social-image";
import { buildStoryFromPublishedPostPayload, createStoryAutomationKey } from "../../src/features/social/services/written-content";
import { cairoDayKey } from "../../src/features/social/services/quran-day-uniqueness";
import { syncYoutubePublishedPostInsights } from "../../src/features/social/services/youtube-post-insights";
import { refreshYoutubePublicProfile } from "../../src/features/social/services/youtube-public-metrics";
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { YOUTUBE_UPLOADS_PER_QUOTA_DAY, YOUTUBE_PROVIDER_UPLOADS_PER_DAY, countsTowardSlotsAhead, deferYoutubeLegToNextQuotaDay, uploadQuotaPlan, youtubeQuotaDayStart, youtubeUploadsUsedSince } from "../../src/features/social/services/youtube-quota-budget";
import { syncFacebookReelsInsights } from "../../src/features/social/services/facebook-reels-insights";
import { getFacebookPageProfile } from "../../src/features/social/integrations/facebook";
import { getEnabledSocialPlatforms } from "../../src/features/social/services/platform-availability";
import { videoCatalogVerdictIsStale } from "../../src/features/social/services/video-catalog-verdict";
import {
  AUTO_DELETE_SAFE_FAILED_AFTER_HOURS,
  AUTO_DELETE_SAFE_FAILED_BATCH_LIMIT,
  AUTO_DELETE_SAFE_FAILED_SCAN_LIMIT,
  selectAutoDeletableSafeFailedRows,
} from "../../src/features/social/services/social-queue-auto-deletion";
import { isKidsCatalogReconciliationEnabled } from "../../src/features/social/services/kids-social-catalog-reconciliation";
import { getFacebookProfileSyncFailureCount } from "../../src/features/social/services/social-insights-sync-status";
import { describePurgeLease, purgeLeaseBlocksGeneration, readPurgeLease } from "../../src/features/videos/services/video-purge-lease";
import { platformsPublishedWithoutId, publishedPlatforms } from "../../src/features/videos/services/film-publish-guard";
import { recoverPendingVideoSocialQueueEnqueues } from "./template-video-automation";
import {
  resolveNextVideoPublishAt,
  shouldRebalanceDueVideoRow,
  type VideoPublishScheduleRow,
} from "../../src/features/social/services/video-publishing-schedule";
import { loadVideoPublishSlots } from "../../src/features/social/services/video-publish-slots";
import {
  markClayVerseGateHolds,
  claimPendingSocialPublishItems,
  describeSkippedClaimForNoPlatform,
  describeSocialClaimRejections,
  markVideoApprovalHolds,
  processSocialPublishItemAndRetireCache,
  recordSocialClaimRejections,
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

function completedVideoPublishPlatforms(
  metadata: Record<string, unknown> | null,
  queueRowId?: string | null,
): string[] {
  const row = { id: queueRowId ?? null, metadata };
  // A platform recorded as published without a remote id is still published.
  //
  // Requiring the id as well as ok === true is what made a successful upload invisible to the next
  // pass, which then uploaded the same film again: Layl episode 4 went to YouTube on three
  // consecutive days from one queue row that way. The refusal is reported per row so the missing id
  // stays visible, and it is never repaired by publishing a second time.
  for (const platform of platformsPublishedWithoutId(row)) {
    console.log(
      `[social-worker] ${queueRowId ?? "queue row"}: ${platform} is recorded published without a remote id; ` +
        "it counts as published and is not uploaded again.",
    );
  }
  return publishedPlatforms(row);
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
    completed_platforms: completedVideoPublishPlatforms(row.metadata, row.id),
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
  approvalBlocked: boolean;
  claimRejectedState: string | null;
  defect: string | null;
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
    // The reason is reported as the row carries it, empty when it carries none: whether a row has a
    // reason of its own is what separates a stall from a row that is explained, so the caller must
    // not receive a sentence this function invented.
    reason: row.error_message?.trim() ?? "",
    approvalBlocked: row.metadata?.approvalBlocked === true,
    // The claim's own record of the rejection, so the pass can tell a row waiting on a person from a row
    // blocked by a defect without re-reading the row or guessing from the sentence.
    claimRejectedState: typeof row.metadata?.claimRejectedState === "string" ? row.metadata.claimRejectedState : null,
    defect: typeof row.metadata?.claimRejectedDefect === "string" && row.metadata.claimRejectedDefect.trim()
      ? row.metadata.claimRejectedDefect.trim()
      : null,
  }));
}

/**
 * Keep YouTube inside its daily quota by deferring, not by failing.
 *
 * An upload is 1,600 units against 10,000 a day, so nine films cannot fit whatever the queue does with
 * them. When the day's budget is spent, every row that still wants YouTube moves to the next quota day
 * with its reason on it. A film deferred a day is invisible; a film that dies on a quota error at its
 * slot is what the owner sees.
 */
/**
 * How many YouTube legs are due inside the current quota window but have not arrived yet.
 *
 * These are the uploads the schedule has promised, and they are counted before the backlog is allowed
 * to spend anything. A row counts when it targets YouTube, is still waiting its turn, has not already
 * uploaded, and its time is after now and before the window closes.
 */
async function countYoutubeLegsDueInsideWindow(now: Date, windowEndsAt: Date): Promise<number> {
  const rows = await supabaseServerAdminRequest<Array<{ id: string; scheduled_at: string | null; metadata: unknown }>>(
    "/rest/v1/social_publish_queue?status=in.(queued,partial)&target_platforms=cs.{youtube}" +
      // The window is read inclusively and the strictness lives in countsTowardSlotsAhead, because a
      // deferred leg sits exactly ON windowEndsAt and an exclusive upper bound hid the very uploads
      // the reservation exists to protect.
      "&scheduled_at=gt." + encodeURIComponent(now.toISOString()) +
      "&scheduled_at=lte." + encodeURIComponent(windowEndsAt.toISOString()) +
      "&select=id,scheduled_at,metadata&limit=200",
  );
  return (rows ?? []).filter((row) => {
    const metadata = row.metadata && typeof row.metadata === "object" ? (row.metadata as Record<string, unknown>) : {};
    const results = metadata.platformResults && typeof metadata.platformResults === "object"
      ? (metadata.platformResults as Record<string, unknown>)
      : {};
    const youtube = results.youtube && typeof results.youtube === "object" ? (results.youtube as Record<string, unknown>) : {};
    if (youtube.ok === true) return false;
    return countsTowardSlotsAhead({ scheduled_at: row.scheduled_at, metadata: row.metadata }, now, windowEndsAt);
  }).length;
}

async function enforceYoutubeUploadQuota(): Promise<void> {
  const dayStart = youtubeQuotaDayStart(new Date());
  const used = await youtubeUploadsUsedSince(dayStart);
  // The slots that have not arrived yet come first. A catch-up pass used to spend the whole budget on
  // whatever was due, and the slot the schedule had named - the one the owner waits for - was deferred
  // to the next quota day by an evening pass. The cap does not move; the order it is spent in does.
  const now = new Date();
  const nextDayStart = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
  let slotsStillAhead = 0;
  try {
    slotsStillAhead = await countYoutubeLegsDueInsideWindow(now, nextDayStart);
  } catch (error) {
    console.error(
      "[social-worker] Could not count the slots still ahead, so the quota cap will not defer anything this pass:",
      error instanceof Error ? error.message : error,
    );
    return;
  }
  const plan = uploadQuotaPlan({ used, slotsStillAhead });
  // Runs every pass, not only when the cap is spent: the reservation has to be made before the backlog
  // spends, or there is nothing left to reserve. With nothing to defer it costs one query and no writes.
  //
  // There used to be an early return here comparing the backlog budget to the cap. That comparison could
  // only be true when no slot was ahead - backlogBudget is remaining minus slots, so it never reaches the
  // cap while any slot is still to come - which is never on a day with a film due. So the guard never
  // fired, the deferral ran every pass, and on 1 January seven film legs were pushed to the next quota
  // day with 0 of 5 uploads spent. The decision is not this function's to make: it needs the number of
  // backlog rows, and only deferYoutubeLegToNextQuotaDay reads them. When the budget covers the backlog
  // it keeps every row and writes nothing, which is what "no deferral" means.
  const deferred = await deferYoutubeLegToNextQuotaDay({
    nextDayStart,
    now,
    keepBacklogAtMost: plan.backlogBudget,
    reason:
      `our cap of ${YOUTUBE_UPLOADS_PER_QUOTA_DAY} uploads a day leaves ${plan.backlogBudget} for the backlog once ` +
      `${plan.reservedForSlots} slot(s) still to come are reserved (${used} uploaded since the Pacific midnight); ` +
      `the YouTube leg moves to the next quota day while the film's other platforms publish now. ` +
      `The provider allows ${YOUTUBE_PROVIDER_UPLOADS_PER_DAY} uploads a day, so this is our choice, not its limit`,
  });
  if (deferred.moved > 0 || deferred.keptForSlots > 0 || deferred.skippedPublished > 0) {
    console.log(
      `[social-worker] YouTube quota cap: ${used} uploads spent today, ${deferred.moved} backlog row(s) deferred to ${nextDayStart.toISOString()}, ${deferred.keptForSlots} slot(s) still to come left alone, ${deferred.skippedPublished} row(s) already published to YouTube left alone.`,
    );
  }
}

/**
 * Record what this run published, for the step that bumps the cache.
 *
 * The cache step in publish-social.yml reads /tmp/published-items.json and bumps both cache versions
 * only when that list is non-empty. The site publisher writes it; the social worker did not, and the
 * cache step ran BEFORE the social queue step anyway - so a run that published a film printed
 * "[refresh] nothing published; cache left alone" and D1's version stayed at 20 December while
 * Supabase's moved one second after the 08:02 publish on 22 December. Two days of films behind a
 * cache key that never changed.
 *
 * The list is merged, not replaced: the site publisher's items are in the same file and the bump is
 * owed for both. A row is recorded by table and id, which is the shape refresh-published-pages.mjs
 * reads. Nothing here fails a publish: an unwritable file is a lost bump, not a rolled-back film.
 */
export function recordPublishedItems(items: ReadonlyArray<{ id: string }>, path = process.env.PUBLISHED_ITEMS ?? "/tmp/published-items.json"): number {
  if (items.length === 0) return 0;
  let existing: Array<{ table: string; id: string }> = [];
  try {
    if (existsSync(path)) {
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      if (Array.isArray(parsed)) existing = parsed.filter((entry): entry is { table: string; id: string } => Boolean(entry) && typeof entry === "object");
    }
  } catch {
    existing = [];
  }
  const seen = new Set(existing.map((entry) => entry.table + ":" + entry.id));
  const added = items
    .filter((item) => item.id)
    .map((item) => ({ table: "social_publish_queue", id: item.id }))
    .filter((entry) => !seen.has(entry.table + ":" + entry.id));
  if (added.length === 0) return 0;
  try {
    writeFileSync(path, JSON.stringify([...existing, ...added], null, 2) + "\n");
  } catch (error) {
    console.error("[social-worker] Could not record what published for the cache step:", error instanceof Error ? error.message : error);
    return 0;
  }
  return added.length;
}

/**
 * The day's story, made here when the writer has not made one.
 *
 * A story that depends on the generator is a story that stops the day the generator stops - and the
 * generator has not completed a run since 2026-12-24, which is exactly how the Page went twelve days
 * without a post. So the publisher prepares the day's story itself, from the most recent written post
 * that actually published: same words, its own 9:16 card, its own upload (Meta refuses a photo that
 * has already been published as a post). If the generator did run and already queued today's story,
 * this does nothing - the first row of the day wins, whichever side made it.
 *
 * Never fatal: a story that cannot be prepared is a line in the log, and the queue publishes what it
 * has.
 */
export async function ensureDailyStory(now = new Date()): Promise<{ created: boolean; reason?: string; id?: string }> {
  if (process.env.SOCIAL_STORY_ENABLED?.trim().toLowerCase() === "false") return { created: false, reason: "disabled" };
  const today = cairoDayKey(now);
  if (!today) return { created: false, reason: "bad-clock" };
  const latestStory = await supabaseServerAdminRequest<Array<{ id: string; created_at: string }>>(
    "/rest/v1/social_publish_queue?content_type=eq.story_post&select=id,created_at&order=created_at.desc&limit=1",
  );
  if (Array.isArray(latestStory) && latestStory[0] && cairoDayKey(latestStory[0].created_at) === today) {
    return { created: false, reason: "already-today" };
  }
  const posts = await supabaseServerAdminRequest<Array<{
    id: string;
    content_id: string | null;
    title: string | null;
    body: string | null;
    published_at: string | null;
    metadata: Record<string, unknown> | null;
  }>>(
    "/rest/v1/social_publish_queue?content_type=eq.written_post&status=in.(published,partial)&published_at=not.is.null" +
      "&select=id,content_id,title,body,published_at,metadata&order=published_at.desc&limit=10",
  );
  const post = (posts ?? []).find((row) => {
    const metadata = row.metadata ?? {};
    const results = metadata.platformResults;
    const facebook = results && typeof results === "object" && !Array.isArray(results)
      ? (results as Record<string, unknown>).facebook as { ok?: unknown; remoteId?: unknown } | undefined
      : undefined;
    const delivered = Boolean(facebook && facebook.ok === true && typeof facebook.remoteId === "string" && facebook.remoteId);
    return delivered && typeof row.body === "string" && row.body.trim().length > 40 && Boolean(row.title);
  });
  if (!post) return { created: false, reason: "no-published-post" };
  const metadata = post.metadata ?? {};
  const source = metadata.source && typeof metadata.source === "object" && !Array.isArray(metadata.source)
    ? metadata.source as Record<string, unknown>
    : {};
  const publicPath = typeof metadata.publicPath === "string" ? metadata.publicPath : "";
  const automationKey = createStoryAutomationKey(String(source.type ?? "post"), String(source.id ?? post.id));
  const payload = buildStoryFromPublishedPostPayload({
    sourceRowId: post.id,
    contentId: post.content_id,
    title: String(post.title ?? ""),
    body: String(post.body ?? ""),
    publicPath,
    source,
    automationKey,
    now: now.toISOString(),
    targetPlatforms: ["facebook"],
  });
  const image = await buildSocialImage({
    title: payload.title,
    body: payload.body,
    kind: typeof source.type === "string" ? source.type : null,
    // No kicker: the post's own category label was not stored on the row, and inventing one on the
    // card would be a label nobody wrote.
    kicker: null,
    // The post's own reference, so a verse label on the story card is checked against the row the
    // passage came from rather than trusted.
    reference: typeof source.reference === "string" ? source.reference : null,
    // The day is in the seed: the same post used on a second day is a different card, so two stories
    // in a row are never the same picture.
    seed: post.id + ":" + today,
    format: "story",
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
    outDir: path.join(tmpdir(), "zikr-social-story"),
    publicId: socialImagePublicId("story-v1:daily:" + today, "story"),
  });
  const row = {
    ...payload,
    image_url: image.secureUrl,
    metadata: {
      ...payload.metadata,
      image: {
        url: image.secureUrl,
        publicId: image.publicId,
        format: image.format,
        width: image.width,
        height: image.height,
        bytes: image.bytes,
        plate: image.plate,
        drawnAt: now.toISOString(),
      },
    },
  };
  const saved = await supabaseServerAdminRequest<Array<{ id: string }>>("/rest/v1/social_publish_queue", {
    method: "POST",
    headers: { "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify(row),
  });
  return { created: true, id: Array.isArray(saved) ? saved[0]?.id : undefined };
}

/**
 * A pause between photo and story calls.
 *
 * A page that publishes its whole queue in the same second is a page that gets throttled, and a
 * throttled call is a post that did not go out. The run is already bounded at five rows by the
 * workflow contract; this spaces those five so the calls are seconds apart rather than simultaneous.
 * Films are untouched - they go through their own upload path with its own pacing.
 */
const FACEBOOK_POST_SPACING_MS = Math.max(
  0,
  Math.min(60_000, Math.round(Number(process.env.FACEBOOK_PUBLISH_SPACING_SECONDS ?? 6) * 1000) || 0),
);

async function pauseBetweenFacebookPosts(item: { content_type?: string | null }): Promise<void> {
  const type = String(item.content_type ?? "").trim().toLowerCase();
  if (type !== "written_post" && type !== "story_post") return;
  if (FACEBOOK_POST_SPACING_MS <= 0) return;
  await new Promise((resolve) => setTimeout(resolve, FACEBOOK_POST_SPACING_MS));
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
    // Loud on purpose, and a warning a person reading the run can see. This cap is what stops a day's
    // YouTube allowance being spent on a backlog, and it used to fail with a worker-line "continuing"
    // while uploads went out uncapped - a cap that fails open quietly is worse than no cap, because
    // everyone believes they have one.
    console.error(
      "::warning::The YouTube daily upload cap could NOT be applied, so YouTube uploads from this tick are UNCAPPED: " +
        (error instanceof Error ? error.message : String(error)),
    );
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
  // Early warning for clay rows: the check that counts runs per row at publish time, in
  // processSocialPublishItemAndRetireCache, so a failure here cannot let an unchecked film through.
  try {
    const verseHolds = await markClayVerseGateHolds(Math.max(1, Math.min(5, limit)));
    if (verseHolds.held > 0) {
      console.log("[social-worker] Clay rows held by the verse gate:", JSON.stringify(verseHolds));
    }
  } catch (error) {
    console.error("[social-worker] Verse-gate sweep failed; publish-time checks still apply:", error);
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
  // A row blocked by the video catalog gate is not claimed, so nothing tries it and nothing errors:
  // on 2026-12-21 three finished films sat in exactly that state and no run could say so. One line per
  // tick, with the reason and whether the verdict predates the running gate, so a dead row is countable.
  try {
    const blockedRows = await supabaseServerAdminRequest<Array<{ id: string; metadata: Record<string, unknown> | null }>>(
      "/rest/v1/social_publish_queue?metadata->>videoCatalogApprovalBlocked=eq.true&status=in.(queued,failed,partial)&select=id,metadata&limit=200",
    );
    if (blockedRows.length > 0) {
      const reasons = new Map<string, number>();
      for (const row of blockedRows) {
        const recorded = typeof row.metadata?.videoCatalogApprovalReason === "string" && row.metadata.videoCatalogApprovalReason.trim()
          ? row.metadata.videoCatalogApprovalReason.trim()
          : "no reason recorded";
        const label = recorded + (videoCatalogVerdictIsStale(row.metadata) ? " [stale verdict: will be re-judged]" : "");
        reasons.set(label, (reasons.get(label) ?? 0) + 1);
      }
      console.log(
        "[social-worker] Rows blocked by the video catalog gate: " + blockedRows.length,
        JSON.stringify([...reasons].map(([reason, count]) => ({ count, reason }))),
      );
    }
  } catch (error) {
    // The count failing is not the same fact as the count being zero, and until 22 December the two
    // looked identical from the run page: one printed nothing, the other printed nothing and left a
    // line in a log nobody opens. The annotation is what makes "no line" mean "zero rows blocked".
    const detail = error instanceof Error ? error.message : String(error);
    console.error("[social-worker] Could not count rows blocked by the video catalog gate:", error);
    console.log(
      "::warning::[social-worker] Could not count rows blocked by the video catalog gate, so this run cannot say whether any are blocked: " +
        detail.slice(0, 300),
    );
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
  // Before the claim, so the story this prepares can publish in this same run.
  if (enabledPlatforms.includes("facebook")) {
    try {
      const story = await ensureDailyStory();
      if (story.created) console.log("[social-worker] the day's story was queued:", story.id ?? "(id not returned)");
      else if (story.reason !== "already-today") console.log("[social-worker] no story was prepared today:", story.reason);
    } catch (error) {
      console.error(
        "::warning::[social-worker] the day's story could not be prepared; the queue continues without it: " +
          (error instanceof Error ? error.message : String(error)),
      );
    }
  }
  // One line per row the selection passes over, with the reason. A due row that is not claimed is
  // the case that went unexplained on 2026-12-22: the worker's own overdue alarm named row 5e1e2445
  // in the same run in which the claim took nothing, and no field, log or audit said why. The
  // reasons come from the selection itself, so they cannot drift from the decision they describe.
  // Every rejection is also an annotation. The plain line above only ever existed in the step log, and
  // on 2026-12-22 that log answered 403 to the lane that needed it: two due rows sat unclaimed all
  // evening and the reason was written down somewhere nobody could read. An annotation comes back from
  // the public API with no token, which is the difference between a written reason and a findable one.
  const rejections: Array<{ id: string; reason: string; detail?: string }> = [];
  let items: Awaited<ReturnType<typeof claimPendingSocialPublishItems>> = [];
  if (enabledPlatforms.length === 0) {
    console.log(describeSkippedClaimForNoPlatform());
  } else {
    items = await claimPendingSocialPublishItems(limit, enabledPlatforms, (entry) => {
      rejections.push(entry);
      console.log(
        "::warning::[social-worker] not claimed: " + entry.id + " reason " + entry.reason
        + (entry.detail ? " (" + entry.detail + ")" : ""),
      );
    });
  }
  const rejectionSummary = describeSocialClaimRejections(items.length, rejections);
  if (rejectionSummary) console.log(rejectionSummary);
  // The reason also goes onto the row. The log line and the annotation both live on the run, and the
  // row is what the next tick, the operator and the overdue guard read: on 2026-12-22 a row passed over
  // for video_not_approved left the row saying nothing, so the guard failed the tick and the queue
  // could not say why it had not published. Only reasons that are facts about the row are written; a
  // run-budget or operational reason stays off the row so the guard keeps failing while it cannot
  // publish. Nothing here approves, publishes, defers or re-slots a row.
  if (rejections.length > 0) {
    const recordedRejections = await recordSocialClaimRejections(rejections);
    if (recordedRejections.attempted > 0 || recordedRejections.unrecordable.length > 0) {
      console.log("[social-worker] Claim rejections recorded on the row:", JSON.stringify(recordedRejections));
    }
  }
  let succeeded = 0;
  let deferred = 0;
  let authBlocked = 0;
  let approvalBlocked = 0;
  let failed = 0;
  const publishedRows: Array<{ id: string }> = [];

  for (const item of items) {
    const outcome = await processSocialPublishItemAndRetireCache(item, { alreadyClaimed: true, enabledPlatforms });
    await pauseBetweenFacebookPosts(item);
    if (outcome === "published") {
      succeeded += 1;
      publishedRows.push({ id: item.id });
    } else if (outcome === "deferred") deferred += 1;
    else if (outcome === "auth_blocked") authBlocked += 1;
    else if (outcome === "approval_blocked") approvalBlocked += 1;
    else failed += 1;
  }

  const recorded = recordPublishedItems(publishedRows);
  if (recorded > 0) console.log("[social-worker] Recorded " + recorded + " published row(s) for the cache bump.");

  return { processed: items.length, succeeded, deferred, authBlocked, approvalBlocked, failed, enabledPlatforms };
}
