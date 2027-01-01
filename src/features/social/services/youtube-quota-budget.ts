import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import { recordPlatformsMovedToLeg } from "@/features/social/services/social-target-platform-defaults";
import { partitionYoutubeDeferralCandidates } from "./youtube-leg-promise";

/**
 * How many YouTube uploads this factory will make in one quota day.
 *
 * THIS IS OUR CAP, NOT THE PROVIDER'S. The provider's limit was measured rather than recalled, and the
 * first version of this file had it wrong: `videos.insert` does not spend 1,600 units of the 10,000-unit
 * general quota, it draws on a dedicated Video Uploads bucket of 1 unit per call with a default of 100
 * uploads per day and 100 per minute per project (YouTube Data API v3, videos.insert, "Quota impact",
 * read on 2026-12-18). Seven to nine films a day is nowhere near that, so nothing was ever going to fail
 * on quota, and the arithmetic that said "11,200 against 10,000" was arithmetic about a different
 * quantity.
 *
 * Five stays as an operational cap for reasons that are ours: a channel that publishes five films a day
 * is already at the edge of what an audience can follow, the general quota is shared with the analytics
 * reads and the description repairs, and a smaller daily number keeps a catch-up backlog from draining
 * in one burst. It must never be described as a provider limit.
 */
export const YOUTUBE_UPLOADS_PER_QUOTA_DAY = 5;

/** The provider's default daily ceiling for the Video Uploads bucket, for the report that compares them. */
export const YOUTUBE_PROVIDER_UPLOADS_PER_DAY = 100;

/** YouTube's quota day turns over at midnight Pacific, whatever the operator's timezone is. */
const QUOTA_DAY_TIME_ZONE = "America/Los_Angeles";

/** The zone's offset from UTC at a given instant, in minutes. */
function zoneOffsetMinutes(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
  const asIfUtc = Date.UTC(value("year"), value("month") - 1, value("day"), value("hour") % 24, value("minute"), value("second"));
  return Math.round((asIfUtc - at.getTime()) / 60_000);
}

/** The instant the current YouTube quota day started, as a Date. */
export function youtubeQuotaDayStart(now: Date): Date {
  const offsetNow = zoneOffsetMinutes(now, QUOTA_DAY_TIME_ZONE);
  const localNow = new Date(now.getTime() + offsetNow * 60_000);
  const midnightAsIfUtc = Date.UTC(localNow.getUTCFullYear(), localNow.getUTCMonth(), localNow.getUTCDate());
  // Read the offset again at midnight: a day can contain a DST change, and the start of the day is
  // decided by the offset in force then, not by the offset now.
  const offsetAtMidnight = zoneOffsetMinutes(new Date(midnightAsIfUtc - offsetNow * 60_000), QUOTA_DAY_TIME_ZONE);
  return new Date(midnightAsIfUtc - offsetAtMidnight * 60_000);
}

/** How many uploads this quota day may still spend. Never negative. */
export function youtubeUploadsRemaining(input: {
  used: number;
  cap?: number;
}): number {
  const cap = Number.isFinite(input.cap) ? Math.max(0, Math.floor(input.cap as number)) : YOUTUBE_UPLOADS_PER_QUOTA_DAY;
  const used = Number.isFinite(input.used) ? Math.max(0, Math.floor(input.used)) : 0;
  return Math.max(0, cap - used);
}

/**
 * How much of the day's upload budget is already spoken for by slots that have not arrived yet.
 *
 * The cap used to be spent first-come: a catch-up pass in the afternoon uploaded whatever was due, and
 * by the evening the budget was gone, so the slot the schedule had named - the one the owner is waiting
 * for - was deferred to the next quota day. On 2026-12-19 that turned a five-upload cap into eight
 * uploads in one window and still left the last slot of the day short.
 *
 * A slot that is still ahead is a promise; a row with no time, or one already past its time, is a
 * backlog. The budget is therefore split: slots first, backlog with what is left. The cap itself does
 * not move - four daily slots inside a cap of five leaves one upload for the backlog, which is the whole
 * of the slack there is.
 *
 * `slotsStillAhead` counts YouTube legs due inside this quota window after now. When they already
 * outnumber what is left, the backlog budget is zero and the backlog is deferred rather than the slots.
 */
