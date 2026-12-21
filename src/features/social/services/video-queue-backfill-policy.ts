/**
 * What may be enqueued for publishing from a video generation request that was never queued.
 *
 * The queue row is normally a by-product of the render: `queueSocialItems` runs immediately after a
 * film is made, so a request that was approved without ever going through that path has no row and
 * nothing that would ever create one. That is the stock this backfill exists for.
 *
 * The refusals are here rather than in the script so they can be tested without a database, and so
 * the reason a request was skipped is one string that a report can print verbatim.
 */
export type BackfillCandidate = {
  id: string;
  status: string | null;
  video_url: string | null;
  content: Record<string, unknown> | null;
};

export function backfillRefusalReason(candidate: BackfillCandidate): string | null {
  if (!candidate.id) return "the request has no id";
  if (candidate.status !== "completed") {
    return `the request is ${candidate.status ?? "without a status"}, and only a completed request has a film to publish`;
  }
  if (!candidate.video_url || !candidate.video_url.trim()) {
    return "the request has no video_url, so there is nothing to publish";
  }
  const approval = candidate.content?.approvalStatus;
  if (approval !== "approved") {
    return `the request's approvalStatus is ${String(approval ?? "missing")}, and the publisher refuses anything that is not approved`;
  }
  return null;
}

export function isBackfillQueueable(candidate: BackfillCandidate): boolean {
  return backfillRefusalReason(candidate) === null;
}

/** One queue row that already points at a film. Only the fields the refusal names are read. */
export type ExistingQueueRow = { id: string; status: string | null };

/**
 * A request that already has a queue row must not get a second one.
 *
 * The enqueue path dedupes on `automation_key`, and that is not the same key as the film: a request
 * whose automation_key was edited, or whose first row was written under a different key, has a row the
 * automation key no longer names, and the enqueue path would then write a second one. `content_id` is
 * the identity of the film, so it is the identity this guard uses.
 *
 * Every status refuses, deliberately. A published row means the film is already out, a queued or
 * processing row means it is about to be, and a failed one is a row a person has to look at rather than
 * a reason to make a second. In all four cases a second row is the same film twice on the channel,
 * which is the one mistake this queue exists to prevent.
 */
export function duplicateQueueRefusal(existing: readonly ExistingQueueRow[]): string | null {
  const row = existing[0];
  if (!row) return null;
  const others = existing.length > 1 ? `, and ${existing.length - 1} more` : "";
  return `the request already has a queue row (${row.id}, status ${row.status ?? "unknown"}${others}), so a second row would publish the same film twice`;
}

/**
 * Which slot a content type belongs in, in Cairo wall-clock minutes from midnight.
 *
 * Two quran and two adhkar a day, morning and evening, is the quota this policy chose. It is ours and
 * not his: what he asked for is four posts a day (Telegram 44995136), and which four is the shape this
 * policy gave them. An adhkar film in the 08:00 slot is not that shape, and a week of it is not what
 * the four slots were arranged for. The scheduler's own mapping is the eventual home for this rule;
 * until it enforces it, a backfill must not be the way the types drift across slots.
 */
export const SLOT_MINUTES_BY_CATEGORY: Record<string, readonly number[]> = {
  adhkar: [390, 1080], // 06:30 and 18:00 Cairo
  quran: [480, 1200], // 08:00 and 20:00 Cairo
};

const CAIRO_CLOCK = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * The Cairo wall-clock minute of an instant.
 *
 * This was a flat +120 minutes, with a comment saying Cairo is UTC+2 in winter. Egypt observes daylight
 * saving again, so from the last Friday of April to the last Thursday of October Cairo is UTC+3 and every
 * correctly scheduled summer slot read an hour late, which refused it: the guard would have rejected
 * every 06:30 adhkar film all summer with a message naming the right rule and the wrong clock. The
 * timezone database is the authority, so the minute is read from it rather than from a constant.
 */
function cairoMinuteOfDay(at: Date): number {
  const parts = Object.fromEntries(CAIRO_CLOCK.formatToParts(at).map((part) => [part.type, part.value]));
  // Some engines answer "24" at midnight when hourCycle is h23.
  return (Number(parts.hour) % 24) * 60 + Number(parts.minute);
}

export function slotTypeMismatch(category: string, scheduledAtIso: string): string | null {
  const allowed = SLOT_MINUTES_BY_CATEGORY[category];
  if (!allowed) return null; // categories with no rule are not constrained by this
  const at = new Date(scheduledAtIso);
  if (Number.isNaN(at.getTime())) return `scheduled_at is not a date: ${scheduledAtIso}`;
  const cairoMinutes = cairoMinuteOfDay(at);
  if (allowed.includes(cairoMinutes)) return null;
  const hh = String(Math.floor(cairoMinutes / 60)).padStart(2, "0");
  const mm = String(cairoMinutes % 60).padStart(2, "0");
  return `a ${category} film belongs in ${allowed.map((m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`).join(" or ")} Cairo, and ${hh}:${mm} is not one of them`;
}
