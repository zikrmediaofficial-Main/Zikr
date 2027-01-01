import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { hasPublishableAutomatedArticleTranslation } from "../../src/lib/content-quality";
import { ContentPublishRefusal, approvalIsTheOnlyFailure, failureMessageFor, publishFailureOutcome, videoEligibilityFailures } from "../../src/features/videos/services/content-publish-refusal";
import { inspectVideoQueueItemApproval } from "../../src/features/videos/services/video-publish-approval";
import { assertPublishedMediaIsReleaseBacked, isApprovedZikrOwnedMedia, resolveVideoMediaUrl } from "../../src/features/videos/services/video-media-contract";
import { describePurgeLease, purgeLeaseBlocksGeneration, readPurgeLease } from "../../src/features/videos/services/video-purge-lease";
import { buildNextRowVersionUpdatedAt } from "../../src/lib/supabase/row-version";

type QueueItem = { id: string; content_table: string; content_id: string; scheduled_at: string; updated_at: string };
const CONTENT_TABLES = new Set(["articles", "stories", "competitions", "memorization_plans", "pinned_messages", "videos"]);


async function isVideoPurgeInProgress(): Promise<boolean> {
  try {
    const rows = await supabaseServerAdminRequest<Array<{ value: unknown; updated_at?: string; description?: string }>>(
      "/rest/v1/admin_settings?key=eq.video_purge_in_progress&select=value,updated_at,description&limit=1",
    );
    const lease = readPurgeLease(rows);
    if (lease.state !== "clear") console.log("[content-publishing] " + describePurgeLease(lease));
    return purgeLeaseBlocksGeneration(lease);
  } catch (error) {
    console.error("[content-publishing] Could not verify the video purge lock; holding video publication.", error);
    return true;
  }
}

async function deferVideoPublication(itemId: string, claimUpdatedAt: string): Promise<void> {
  await supabaseServerAdminRequest(
    "/rest/v1/content_publish_queue?id=eq." + encodeURIComponent(itemId) +
      "&status=eq.processing&updated_at=eq." + encodeURIComponent(claimUpdatedAt),
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({
        status: "queued",
        scheduled_at: new Date(Date.now() + 5 * 60_000).toISOString(),
        error_message: "Video purge is in progress; publication was safely deferred.",
        updated_at: buildNextRowVersionUpdatedAt(claimUpdatedAt),
      }),
    },
  );
}

/**
 * Put a row back in the queue instead of ending it.
 *
 * The same shape as `deferVideoPublication` above, and for the same reason: a refusal that a later tick
 * could clear is not a failure. The row keeps its id, its content and its place in the schedule order;
 * only the due time moves. The version filter is the exact processing claim, so a row another worker has
 * taken over is left alone.
 */
async function deferContentPublication(
  itemId: string,
  claimUpdatedAt: string,
  sentence: string,
  delayMinutes: number,
): Promise<void> {
  await supabaseServerAdminRequest(
    "/rest/v1/content_publish_queue?id=eq." + encodeURIComponent(itemId) +
      "&status=eq.processing&updated_at=eq." + encodeURIComponent(claimUpdatedAt),
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({
        status: "queued",
        scheduled_at: new Date(Date.now() + delayMinutes * 60_000).toISOString(),
        error_message: sentence,
        updated_at: buildNextRowVersionUpdatedAt(claimUpdatedAt),
      }),
    },
  );
}

/**
 * Whether the content row a queue item names is already published.
 *
 * The stale-claim recovery needs this and nothing else: a worker that died after committing the
 * publication left a row that says `processing` and content that is live. Writing that row `failed`
 * is a false failure about work that is done, and requeueing it asks the publisher to publish the
 * same row twice. `null` means the question could not be answered, and the caller keeps the old
 * behaviour rather than guessing.
 */
async function readContentPublishedState(contentTable: string, contentId: string): Promise<boolean | null> {
  if (!CONTENT_TABLES.has(contentTable)) return null;
  try {
    const rows = await supabaseServerAdminRequest<Array<{ published: boolean | null }>>(
      `/rest/v1/${contentTable}?id=eq.${encodeURIComponent(contentId)}&select=published&limit=1`,
    );
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return rows[0]?.published === true;
  } catch (error) {
    console.error("[content-publishing] Could not read the content row's published state:", error);
    return null;
  }
}