export function uploadQuotaPlan(input: {
  used: number;
  slotsStillAhead: number;
  cap?: number;
}): { remaining: number; reservedForSlots: number; backlogBudget: number } {
  const remaining = youtubeUploadsRemaining({ used: input.used, cap: input.cap });
  const slots = Number.isFinite(input.slotsStillAhead) ? Math.max(0, Math.floor(input.slotsStillAhead)) : 0;
  const reservedForSlots = Math.min(remaining, slots);
  return { remaining, reservedForSlots, backlogBudget: Math.max(0, remaining - slots) };
}

/**
 * Split the rows a deferral is considering into the backlog and the slots still to come.
 *
 * Pure, so the split can be asserted without a database: a row whose scheduled time is ahead of `now`
 * and inside the quota window is a slot and must never be deferred for quota; everything else - no
 * time at all, or a time already past - is backlog and may be.
 */
// The partition and the predicates that keep a deferred leg from starving live in
// youtube-leg-promise.ts, where they have no imports and can be asserted without a database. They are
// re-exported here because this is where the quota planner's callers look for them.
export { countsTowardSlotsAhead, isYoutubeLeg, partitionYoutubeDeferralCandidates } from "./youtube-leg-promise";

/**
 * Uploads this quota day has already spent, counted by the RECEIPT time of each upload.
 *
 * The receipt is the fact; the queue row's published_at is when we recorded success, and the row's
 * scheduled_at is when we intended to publish. On 2026-12-18 the difference mattered: two uploads at
 * 05:19Z and 06:16Z were counted against a quota day that starts at 08:00Z, which made a spend of zero
 * look like 3,200 units. So the count reads the receipt the publisher wrote when YouTube answered, and
 * falls back to published_at only for rows that predate the receipt being recorded.
 */
export async function youtubeUploadsUsedSince(dayStart: Date): Promise<number> {
  // The window is the query's job; the chain is code's job.
  //
  // This used to filter on `metadata->platformResults->youtube->>ok=eq.true`. That path is two
  // levels deeper than the PostgREST translator expresses, and when it went down the queue Postgres
  // path Postgres read the whole expression as a column name and refused it: "column
  // metadata->platformResults->youtube does not exist". The caller caught it and continued, so the
  // cap was simply not applied - quietly - on every run that took that path.
  const rows = await supabaseServerAdminRequest<Array<{ id: string; published_at: string | null; metadata: unknown }>>(
    "/rest/v1/social_publish_queue?select=id,published_at,metadata" +
      "&published_at=gte." + encodeURIComponent(new Date(dayStart.getTime() - 24 * 60 * 60 * 1000).toISOString()) +
      "&limit=200",
  );
  let used = 0;
  for (const row of rows ?? []) {
    if (!youtubeUploadSucceeded(row)) continue;
    const receipt = youtubeReceiptTime(row);
    if (receipt && receipt.getTime() >= dayStart.getTime()) used += 1;
  }
  return used;
}

/** Whether this row records a YouTube upload that answered ok, read where the metadata type is real. */
export function youtubeUploadSucceeded(row: { metadata?: unknown }): boolean {
  const metadata = row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
    ? (row.metadata as Record<string, unknown>)
    : {};
  const results = metadata.platformResults && typeof metadata.platformResults === "object" && !Array.isArray(metadata.platformResults)
    ? (metadata.platformResults as Record<string, unknown>)
    : {};
  const youtube = results.youtube && typeof results.youtube === "object" && !Array.isArray(results.youtube)
    ? (results.youtube as Record<string, unknown>)
    : {};
  return youtube.ok === true;
}

/** When YouTube accepted the upload, from the receipt the publisher wrote, falling back to published_at. */
export function youtubeReceiptTime(row: { published_at?: string | null; metadata?: unknown }): Date | null {
  const metadata = row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
    ? row.metadata as Record<string, unknown>
    : {};
  const results = metadata.platformResults && typeof metadata.platformResults === "object" && !Array.isArray(metadata.platformResults)
    ? metadata.platformResults as Record<string, unknown>
    : {};
  const youtube = results.youtube && typeof results.youtube === "object" && !Array.isArray(results.youtube)
    ? results.youtube as Record<string, unknown>
    : {};
  for (const value of [youtube.uploadedAt, youtube.receiptAt, row.published_at]) {
    if (typeof value === "string" && value.trim()) {
      const parsed = new Date(value);
      if (Number.isFinite(parsed.getTime())) return parsed;
    }
  }
  return null;
}

