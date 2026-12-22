/**
 * Which queued YouTube uploads the dead-link repair pass must leave quota for.
 *
 * The repair pass spends 50 units per video it edits out of the 10,000-unit shared daily quota. It
 * reserves room for the uploads still owed before it spends anything - and that reserve used to be
 * 1,600 units per upload, on the belief that videos.insert drew on the same pool.
 *
 * IT DOES NOT, ANY MORE. Google's own quota calculator (developers.google.com/youtube/data/
 * determine_quota_cost, read 2026-12-20) states that a project with the YouTube Data API enabled gets
 * separate daily allowances: 100 search.list calls, 100 videos.insert calls, and 10,000 units shared by
 * every other method. videos.insert therefore spends ZERO of the shared pool, and reserving 1,600 for
 * each pending upload reserved a budget uploads never touch: on 20 December 2026 seven owed uploads
 * reserved 11,600 against a 9,000 budget, so the pass stood down before it could even list the channel.
 * Three days of zero repairs was the cost of one obsolete constant.
 *
 * The rule used to be "every row in social_publish_queue that is queued or
 * processing and targets YouTube", which was right while the queue held a day's
 * uploads. It stopped being right when the publisher started scheduling days
 * ahead and when a held row parked its scheduled_at at 2099: on 17 December 2026
 * eight rows reserved 8 x 1,600 + 400 = 13,200 units, more than the whole daily
 * quota, so the pass stood down and would have stood down every day after. The
 * defect was the reserve, not the queue.
 *
 * Two facts make the narrower rule the correct one:
 *
 *  - YouTube's quota day ends at midnight Pacific, not at midnight UTC and not
 *    24 hours from now. An upload scheduled 04:30 UTC tomorrow falls inside the
 *    quota day that is running now (it ends 08:00 UTC in winter), so it must be
 *    reserved; one scheduled 14:00 UTC tomorrow belongs to the next quota day and
 *    must not be, because today's spend cannot touch it.
 *  - A row that already carries a successful YouTube result is not going to
 *    upload again. Reserving for it reserves for work that has happened.
 */
/**
 * What an upload costs the SHARED 10,000-unit pool: nothing, since videos.insert has its own daily
 * allowance (see the note above). Kept as a named constant rather than deleted so the number has one
 * home if Google ever folds uploads back into the shared pool.
 */
export const UPLOAD_SHARED_QUOTA_UNITS = 0;

/** Held back for the pass's own listing calls and for rounding, whatever the upload side does. */
export const RESERVE_MARGIN_UNITS = 400;

/**
 * A ceiling on the whole reserve, so a runaway queue cannot make the pass unreachable again.
 *
 * At today's cost of zero this ceiling does not bind - the reserve is the margin - and that is the
 * point: it exists for the day the per-upload cost stops being zero, which is exactly the change that
 * caused this. The test drives a non-zero cost through it to prove it binds when it has to.
 */
export const UPLOAD_RESERVE_MAX_UNITS = 2_000;

export type QueuedUploadRow = {
  id: string;
  status?: string | null;
  scheduled_at?: string | null;
  published_at?: string | null;
  metadata?: unknown;
};

export type UploadReserve = {
  /** Rows the queue returned, before any filtering. */
  seen: number;
  /** Rows that will spend upload quota inside the current quota day. */
  reserving: number;
  /** Units held back: reserving x 1,600 + the margin. */
  reservedForUploads: number;
  /** When the current YouTube quota day ends, as an instant. */
  quotaDayEndsAt: string;
  /** Why each non-reserving row was left out, so a run can be read without the database. */
  ignored: Array<{ id: string; reason: "already-published" | "due-after-quota-reset" }>;
};

const PACIFIC = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

function pacificHourMinute(instant: Date): string {
  const parts = PACIFIC.formatToParts(instant);
  const hour = parts.find((part) => part.type === "hour")?.value ?? "";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "";
  return hour + ":" + minute;
}

/**
 * The next instant at which YouTube's daily quota resets: the next midnight in
 * Pacific time. Found by walking forward in quarter hours rather than by adding a
 * fixed offset, so it stays right across the two daylight-saving changes instead
 * of drifting an hour twice a year.
 */
export function nextQuotaReset(now: Date): Date {
  const step = 15 * 60 * 1000;
  const start = Math.floor(now.getTime() / step) * step;
  for (let offset = 0; offset <= 26 * 60 * 60 * 1000; offset += step) {
    const candidate = new Date(start + offset);
    if (candidate.getTime() <= now.getTime()) continue;
    if (pacificHourMinute(candidate) === "00:00") return candidate;
  }
  // Unreachable: every day has exactly one midnight in Pacific time.
  throw new Error("No Pacific midnight found within 26 hours of " + now.toISOString());
}

function youtubeResultSucceeded(row: QueuedUploadRow): boolean {
  const metadata = row.metadata;
  if (!metadata || typeof metadata !== "object") return false;
  const results = (metadata as { platformResults?: Record<string, { ok?: unknown }> }).platformResults;
  if (!results || typeof results !== "object") return false;
  return results.youtube?.ok === true;
}

/**
 * Decide the upload reserve for one repair run.
 *
 * A `processing` row is spending quota right now, so it always reserves. A
 * `queued` row reserves when it is due before the current quota day ends.
 */
export function reserveForUploads(
  rows: QueuedUploadRow[],
  now: Date,
  options: { unitsPerUpload?: number; maxUnits?: number } = {},
): UploadReserve {
  const quotaDayEndsAt = nextQuotaReset(now);
  const ignored: UploadReserve["ignored"] = [];
  let reserving = 0;

  for (const row of rows) {
    if (row.status === "processing") {
      reserving += 1;
      continue;
    }
    if (youtubeResultSucceeded(row)) {
      ignored.push({ id: row.id, reason: "already-published" });
      continue;
    }
    if (!row.scheduled_at) {
      // No schedule means "as soon as the publisher reaches it", which is inside
      // the current quota day by definition.
      reserving += 1;
      continue;
    }
    const due = new Date(row.scheduled_at);
    if (Number.isNaN(due.getTime())) {
      // A schedule that cannot be read is not evidence it is far away. Reserve.
      reserving += 1;
      continue;
    }
    if (due.getTime() < quotaDayEndsAt.getTime()) reserving += 1;
    else ignored.push({ id: row.id, reason: "due-after-quota-reset" });
  }

  const unitsPerUpload = Number.isFinite(options.unitsPerUpload) ? Number(options.unitsPerUpload) : UPLOAD_SHARED_QUOTA_UNITS;
  const maxUnits = Number.isFinite(options.maxUnits) ? Number(options.maxUnits) : UPLOAD_RESERVE_MAX_UNITS;
  return {
    seen: rows.length,
    reserving,
    reservedForUploads: Math.min(Math.max(0, maxUnits), reserving * Math.max(0, unitsPerUpload) + RESERVE_MARGIN_UNITS),
    quotaDayEndsAt: quotaDayEndsAt.toISOString(),
    ignored,
  };
}