async function rollbackScheduledContentPublication(item: QueueItem, publishedUpdatedAt: string | null): Promise<void> {
  if (!publishedUpdatedAt) return;
  // Roll back only the exact worker write. A later admin republish has a new
  // updated_at value and must never be undone by this stale queue worker.
  await supabaseServerAdminRequest(
    `/rest/v1/${item.content_table}?id=eq.${encodeURIComponent(item.content_id)}&published=eq.true&updated_at=eq.${encodeURIComponent(publishedUpdatedAt)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ published: false, updated_at: buildNextRowVersionUpdatedAt(publishedUpdatedAt) }),
    },
  );
}

async function validateScheduledStoryForPublication(storyId: string): Promise<string> {
  const rows = await supabaseServerAdminRequest<Array<{
    id: string;
    updated_at: string;
    published: boolean | null;
    is_approved: boolean | null;
    user_id: string | null;
  }>>(
    "/rest/v1/stories?id=eq." + encodeURIComponent(storyId) + "&select=id,updated_at,published,is_approved,user_id&limit=1",
  );
  const story = rows?.[0];
  if (!story || story.published !== false || story.is_approved !== true || story.user_id !== null || !story.updated_at) {
    throw new ContentPublishRefusal("draft_changed", "Scheduled story is no longer an unpublished, approved public story; publication was blocked.", { retryable: false });
  }
  return story.updated_at;
}

async function validateScheduledArticleForPublication(articleId: string): Promise<string> {
  const rows = await supabaseServerAdminRequest<Array<{
    id: string;
    updated_at: string;
    published: boolean | null;
    category_id: string | null;
    title_en: string | null;
    summary_en: string | null;
    content_en: string | null;
    metadata: Record<string, unknown> | null;
  }>>(
    "/rest/v1/articles?id=eq." + encodeURIComponent(articleId) + "&select=id,updated_at,published,category_id,title_en,summary_en,content_en,metadata&limit=1",
  );
  const article = rows?.[0];
  const metadata = article?.metadata && typeof article.metadata === "object" && !Array.isArray(article.metadata)
    ? article.metadata
    : {};
  if (!article || article.published !== false || metadata.automationPublicationHold === true || !article.updated_at) {
    throw new ContentPublishRefusal("draft_changed", "Scheduled article is already published, missing, or protected by an explicit unpublish hold; publication was blocked.", { retryable: false });
  }
  // A published article with no shelf is live and reachable from nowhere: the library lists it on no
  // shelf, the chip counts it nowhere, and its page has no shelf to link up to. Six rows were in
  // exactly that state on 2026-12-15 and a person found them by reading the page. The shelf is
  // decided when the draft is written, so this refuses to publish a draft that never got one and
  // names the row rather than counting it.
  if (!article.category_id) {
    throw new Error(
      `Scheduled article ${articleId} has no shelf (articles.category_id is null); publication was blocked until a category is assigned.`,
    );
  }
  if (!hasPublishableAutomatedArticleTranslation({
    automation: metadata.automation,
    title_en: article.title_en,
    summary_en: article.summary_en,
    content_en: article.content_en,
  })) {
    throw new ContentPublishRefusal(
      "translation_pending",
      "Automated written article is waiting for its complete English title, summary and publication-quality body; publication remains queued.",
      { retryable: true },
    );
  }
  return article.updated_at;
}

async function validateSimpleScheduledContentForPublication(table: string, contentId: string): Promise<string> {
  const rows = await supabaseServerAdminRequest<Array<{
    id: string;
    updated_at: string;
    published: boolean | null;
  }>>(
    `/rest/v1/${table}?id=eq.${encodeURIComponent(contentId)}&select=id,updated_at,published&limit=1`,
  );
  const content = rows?.[0];
  if (!content || content.published !== false || !content.updated_at) {
    throw new ContentPublishRefusal("draft_changed", "Scheduled content is missing or is no longer an unpublished draft; publication was blocked.", { retryable: false });
  }
  return content.updated_at;
}

/**
 * What today's gate says about a film, and the masters a caller may want to probe.
 *
 * Extracted from the publisher's own validation so that a repair job can ask the same question the
 * publisher will ask, and print the answer before anything is written. A second copy of this rule in
 * the repair job is the defect this repository keeps finding: two places that decide the same thing,
 * one of them stale.
 */
export type InternalVideoPublicationVerdict = {
  /** The catalog row's version the verdict was made against; null when the row is missing. */
  contentUpdatedAt: string | null;
  /** Empty means the gate passes today. */
  failures: string[];
  /** The master the catalog row points at. */
  mediaUrl: string;
  /** The request's own master, for a caller whose catalog row carries no media URL. */
  requestVideoUrl: string | null;
  requestId: string;
  /** Which approval route the gate accepted, so a caller can print it rather than infer it. */
  approvalRoute: string | null;
  /**
   * True when the only thing standing between this film and publication is an approval nobody has
   * written yet. The publisher defers those instead of failing them: an approval that arrives after the
   * slot must still be able to publish the film.
   */
  approvalPending: boolean;
};

/**
 * The diagnostics string a refusal carries, or null when the gate passes.
 *
 * Pure and exported so the wiring is assertable without a database: the publisher must refuse when the
 * verdict names a failure, and must not refuse when it names none.
 */
export function videoVerdictFailureDiagnostics(verdict: { failures: string[] }): string | null {
  return verdict.failures.length > 0 ? verdict.failures.join("; ") : null;
}

export async function judgeInternalVideoForPublication(videoId: string): Promise<InternalVideoPublicationVerdict> {
  const rows = await supabaseServerAdminRequest<Array<{
    id: string;
    updated_at: string;
    published: boolean | null;
    youtube_id: string | null;
    thumbnail_url: string | null;
    metadata: Record<string, unknown> | null;
  }>>(
    "/rest/v1/videos?id=eq." + encodeURIComponent(videoId) + "&select=id,updated_at,published,youtube_id,thumbnail_url,metadata&limit=1",
  );
  const row = rows?.[0];
  const metadata = row?.metadata && typeof row.metadata === "object" ? row.metadata : {};
  const mediaUrl = typeof metadata.generatedVideoUrl === "string" ? metadata.generatedVideoUrl : "";
  const failures: string[] = [];
  // The master may live on Cloudinary or on our own media release; both are ours. A row that has
  // moved its master to the release must not go out with a poster still on the metered account.
  const approvedOwnedMedia = isApprovedZikrOwnedMedia(metadata);
  try {
    assertPublishedMediaIsReleaseBacked({
      videoUrl: mediaUrl,
      thumbnailUrl: row?.thumbnail_url ?? (typeof metadata.thumbnailUrl === "string" ? metadata.thumbnailUrl : ""),
    });
  } catch (error) {
    // A throwing check is one more reason the gate refuses, not a reason to stop judging: a caller that
    // prints the verdict wants every reason on one screen.
    failures.push(error instanceof Error ? error.message : String(error));
  }
  const requestId = typeof metadata.videoGenerationRequestId === "string" ? metadata.videoGenerationRequestId : "";
  const audience = metadata.audience;
  const automatedQa = metadata.automatedVideoQa && typeof metadata.automatedVideoQa === "object" && !Array.isArray(metadata.automatedVideoQa)
    ? metadata.automatedVideoQa as Record<string, unknown>
    : {};

  const requests = requestId
    ? await supabaseServerAdminRequest<Array<{
        id: string;
        status: string;
        category: string;
        video_url: string | null;
        source_hash: string | null;
        content_hash: string | null;
        template_version: string | null;
        content: unknown;
      }>>(
        "/rest/v1/video_generation_requests?id=eq." + encodeURIComponent(requestId) +
          "&select=id,status,category,video_url,source_hash,content_hash,template_version,content&limit=1",
      )
    : [];
  const approval = inspectVideoQueueItemApproval({
    contentType: "video",
    contentId: requestId,
    queuedVideoUrl: mediaUrl,
    request: requests?.[0] ?? null,
  });
  const playableMediaUrl = resolveVideoMediaUrl({ youtube_id: row?.youtube_id, metadata });
  const hasPlayableMedia = Boolean(playableMediaUrl);
  const audienceEligible = audience === "general" || audience === "kids";
  const kidsQaPassed = audience !== "kids" ||
    (metadata.kidsVideoQaStatus === "passed" && automatedQa.status === "passed");

  let mediaHost = "";
  try {
    mediaHost = mediaUrl ? new URL(mediaUrl).hostname : "";
  } catch {
    mediaHost = "";
  }
  failures.push(...videoEligibilityFailures({
    row: row ? { published: row.published ?? null, updated_at: row.updated_at ?? null } : null,
    approvedOwnedMedia,
    mediaHost,
    hasPlayableMedia,
    audience,
    approval: {
      approved: approval.approved,
      reason: approval.reason,
      missingChecks: approval.missingChecks,
      approvalStatus: approval.approvalStatus,
    },
    kidsQaPassed,
    kidsVideoQaStatus: metadata.kidsVideoQaStatus,
    automatedQaStatus: automatedQa.status,
  }));
  return {
    contentUpdatedAt: typeof row?.updated_at === "string" ? row.updated_at : null,
    failures,
    mediaUrl,
    requestVideoUrl: typeof requests?.[0]?.video_url === "string" ? requests[0].video_url : null,
    requestId,
    approvalRoute: approval.approvalRoute ?? null,
    // Every failure this run can see is the missing approval. A film with no file, no audience or a
    // failed kids check has a defect of its own, and those keep the terminal sentence.
    approvalPending: approvalIsTheOnlyFailure({ failures, approved: approval.approved }),
  };
}

async function validateInternalVideoForPublication(videoId: string): Promise<string> {
  const verdict = await judgeInternalVideoForPublication(videoId);
  const diagnostics = videoVerdictFailureDiagnostics(verdict);
  if (diagnostics) {
    // A film that is finished and simply not approved yet is not refused: it waits. The distinction is
    // made by the gate above (approvalPending), not guessed here, and it is the difference between a
    // review that arrives after the slot publishing the film and that review being unable to help.
    if (verdict.approvalPending) {
      throw new ContentPublishRefusal(
        "approval_pending",
        "Generated video is finished and nothing has approved it yet; publication waits for the approval rather than failing the film.",
        { retryable: true, diagnostics },
      );
    }
    throw new ContentPublishRefusal(
      "media_asset",
      "Generated video is not an unpublished, verified, QA-approved, available ZIKR-owned media asset.",
      { retryable: false, diagnostics },
    );
  }
  return String(verdict.contentUpdatedAt);
}

async function validateScheduledContentForPublication(item: QueueItem): Promise<string> {
  if (item.content_table === "articles") return validateScheduledArticleForPublication(item.content_id);
  if (item.content_table === "stories") return validateScheduledStoryForPublication(item.content_id);
  if (item.content_table === "videos") return validateInternalVideoForPublication(item.content_id);
  return validateSimpleScheduledContentForPublication(item.content_table, item.content_id);
}

async function recoverStaleContentPublishingClaims(now: Date): Promise<number> {
  const staleBefore = new Date(now.getTime() - 20 * 60_000).toISOString();
  const staleRows = await supabaseServerAdminRequest<Array<{ id: string; content_table: string; content_id: string; updated_at: string }>>(
    `/rest/v1/content_publish_queue?status=eq.processing&updated_at=lt.${encodeURIComponent(staleBefore)}&select=id,content_table,content_id,updated_at&order=updated_at.asc&limit=100`,
  );
  let recovered = 0;
  for (const row of staleRows ?? []) {
    const recoveredAt = buildNextRowVersionUpdatedAt(row.updated_at, now);
    // A claim that expired is a worker that died, not a verdict on the content. What it means depends
    // on whether the publication landed before the worker did: published content gets a published row,
    // unpublished content gets another attempt, and only a content row nobody can read keeps the old
    // sentence and waits for a person.
    const published = await readContentPublishedState(row.content_table, row.content_id);
    const body = published === true
      ? {
          status: "published",
          published_at: now.toISOString(),
          error_message: null,
          updated_at: recoveredAt,
        }
      : published === false
        ? {
            status: "queued",
            scheduled_at: new Date(now.getTime() + 5 * 60_000).toISOString(),
            error_message: "The worker's claim expired before it published; the row was requeued automatically.",
            updated_at: recoveredAt,
          }
        : {
            status: "failed",
            error_message: "Stale content publishing claim expired; manual review is required before retry.",
            updated_at: recoveredAt,
          };
    const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
      `/rest/v1/content_publish_queue?id=eq.${encodeURIComponent(row.id)}&status=eq.processing&updated_at=eq.${encodeURIComponent(row.updated_at)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify(body),
      },
    );
    if (updated?.some(item => item.id === row.id)) recovered += 1;
  }
  return recovered;
}

