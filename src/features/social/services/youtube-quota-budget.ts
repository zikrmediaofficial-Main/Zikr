import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";

/**
 * How many YouTube uploads one quota day may spend.
 *
 * An upload costs 1,600 units against a 10,000-unit daily quota. Nine films a day is 14,400 units,
 * which cannot fit whatever the queue does with them: on 2026-12-18 seven YouTube rows were due in one
 * quota day against two already spent, so at least one upload was going to fail on quota at its slot -
 * and a film that fails at its slot is visible to the owner, while a film deferred a day is not.
 *
 * Five is 8,000 units, which leaves 2,000 for the analytics reads, the insight syncs and the description
 * repair pass that keeps retired links out of the channel. The cap makes oversubscription impossible by
 * construction instead of something the queue survives daily.
 *
 * This is a cap on uploads, not on the schedule: if the schedule produces more than five films a day the
 * backlog grows rather than clears, and that is a schedule decision, not a queue one.
 */
export const YOUTUBE_UPLOADS_PER_QUOTA_DAY = 5;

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

/** Uploads this quota day has already spent, counted from the rows that carry a YouTube id. */
export async function youtubeUploadsUsedSince(dayStart: Date): Promise<number> {
  const rows = await supabaseServerAdminRequest<Array<{ id: string }>>(
    "/rest/v1/social_publish_queue?select=id" +
      "&metadata->platformResults->youtube->>ok=eq.true" +
      "&published_at=gte." + encodeURIComponent(dayStart.toISOString()) +
      "&limit=200",
  );
  return (rows ?? []).length;
}

/**
 * Move every row that still wants YouTube onto the next quota day.
 *
 * Deferred, not failed: the row keeps its platform list and its metadata, gains the reason, and comes
 * back tomorrow. A row that has already spent part of its life in the queue is not made worse by one
 * more day, and the alternative is an upload that dies on a quota error at the moment it matters.
 */
export async function deferYoutubeRowsToNextQuotaDay(input: {
  nextDayStart: Date;
  reason: string;
  now?: Date;
}): Promise<number> {
  const now = input.now ?? new Date();
  const rows = await supabaseServerAdminRequest<Array<{ id: string; metadata: unknown }>>(
    "/rest/v1/social_publish_queue?select=id,metadata" +
      "&status=in.(queued,partial)" +
      "&target_platforms=cs.{youtube}" +
      "&scheduled_at=lt." + encodeURIComponent(input.nextDayStart.toISOString()) +
      "&limit=100",
  );
  let moved = 0;
  for (const row of rows ?? []) {
    const metadata = row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
      ? row.metadata as Record<string, unknown>
      : {};
    const next = await supabaseServerAdminRequest<Array<{ id: string }>>(
      "/rest/v1/social_publish_queue?id=eq." + encodeURIComponent(row.id) + "&select=id",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({
          scheduled_at: input.nextDayStart.toISOString(),
          metadata: {
            ...metadata,
            deferredBy: "youtube-quota-cap",
            deferredReason: input.reason,
            deferredAt: now.toISOString(),
          },
        }),
      },
    );
    if ((next ?? []).length) moved += 1;
  }
  return moved;
}