/**
 * What a split leaves behind: the original row without youtube, and the youtube-only row for later.
 *
 * Split out from the writes so the thing that can go wrong is testable without a database. A split that
 * leaves youtube on the original posts the film twice the next day, and nothing in the new row would
 * show it - so the assertion that matters is about the ORIGINAL row's target list, not the new one's.
 */
export function planYoutubeLegSplit(row: {
  id: string;
  target_platforms: string[] | null;
}): {
  /** The platforms the original row keeps, with youtube removed. */
  remainingTargets: string[];
  /** True when the row was YouTube-only, so there is no sibling to create. */
  youtubeOnly: boolean;
} {
  const remainingTargets = (row.target_platforms ?? []).filter((platform) => platform !== "youtube");
  return { remainingTargets, youtubeOnly: remainingTargets.length === 0 };
}

/**
 * Whether this row's YouTube leg has ALREADY published, which means there is nothing left to defer.
 *
 * The target list says what a row INTENDS, and it survives the upload: the publisher writes the
 * result to platformResults and leaves target_platforms as it found it. So a row that published to
 * YouTube at 21:47 and stayed partial was still a candidate at the next quota-day boundary, and the
 * leg row the split minted uploaded the same film a second time - the same title, the same 0:41, the
 * same description, on the channel twice.
 *
 * platformResults.youtube says what HAPPENED. Both checks are needed and neither replaces the other:
 * without the target list, a row whose youtube was stripped would publish it again from its own claim
 * (21 Dec); without this one, a spent leg gets deferred into a second upload (22 Dec).
 *
 * The row's own published_at is deliberately not read here: on a multi-platform row it is set by
 * whichever platform published first, so it would refuse to defer a row whose YouTube leg is still
 * waiting.
 */
export function youtubeLegAlreadyPublished(row: { metadata?: unknown }): boolean {
  const metadata = row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
    ? row.metadata as Record<string, unknown>
    : {};
  const results = metadata.platformResults && typeof metadata.platformResults === "object" && !Array.isArray(metadata.platformResults)
    ? metadata.platformResults as Record<string, unknown>
    : {};
  const youtube = results.youtube && typeof results.youtube === "object" && !Array.isArray(results.youtube)
    ? results.youtube as Record<string, unknown>
    : {};
  if (youtube.ok === true) return true;
  for (const value of [youtube.uploadedAt, youtube.receiptAt]) {
    if (typeof value === "string" && value.trim() && Number.isFinite(Date.parse(value))) return true;
  }
  return false;
}

/**
 * The content that is already on YouTube, from any row.
 *
 * The cap used to ask a row whether *its* YouTube leg had published. A film split across a row and its
 * leg is two rows sharing one content_id, so the row that had not uploaded itself saw nothing, was
 * deferred, got a fresh leg, and the film went up a second time. The platform holds the film, not the
 * row, so the question is asked about the content: on 28 December row 26fff373 was published to YouTube
 * while its own leg 346b9e99 was already there (TL7lvKgVC1E, then nRqp77Nsnio).
 *
 * A read that fails returns nothing and says so: this is a second guard, and the per-row check it
 * extends still runs.
 */
export async function contentIdsWithPublishedYoutube(contentIds: readonly (string | null | undefined)[]): Promise<Set<string>> {
  const wanted = [...new Set(contentIds.filter((id): id is string => typeof id === "string" && id.length > 0))];
  if (wanted.length === 0) return new Set();
  try {
    const rows = await supabaseServerAdminRequest<Array<{ content_id: string | null; metadata: unknown }>>(
      "/rest/v1/social_publish_queue?content_id=in.(" + wanted.map((id) => encodeURIComponent(id)).join(",") + ")&select=content_id,metadata&limit=1000",
    );
    const published = new Set<string>();
    for (const row of rows ?? []) {
      if (!row.content_id) continue;
      if (youtubeLegAlreadyPublished(row)) published.add(row.content_id);
    }
    return published;
  } catch (error) {
    console.warn(
      "[social-worker] could not read which content is already on YouTube; the cap keeps its per-row check only:",
      error instanceof Error ? error.message : error,
    );
    return new Set();
  }
}