export async function processScheduledContent(limit = 20) {
  const now = new Date();
  const nowIso = now.toISOString();
  const recovered = await recoverStaleContentPublishingClaims(now);
  if (recovered > 0) {
    console.warn(`[content-publishing] Recovered ${recovered} stale processing claim(s): published rows closed, unpublished rows requeued.`);
  }
  const rows = await supabaseServerAdminRequest<QueueItem[]>(
    `/rest/v1/content_publish_queue?status=eq.queued&scheduled_at=lte.${encodeURIComponent(nowIso)}&select=id,content_table,content_id,scheduled_at,updated_at&order=scheduled_at.asc&limit=${limit}`,
    { method: "GET" },
  );
  let claimedCount = 0;
  let published = 0;
  // What was published, by table and row, so the caller can purge exactly the pages that
  // changed. Counts alone cannot: the cache is purged by path, and a path comes from a row.
  const publishedItems: Array<{ table: string; id: string }> = [];
  for (const item of rows ?? []) {
    if (item.content_table === "videos" && await isVideoPurgeInProgress()) continue;
    if (!CONTENT_TABLES.has(item.content_table)) {
      await supabaseServerAdminRequest(
        `/rest/v1/content_publish_queue?id=eq.${encodeURIComponent(item.id)}&status=eq.queued&updated_at=eq.${encodeURIComponent(item.updated_at)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
          body: JSON.stringify({
            status: "failed",
            error_message: "Unsupported internal content table.",
            updated_at: buildNextRowVersionUpdatedAt(item.updated_at),
          }),
        },
      );
      continue;
    }
    const requestedClaimUpdatedAt = buildNextRowVersionUpdatedAt(item.updated_at, now);
    const claimed = await supabaseServerAdminRequest<QueueItem[]>(
      `/rest/v1/content_publish_queue?id=eq.${encodeURIComponent(item.id)}&status=eq.queued&scheduled_at=lte.${encodeURIComponent(nowIso)}&updated_at=eq.${encodeURIComponent(item.updated_at)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ status: "processing", updated_at: requestedClaimUpdatedAt }),
      },
    );
    const claimUpdatedAt = claimed?.[0]?.updated_at;
    if (!claimUpdatedAt) continue;
    claimedCount += 1;

    if (item.content_table === "videos" && await isVideoPurgeInProgress()) {
      await deferVideoPublication(item.id, claimUpdatedAt);
      continue;
    }
    let contentPublished = false;
    let contentPublishedUpdatedAt: string | null = null;
    try {
      const validatedContentUpdatedAt = await validateScheduledContentForPublication(item);

      // Recheck the exact claim version immediately before touching content.
      // A cancellation or a newer queue edit must invalidate this worker.
      const stillProcessing = await supabaseServerAdminRequest<Array<{ id: string }>>(
        `/rest/v1/content_publish_queue?id=eq.${encodeURIComponent(item.id)}&status=eq.processing&updated_at=eq.${encodeURIComponent(claimUpdatedAt)}&select=id&limit=1`,
      );
      if (!stillProcessing?.length) continue;
      if (item.content_table === "videos" && await isVideoPurgeInProgress()) {
        await deferVideoPublication(item.id, claimUpdatedAt);
        continue;
      }

      const requestedContentUpdatedAt = buildNextRowVersionUpdatedAt(validatedContentUpdatedAt);
      const updatedContent = await supabaseServerAdminRequest<Array<{ id: string; updated_at: string }>>(
        `/rest/v1/${item.content_table}?id=eq.${encodeURIComponent(item.content_id)}&published=eq.false&updated_at=eq.${encodeURIComponent(validatedContentUpdatedAt)}&select=id,updated_at`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({ published: true, updated_at: requestedContentUpdatedAt }),
        },
      );
      const updatedRow = updatedContent?.find(row => row.id === item.content_id);
      if (!updatedRow || typeof updatedRow.updated_at !== "string" || !updatedRow.updated_at) {
        throw new ContentPublishRefusal("commit_unconfirmed", "Scheduled content update did not return its committed version; the queue item was not marked published.", { retryable: true });
      }
      contentPublishedUpdatedAt = updatedRow.updated_at;
      contentPublished = true;

      const completedAt = new Date().toISOString();
      const completedUpdatedAt = buildNextRowVersionUpdatedAt(claimUpdatedAt, new Date(completedAt));
      const completed = await supabaseServerAdminRequest<Array<{ id: string }>>(
        `/rest/v1/content_publish_queue?id=eq.${encodeURIComponent(item.id)}&status=eq.processing&updated_at=eq.${encodeURIComponent(claimUpdatedAt)}&select=id`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({ status: "published", published_at: completedAt, updated_at: completedUpdatedAt }),
        },
      );
      if (!completed?.some(row => row.id === item.id)) {
        const currentQueue = await supabaseServerAdminRequest<Array<{ status: string }>>(
          `/rest/v1/content_publish_queue?id=eq.${encodeURIComponent(item.id)}&select=status&limit=1`,
        ).catch(() => []);
        if (currentQueue?.[0]?.status === "cancelled") {
          await rollbackScheduledContentPublication(item, contentPublishedUpdatedAt);
          contentPublished = false;
          continue;
        }
        throw new ContentPublishRefusal("claim_lost", "Scheduled content lost its processing claim before publication was committed.", { retryable: true });
      }

      contentPublished = false;
      published += 1;
      publishedItems.push({ table: item.content_table, id: item.content_id });
    } catch (error) {
      if (contentPublished) {
        let currentQueue: Array<{ status: string }> | null = null;
        try {
          currentQueue = await supabaseServerAdminRequest<Array<{ status: string }>>(
            `/rest/v1/content_publish_queue?id=eq.${encodeURIComponent(item.id)}&select=status&limit=1`,
          );
        } catch (queueStateError) {
          console.error("[content-publishing] Could not verify queue state; skipping automatic rollback to avoid undoing a committed publication.", queueStateError);
        }
        const queueStatus = currentQueue?.[0]?.status;
        if (queueStatus && queueStatus !== "published") {
          await rollbackScheduledContentPublication(item, contentPublishedUpdatedAt).catch(() => {});
        } else if (!queueStatus) {
          console.error("[content-publishing] Queue state is unavailable; leaving content unchanged for manual reconciliation.");
        }
      }
      const outcome = publishFailureOutcome(error);
      // A refusal a later tick could clear puts the row back in the queue. A partially committed
      // publication never takes this path: it is a state a person has to look at, and the rollback
      // above has already done what it safely can.
      if (outcome.action === "defer" && !contentPublished) {
        await deferContentPublication(item.id, claimUpdatedAt, failureMessageFor(error), outcome.delayMinutes).catch((deferError) => {
          console.error("[content-publishing] Could not defer the queue row; it stays in processing for the stale pass:", deferError);
        });
        continue;
      }
      await supabaseServerAdminRequest(
        `/rest/v1/content_publish_queue?id=eq.${encodeURIComponent(item.id)}&status=eq.processing&updated_at=eq.${encodeURIComponent(claimUpdatedAt)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
          body: JSON.stringify({
            status: "failed",
            error_message: failureMessageFor(error),
            updated_at: buildNextRowVersionUpdatedAt(claimUpdatedAt),
          }),
        },
      ).catch(() => {});
    }
  }
  return { claimed: claimedCount, published, publishedItems };
}