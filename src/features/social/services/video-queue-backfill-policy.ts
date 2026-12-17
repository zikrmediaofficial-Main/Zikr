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

/**
 * Which slot a content type belongs in, in Cairo wall-clock minutes from midnight.
 *
 * The owner asked for two quran and two adhkar a day, morning and evening. An adhkar film in the
 * 08:00 slot is not that schedule, and a week of it is not what he described. The scheduler's own
 * mapping is the eventual home for this rule; until it enforces it, a backfill must not be the way
 * the types drift across slots.
 */
export const SLOT_MINUTES_BY_CATEGORY: Record<string, readonly number[]> = {
  adhkar: [390, 1080], // 06:30 and 18:00 Cairo
  quran: [480, 1200], // 08:00 and 20:00 Cairo
};

const CAIRO_OFFSET_MINUTES = 120; // Cairo is UTC+2 in winter; the schedule table is the authority

export function slotTypeMismatch(category: string, scheduledAtIso: string): string | null {
  const allowed = SLOT_MINUTES_BY_CATEGORY[category];
  if (!allowed) return null; // categories with no rule are not constrained by this
  const at = new Date(scheduledAtIso);
  if (Number.isNaN(at.getTime())) return `scheduled_at is not a date: ${scheduledAtIso}`;
  const cairoMinutes = (at.getUTCHours() * 60 + at.getUTCMinutes() + CAIRO_OFFSET_MINUTES) % (24 * 60);
  if (allowed.includes(cairoMinutes)) return null;
  const hh = String(Math.floor(cairoMinutes / 60)).padStart(2, "0");
  const mm = String(cairoMinutes % 60).padStart(2, "0");
  return `a ${category} film belongs in ${allowed.map((m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`).join(" or ")} Cairo, and ${hh}:${mm} is not one of them`;
}