/**
 * Which backlog rows the cap may split, and which it must leave alone because the leg is spent.
 *
 * Pure, so the rule can be asserted without a database: the negative case (a partial row that still
 * lists youtube but whose leg already published) must produce no leg row at all, and the positive case
 * (a row that genuinely never published its YouTube leg) must still split - otherwise the fix could be
 * "never split anything", which passes the first assertion and silently breaks the cap.
 */
export function selectYoutubeDeferralRows<T extends { scheduled_at: string | null; metadata?: unknown; content_id?: string | null }>(
  rows: readonly T[],
  now: Date,
  quotaDayEndsAt: Date,
  keepBacklogAtMost?: number,
  publishedContentIds: ReadonlySet<string> = new Set<string>(),
): { deferred: T[]; slots: T[]; skippedPublished: T[] } {
  const partition = partitionYoutubeDeferralCandidates(rows, now, quotaDayEndsAt);
  const skippedPublished: T[] = [];
  const eligible: T[] = [];
  for (const row of partition.backlog) {
    // The row's own result, or its content's result on any other row: a film already on the platform
    // has nothing to defer, and splitting it uploads it again.
    const alreadyOnYoutube =
      youtubeLegAlreadyPublished(row) ||
      Boolean(typeof row.content_id === "string" && row.content_id && publishedContentIds.has(row.content_id));
    (alreadyOnYoutube ? skippedPublished : eligible).push(row);
  }
  const keep = Number.isFinite(keepBacklogAtMost)
    ? Math.max(0, Math.floor(Number(keepBacklogAtMost)))
    : 0;
  // Which rows are kept has to be the same answer twice in a row. The queue query carries no ORDER BY, so
  // slicing the array as it arrived kept whichever rows the database happened to return first - and the
  // pass after that could keep a different set and defer the ones it had just spared. That is how seven
  // legs were deferred across two passes with nothing spent: the keep moved under them. Earliest due
  // first, rows with no time last, so the cap pays for the most overdue work and the kept set is stable.
  const order = (row: T) => {
    const at = row.scheduled_at ? Date.parse(row.scheduled_at) : Number.NaN;
    return Number.isFinite(at) ? at : Number.POSITIVE_INFINITY;
  };
  const ordered = [...eligible].sort((a, b) => order(a) - order(b));
  return { deferred: ordered.slice(Math.min(keep, ordered.length)), slots: partition.slots, skippedPublished };
}

/**
 * Take YouTube off a row and give it its own row on the next quota day.
 *
 * The row's other platforms are not the cap's business. A film that also goes to Facebook publishes
 * there now, and only the YouTube leg waits - so the cap costs a platform a day, not a film. The
 * YouTube leg becomes its own row targeting youtube alone, which is what makes a double post
 * impossible: the original no longer lists youtube, and the new row lists nothing else.
 *
 * This function has produced the same class of defect twice, from two different paths, and both are
 * worth keeping next to the code that caused them:
 *
 * - 21 Dec: a split left youtube on the original row, the claim-time expansion merged the default
 *   platform pair back in, and the film published from the original as well as from the leg. Fixed by
 *   recording deferredPlatforms on the original so the expansion cannot put youtube back.
 * - 22 Dec: the split itself picked a row whose YouTube leg had ALREADY published. The target list
 *   still said youtube because it says what the row intends, not what happened, so the leg row
 *   uploaded film 94b57dcc a second time (d5dF0lCo0JQ at 08:02:33Z, after -uhertx3C0Q at
 *   2026-12-21T21:47:34Z). Fixed by asking platformResults.youtube before splitting.
 */
export async function deferYoutubeLegToNextQuotaDay(input: {
  nextDayStart: Date;
  reason: string;
  now?: Date;
  /**
   * How many backlog rows may stay undeferred. Omitted means zero, which is the old behaviour: when the
   * cap is spent, every backlog row is deferred. The publisher passes the backlog budget so the rows the
   * cap can still pay for are left alone and the rest wait for the next quota day.
   */
  keepBacklogAtMost?: number;
}): Promise<{ moved: number; keptForSlots: number; skippedPublished: number }> {
  const now = input.now ?? new Date();
  const rows = await supabaseServerAdminRequest<Array<{
    id: string;
    content_id: string | null;
    content_type: string;
    title: string | null;
    body: string | null;
    image_url: string | null;
    video_url: string | null;
    target_platforms: string[] | null;
    metadata: unknown;
    scheduled_at: string | null;
  }>>(
    "/rest/v1/social_publish_queue?select=id,content_id,content_type,title,body,image_url,video_url,target_platforms,metadata,scheduled_at" +
      "&status=in.(queued,partial)" +
      "&target_platforms=cs.{youtube}" +
      "&scheduled_at=lt." + encodeURIComponent(input.nextDayStart.toISOString()) +
      "&limit=100",
  );
  // A row whose slot is still ahead is a promise the cap does not get to cancel; only the backlog is
  // deferred, and only as far as the backlog budget allows. A row whose YouTube leg already published
  // is not backlog at all: there is nothing to move, and splitting it uploads the film a second time.
  const publishedContentIds = await contentIdsWithPublishedYoutube((rows ?? []).map((row) => row.content_id));
  const selection = selectYoutubeDeferralRows(rows ?? [], now, input.nextDayStart, input.keepBacklogAtMost, publishedContentIds);
  if (selection.skippedPublished.length > 0) {
    console.log(
      `[social-worker] YouTube quota cap: ${selection.skippedPublished.length} row(s) left alone because their YouTube leg already published (nothing to defer, and a split would post the film twice).`,
    );
  }
  const candidates = selection.deferred;
  let moved = 0;
  for (const row of candidates) {
    const { remainingTargets: targets, youtubeOnly } = planYoutubeLegSplit(row);
    const metadata = row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
      ? row.metadata as Record<string, unknown>
      : {};
    if (!youtubeOnly) {
      // The rest of the film still goes out today; only the YouTube leg is deferred.
      await supabaseServerAdminRequest("/rest/v1/social_publish_queue?id=eq." + encodeURIComponent(row.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({
          target_platforms: targets,
          // Say on the row that YouTube did not disappear, it moved to a leg. Without this the
          // claim-time expansion saw a one-platform row, merged the default pair back in and
          // published the film to YouTube from here as well as from the leg - twice, on 21 Dec.
          //
          // It is written under platformsMovedToLeg, not deferredPlatforms. deferredPlatforms belongs
          // to the publish-result writer, which replaces it on every attempt with the platforms that
          // failed that attempt; a successful attempt therefore wrote [] over this record and the
          // expansion put YouTube back - twice again on 28 December (TL7lvKgVC1E from the leg, then
          // nRqp77Nsnio from the original). Two facts, two keys.
          metadata: {
            ...recordPlatformsMovedToLeg(metadata, ["youtube"]),
            deferredBy: "youtube-quota-cap",
            deferredReason: input.reason,
            deferredAt: now.toISOString(),
          },
        }),
      });
    } else {
      // A YouTube-only row is simply moved: nothing else on it can publish.
      await supabaseServerAdminRequest("/rest/v1/social_publish_queue?id=eq." + encodeURIComponent(row.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({
          scheduled_at: input.nextDayStart.toISOString(),
          metadata: { ...metadata, deferredBy: "youtube-quota-cap", deferredReason: input.reason, deferredAt: now.toISOString() },
        }),
      });
      moved += 1;
      continue;
    }
    await supabaseServerAdminRequest("/rest/v1/social_publish_queue", {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({
        content_id: row.content_id,
        content_type: row.content_type,
        title: row.title,
        body: row.body,
        image_url: row.image_url,
        video_url: row.video_url,
        target_platforms: ["youtube"],
        scheduled_at: input.nextDayStart.toISOString(),
        status: "queued",
        metadata: {
          ...metadata,
          platformResults: { ...(metadata.platformResults && typeof metadata.platformResults === "object" ? metadata.platformResults as Record<string, unknown> : {}), youtube: undefined },
          deferredBy: "youtube-quota-cap",
          deferredReason: input.reason,
          deferredAt: now.toISOString(),
          youtubeLegOf: row.id,
        },
      }),
    });
    moved += 1;
  }
  return { moved, keptForSlots: selection.slots.length, skippedPublished: selection.skippedPublished.length };
}
