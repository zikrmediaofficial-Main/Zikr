/**
 * Fails loudly when publishing goes quiet.
 *
 * Publishing is drained by two triggers: the publisher's own GitHub schedule,
 * which GitHub delivers far less often than its cron asks, and the app's
 * five-minute external trigger. If both stop, nothing announces it and the
 * channel simply stops posting. This guard reads the queue itself: a row that
 * has been due for more than STALL_GRACE_MINUTES and is still queued, or a
 * queue with no publish in STALL_SILENCE_HOURS, is a stall.
 *
 * On a stall it alerts on the same webhook and email the queue alerts already
 * use, asks for one publisher run as a self-heal, and exits non-zero so the
 * failed run is visible in Actions too. It never publishes anything itself.
 *
 * It also alerts on the first publish attempt whose platform rejected the stored
 * credential: invalid_grant, an expired page token, a 401. Those are the
 * failures that do not heal on their own. The publisher retries, gets the same
 * answer, and every run reports success while nothing publishes, which is how a
 * dead YouTube token went unnoticed for hours on 2026-12-16. A transient error
 * (a timeout, a 502, a rate limit) deliberately does not alert: it usually
 * clears on the next attempt, and an alarm that fires on it is an alarm people
 * turn off. Everything that is not auth-class stays under the stall rule below.
 */
import "../ci-fetch-header.mjs"; // sends the CI header the canonical host skips on

import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { installQueueBackend } from "../lib/install-queue-backend";
import { loadVideoPublishSlots } from "../../src/features/social/services/video-publish-slots";
import { isAuthBlocked, type SocialPlatform } from "../../src/features/social/services/platform-availability";
import { describeRetiredRows } from "../../src/features/social/services/queue-retirement";
import { cachePurgeFailureIsLive, readCachePurgeFailure } from "../../src/features/social/services/cache-purge-failure";
import { readDeployShipment, type DeployShipment } from "../../src/features/social/services/deploy-shipment";
import { evaluateDeployLag, planDeployLagPersistence, readDeployLagStateResult, readServedCommit, writeDeployLagState, type DeployLagVerdict } from "../../src/features/social/services/deploy-lag";

type QueueRow = { id: string; title?: string | null; scheduled_at: string | null; video_url?: string | null; metadata?: Record<string, unknown> | null };
type PublishedRow = { published_at: string | null };
type FailedRow = { id: string; title?: string | null; status?: string | null; updated_at?: string | null; metadata?: unknown };
/**
 * A content publish that failed.
 *
 * The publisher sets a row to failed with the thrown reason and never looks at it again - the claim
 * query only takes status='queued' - and this guard counted only queued rows, so a failed row sat in
 * the queue reading as healthy. On 2026-12-31 there were ten, four of them films whose slot had come
 * and gone, and nothing retried them and nothing said so. A failed row is a person's work now: it is
 * named here with its own reason.
 */
type FailedContentRow = { id: string; content_table?: string | null; content_id?: string | null; error_message?: string | null; updated_at?: string | null };

/**
 * The sentence a run carries about failed content publishes, or null when there are none.
 *
 * Pure, so the verdict's wording is asserted without a database: an unreadable list and an empty one
 * are the same shape and opposite meanings, and the difference has to survive in the words.
 */
/**
 * The rows that have been refused longer than the threshold, so the run turns red.
 *
 * Age comes from the row's own updated_at, which is the only honest clock on it: error_message is a
 * sentence for a person and carries no time. A row with no updated_at has an unknown age, and unknown
 * is not "over the line" - it is reported in the issue as unknown and left for a person to look at.
 */
export function failedRowsOverAge(
  rows: readonly FailedContentRow[],
  now: number,
  hours: number = FAILED_CONTENT_RED_AFTER_HOURS,
): FailedContentRow[] {
  return rows.filter((row) => {
    if (!row.updated_at) return false;
    const updated = Date.parse(row.updated_at);
    if (!Number.isFinite(updated)) return false;
    return (now - updated) / 3_600_000 >= hours;
  });
}

export function describeFailedContentRows(
  rows: readonly FailedContentRow[],
  readError: string | null,
): string | null {
  if (readError) return "the failed content rows could not be read (" + readError + ")";
  if (rows.length === 0) return null;
  return rows.length + " content publish row(s) failed and nothing retries them";
}

export type StallInput = {
  // scheduled_at is nullable in the table: a queued row may carry no scheduled time at all, and
  // such a row is never overdue here. That is one reason an empty lateRows cannot be read as health.
  // metadata travels with the row so the rule can see a deferral history: a declined row keeps its
  // place in the queue and moves its time forward, which is why it is invisible to a rule that only
  // reads scheduled_at.
  queued: Array<{ id: string; scheduled_at: string | null; title?: string | null; metadata?: unknown }>;
  now: number;
  graceMinutes: number;
  silenceHours: number;
  lastPublishedAt: number;
  // The most recent scheduled slot at or before now, from the publish schedule. null or absent means
  // the schedule could not be read this run, and then the deferral rule falls back to the fixed
  // threshold instead of pretending the calendar was clear.
  lastSlotAt?: number | null;
};

/**
 * The rule, kept separate from the I/O so it can be tested: a row that has been
 * due for longer than the grace period is a stall, and a queue that has not
 * published anything for longer than the silence window is a stall too. An
 * empty queue is never a stall: there is nothing to publish.
 *
 * The rule also says WHICH stall it is, because the two have different owners:
 *
 *   publisher_stuck - rows are past due and still queued, so the publisher is not draining what it
 *                     was given. Somebody has to look at the publisher.
 *   nothing_due     - nothing is past due. The publisher was right to publish nothing, and the
 *                     fault is upstream: the pipeline is not producing rows to publish.
 *
 * AN EMPTY lateRows IS NOT HEALTH. The publisher can decline a slot without failing the row: it
 * pushes scheduled_at six hours forward and keeps the row queued (markSlotDeferred in
 * social-publishing.ts). A row treated that way comes due, slides, comes due again, and is never
 * more than 90 minutes past due, so lateRows stays empty for as long as the deferral continues.
 * That is how publishing went 24 hours with three queued rows, nothing overdue, and a guard that
 * reported nothing due every hour. Read deferredQueuedRows and earliestQueuedScheduledAt beside
 * lateRows, and read a move in earliestQueuedScheduledAt between two checks as the signature.
 */
/**
 * The run summary, so the verdict is on the Actions run page and not only in the log.
 *
 * A red run says "something is wrong" and nothing else. The reason, the counts and the kind live
 * in one JSON line in the log, which nobody opens from the Actions list; the summary file is what
 * GitHub renders under the run, so it is the first place a person looks. A green run gets a line
 * too: "nothing due" and "healthy" are different answers and the difference is the whole point of
 * the kind.
 *
 * Written only when GitHub provides the file, and a failure to write it is logged and ignored:
 * the guard's verdict must never depend on the reporting of its verdict.
 */
export function appendRunSummary(markdown: string, path: string | undefined = process.env.GITHUB_STEP_SUMMARY): void {
  if (!path) return;
  try {
    appendFileSync(path, markdown.endsWith("\n") ? markdown : markdown + "\n");
  } catch (error) {
    console.error("[publish-stall-guard] could not write the run summary: " + (error instanceof Error ? error.message : String(error)));
  }
}

export type StallKind = "publisher_stuck" | "publisher_declining" | "nothing_due" | "healthy";

/**
 * How long a queue may go without publishing anything while rows are being declined before that is
 * a stall. Six hours is exactly how far a declined row is pushed, so six hours with a decline in the
 * queue and nothing published is one full deferral cycle that produced nothing.
 */
export const DEFERRAL_SILENCE_HOURS = 6;

/** True when the publisher has declined this row at least once and pushed it forward. */
function metadataOf(row: { metadata?: unknown }): Record<string, unknown> | null {
  return row.metadata && typeof row.metadata === "object" ? (row.metadata as Record<string, unknown>) : null;
}

function carriesDeferral(row: { metadata?: unknown }): boolean {
  const metadata = metadataOf(row);
  if (!metadata) return false;
  const slots = metadata.deferredSlots;
  if (Array.isArray(slots) && slots.length > 0) return true;
  // The YouTube quota cap declines a row as deferredAt / deferredReason / deferredPlatforms, not as a
  // deferredSlots history, so a row it declined read as undeferred here and the guard reported "no
  // reason recorded" about a row whose reason was one field away. Both shapes are deferrals.
  return typeof metadata.deferredAt === "string" && metadata.deferredAt.trim() !== "";
}

/**
 * Why a queued row is not moving, in the row's own words.
 *
 * A row blocked for manual reconciliation says so in metadata.manualReconciliationPlatforms, and its
 * platform results say the remote outcome is unknown. None of that was printed: the guard read
 * error_message, which is null, and told the reader "no reason recorded on the row" - pointing away
 * from the cause on the one night it mattered. A stall report that cannot name the block is a mystery
 * with a timestamp on it.
 */
export function queuedRowReason(row: { metadata?: unknown }): string | null {
  const metadata = metadataOf(row);
  if (!metadata) return null;
  const reconciliation = metadata.manualReconciliationPlatforms;
  if (Array.isArray(reconciliation) && reconciliation.length > 0) {
    const platforms = reconciliation.map(String).join(", ");
    const results = metadata.platformResults;
    let since = "";
    if (results && typeof results === "object") {
      for (const value of Object.values(results as Record<string, unknown>)) {
        const interruptedAt = value && typeof value === "object" ? (value as Record<string, unknown>).interruptedAt : null;
        if (typeof interruptedAt === "string") { since = " since " + interruptedAt; break; }
      }
    }
    return "blocked for manual reconciliation on " + platforms + since
      + " (a provider request was in flight when the worker stopped, so the remote outcome is unknown)";
  }
  const deferredReason = typeof metadata.deferredReason === "string" ? metadata.deferredReason.trim() : "";
  if (deferredReason) {
    const by = typeof metadata.deferredBy === "string" ? metadata.deferredBy : "the publisher";
    return "deferred by " + by + ": " + deferredReason;
  }
  const approval = metadata.approvalDeferredPlatforms;
  if (Array.isArray(approval) && approval.length > 0) return "waiting for approval on " + approval.map(String).join(", ");
  const unavailable = metadata.unavailablePlatforms;
  if (Array.isArray(unavailable) && unavailable.length > 0) return "no usable surface on " + unavailable.map(String).join(", ");
  return null;
}

/**
 * The earliest scheduled_at among queued rows, or null when no queued row carries a scheduled time.
 * A value that moves forward six hours between hourly reads is the deferral signature.
 */
export function earliestQueuedScheduledAt(queued: readonly QueueRow[]): string | null {
  let earliest = Number.POSITIVE_INFINITY;
  for (const row of queued) {
    if (!row.scheduled_at) continue;
    const at = Date.parse(row.scheduled_at);
    if (Number.isFinite(at) && at < earliest) earliest = at;
  }
  return Number.isFinite(earliest) ? new Date(earliest).toISOString() : null;
}

/**
 * The queued rows that point at nothing: no video_url, or the media census marked them
 * sourceMediaMissing. The publisher's approval gate skips these silently (social-publishing.ts:
 * `if (!item.content_id || !item.video_url) continue`), so they are never claimed, never deferred,
 * and never overdue - they just sit in the count. On 2026-12-17 three of these read as a publisher
 * stall for nine hours after their media was retired at 02:26Z.
 */
export function retiredQueuedRows(queued: readonly QueueRow[]): QueueRow[] {
  return queued.filter((row) => {
    const videoUrl = typeof row.video_url === "string" ? row.video_url.trim() : "";
    return videoUrl.length === 0 || row.metadata?.sourceMediaMissing === true;
  });
}

/**
 * How many queued rows carry a deferral history.
 *
 * Non-zero means the publisher declined a slot at least once for that row and pushed it forward.
 * lateRows empty beside a non-zero count here is the deferral, not a healthy queue.
 *
 * This reads carriesDeferral rather than metadata.deferredSlots directly. It used to duplicate the
 * check, and when the quota cap began declining rows as deferredAt it kept counting only the old
 * shape, so the number this function exists to report under-reported the thing it names.
 */
export function countDeferredQueuedRows(queued: readonly QueueRow[]): number {
  return queued.filter((row) => carriesDeferral(row)).length;
}

/**
 * A publish slot as video_publish_slots holds it: minute_of_day in Africa/Cairo, and the weekdays it
 * belongs to (empty or all seven means every day).
 */
export type PublishSlot = { hour: number; minute: number; daysOfWeek?: readonly number[]; id?: string };

/** A queue row, reduced to what slot coverage needs. Status is deliberately not part of it. */
export type SlotRow = { id?: string; scheduled_at?: string | null; published_at?: string | null; status?: string | null };

/**
 * SLOTS THAT PASSED WITH NOTHING SCHEDULED FOR THEM ARE A DIFFERENT FAILURE FROM A STALL, and the
 * lateness rule cannot see them. On 2026-12-18 the Friday 16:00 Cairo slot produced nothing: no row
 * was overdue, so the guard was green, and the channel went quiet with every light green. A guard
 * that measures lateness answers "was something due and not published" and stays silent on "was
 * anything due at all". This answers the second question, separately, with its own issue title.
 *
 * The unit is the slot, not the row: a row scheduled for a slot counts as covering it whatever its
 * status, because a published row has left the queue and would otherwise read as an empty slot.
 */
export const SLOT_TITLE_PREFIX = "STALL: a publish slot passed with no row";

/**
 * A guard that could not read the queue is not a guard that found nothing.
 *
 * This title exists because on 2026-12-18 the queue read aborted, the script died with "Failed to
 * run: This operation was aborted", and for that run the alarm was dark with no issue, no annotation
 * and no sentence saying so. Three verdicts now, three titles: publishing stopped, a slot passed
 * empty, and the guard could not read.
 */
export const UNREADABLE_TITLE_PREFIX = "STALL: the guard could not read the queue";

/** The sentence a run prints when its own read failed. Kept pure so it can be asserted. */
export function describeUnreadableQueue(detail: string): string {
  return (
    "The stall guard could not read the publish queue (" + detail + "). It has no verdict: this is " +
    "not a stall and not a healthy queue, and no STALL issue is closed on it. Check the database and " +
    "the next run will report normally."
  );
}

type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

/** The wall clock in `timeZone` at that instant, as numbers. */
export function zonedParts(ms: number, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(ms));
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
  // Intl renders midnight as 24 in some engines; either way it is the same day's first hour.
  const hour = value("hour") % 24;
  return { year: value("year"), month: value("month"), day: value("day"), hour, minute: value("minute"), second: value("second") };
}

/** Minutes the zone is ahead of UTC at that instant (Cairo is 120, or 180 under summer time). */
export function offsetMinutes(ms: number, timeZone: string): number {
  const parts = zonedParts(ms, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return Math.round((asUtc - ms) / 60_000);
}

/** The UTC instant of a local wall-clock time. Two passes settle a daylight-saving boundary. */
export function instantForLocal(
  year: number,
  month: number,
  day: number,
  minutesOfDay: number,
  timeZone: string,
): number {
  const asIfUtc = Date.UTC(year, month - 1, day, 0, 0, 0) + minutesOfDay * 60_000;
  let instant = asIfUtc - offsetMinutes(asIfUtc, timeZone) * 60_000;
  instant = asIfUtc - offsetMinutes(instant, timeZone) * 60_000;
  return instant;
}

/** Every slot occurrence inside [fromMs, toMs], oldest first. */
export function slotOccurrences(
  slots: readonly PublishSlot[],
  fromMs: number,
  toMs: number,
  timeZone: string,
): Array<{ at: number; minutesOfDay: number; slotId?: string }> {
  const occurrences: Array<{ at: number; minutesOfDay: number; slotId?: string }> = [];
  if (!slots.length || !(toMs >= fromMs)) return occurrences;
  // Walk local calendar days from a day before the window to a day after it: a slot at 23:50 Cairo is
  // 21:50Z, and a window edge in UTC is never the same day as its local date.
  const first = zonedParts(fromMs - 36 * 3_600_000, timeZone);
  const startDay = Date.UTC(first.year, first.month - 1, first.day);
  for (let dayOffset = 0; dayOffset < 5; dayOffset += 1) {
    const day = new Date(startDay + dayOffset * 86_400_000);
    const year = day.getUTCFullYear();
    const month = day.getUTCMonth() + 1;
    const date = day.getUTCDate();
    const weekday = day.getUTCDay();
    for (const slot of slots) {
      const days = slot.daysOfWeek;
      if (days && days.length > 0 && days.length < 7 && !days.includes(weekday)) continue;
      const minutesOfDay = slot.hour * 60 + slot.minute;
      const at = instantForLocal(year, month, date, minutesOfDay, timeZone);
      if (at < fromMs || at > toMs) continue;
      occurrences.push({ at, minutesOfDay, ...(slot.id ? { slotId: slot.id } : {}) });
    }
  }
  return occurrences.sort((left, right) => left.at - right.at);
}

/**
 * Slot coverage, in three states rather than two.
 *
 * COVERED means the slot was planned: a queue row was scheduled for it, or a video generation request
 * carries its `publish_slot_id` for that slot's day. UNCOVERED means nothing was planned for it.
 * UNJUDGED means the record cannot answer the question at all, and it is its own state on purpose.
 *
 * Why three. Publishing nulls `scheduled_at` on success (src/features/social/services/social-publishing.ts
 * writes `status: published, published_at, scheduled_at: null` in one PATCH), so a covered slot's queue
 * row stops carrying its slot time the moment it works. The record that survives is
 * `video_generation_requests.publish_slot_id`, written at dispatch and stamped by minute of day for
 * films made outside the scheduler. But that column arrived on 2026-12-14, rows older than it and rows
 * with a null `content_id` have no stamp, and `on delete set null` drops it when a slot definition is
 * deleted. A slot whose evidence predates the stamp is not evidence of a defect: calling missing
 * evidence a failure is the same mistake as calling a late publish a cover, pointed the other way. So
 * it is reported as unjudged, with its reason, and it never opens an issue.
 *
 * A publish never covers a slot by itself. The alarm asks whether anything was ever planned, and a
 * film created and published at once fills the channel while leaving the slot empty - which is how
 * #1128 closed on a row that published 1m51s after its slot with nothing scheduled for it. Such a
 * publish is recorded as a late publish and named in the issue body: an outcome with no plan.
 */
export type SlotRequest = { publish_slot_id?: string | null; created_at?: string | null; status?: string | null };

/**
 * How long after its slot a request may still be running before "planned" stops counting as "in
 * flight" and starts counting as a miss.
 *
 * The distinction exists because of what the #1260 skip-counter regression looked like from here: a
 * request was created for every slot, so every slot read as planned, and nothing was ever produced.
 * A slot that was planned and never produced is a dead factory, and calling it covered is how a
 * guard reports health while the thing it watches is dead.
 *
 * The window is the false-positive guard. A request younger than this may simply not have finished,
 * and an in-flight film is neither coverage nor a miss - judging it either way invents an answer the
 * data does not have. Ninety minutes is the longest a scheduled film has been observed to take from
 * dispatch to completion (the stamped programme films on 17-18 December ran 22 to 64 minutes),
 * rounded up, and it deliberately matches the publish cover window so a slot cannot stay "in flight"
 * for longer than a late publish could still fill it.
 */
export const SLOT_IN_FLIGHT_GRACE_MINUTES = 90;

export type SlotState = {
  at: string;
  minutesOfDay: number;
  slotId: string | null;
  /**
   * Three answers, not two. "covered" means something was planned AND produced, or a row kept the
   * slot's time. "planned_never_produced" means a request was created for the slot and is past the
   * grace window without completing - the factory is dead while the plan looks healthy.
   * "in_flight" means that request is younger than the window and may still finish, so it is neither.
   */
  state: "covered" | "uncovered" | "unjudged" | "in_flight" | "planned_never_produced";
  rowsAtSlot: number;
  stampedRequests: number;
  plannedRequests: number;
  latePublishes: string[];
  unjudgedReason?: string;
  note?: string;
  plannedStatuses?: string[];
};

export function slotCoverageStates(input: {
  slots: readonly PublishSlot[];
  rows: readonly SlotRow[];
  requests?: readonly SlotRequest[];
  fromMs: number;
  toMs: number;
  timeZone: string;
  toleranceMinutes?: number;
  coverMinutes?: number;
  /** Overrides SLOT_IN_FLIGHT_GRACE_MINUTES. Present so the tests can pin the boundary. */
  inFlightGraceMinutes?: number;
  /**
   * Before this instant the stamp did not exist, so a slot with no queue row is unjudged rather than
   * uncovered. Defaults to the day the column was added.
   */
  stampFloorMs?: number;
}): SlotState[] {
  const toleranceMs = (input.toleranceMinutes ?? 5) * 60_000;
  // How late a publish may be and still be attributed to a slot. It is a DEADLINE, not a radius: each
  // publish belongs to the latest slot at or before it, and no other. A radius would let one publish
  // cover two slots - the 06:30 and 08:00 Cairo slots are exactly 90 minutes apart, so a publish at
  // 08:00 would cover both at the boundary and an empty 06:30 slot would read as filled by its
  // neighbour's success.
  const coverMs = (input.coverMinutes ?? 90) * 60_000;
  // 2026-12-17T03:22:20Z is the first stamp that exists in the table. The column arrived on 14 December
  // but nothing carried it until the 17th, so a floor at the migration date would judge four days of
  // slots on evidence the data does not have. Measured on 2026-12-19: 127 requests all time, 11 stamped;
  // from the 17th the programme films are stamped 4 of 4, 3 of 3 and 4 of 4.
  const stampFloorMs = input.stampFloorMs ?? Date.parse("2026-12-17T03:22:20Z");
  const occurrences = slotOccurrences(input.slots, input.fromMs, input.toMs, input.timeZone);
  // Planned for this slot means scheduled at the slot or inside the tolerance band BEFORE it. The band
  // is deliberately one-sided: a row whose scheduled_at falls after the slot was not planned for it, it
  // is the publisher catching up, and a film created and published at once must not read as a filled
  // slot. A row written a few minutes early still belongs to the slot it was written for.
  const plannedForSlot = (row: SlotRow, slotAt: number): boolean => {
    if (!row.scheduled_at) return false;
    const at = Date.parse(row.scheduled_at);
    return Number.isFinite(at) && at <= slotAt && at >= slotAt - toleranceMs;
  };
  // A stamped request covers the NEXT occurrence of its slot at or after the moment it was created.
  // That is what the stamp means: the scheduler dispatched this film FOR that slot. Matching on the
  // calendar day alone let a request written after a slot cover it, which is the same late-cover defect
  // in another costume; and a request created a day ahead for tomorrow's 06:30 must still count, which
  // a same-day match would lose.
  //
  // A request COVERS its slot only once it has completed. A request that exists and has not completed
  // is a plan, not a product: it is remembered separately and judged by age below. This is the whole
  // difference between "the factory made the film" and "the factory was asked to".
  const coveredByStamp = new Set<number>();
  const plannedByStamp = new Map<number, { createdAt: number; statuses: string[] }>();
  for (const request of input.requests ?? []) {
    const slotId = typeof request.publish_slot_id === "string" ? request.publish_slot_id : "";
    const created = request.created_at ? Date.parse(request.created_at) : Number.NaN;
    if (!slotId || !Number.isFinite(created)) continue;
    for (let index = 0; index < occurrences.length; index += 1) {
      const occurrence = occurrences[index];
      if (occurrence.slotId !== slotId) continue;
      if (occurrence.at < created) continue;
      if (request.status === "completed") {
        coveredByStamp.add(index);
      } else {
        const planned = plannedByStamp.get(index) ?? { createdAt: created, statuses: [] };
        planned.createdAt = Math.min(planned.createdAt, created);
        planned.statuses.push(request.status ?? "unknown");
        plannedByStamp.set(index, planned);
      }
      break;
    }
  }
  const inFlightGraceMs = (input.inFlightGraceMinutes ?? SLOT_IN_FLIGHT_GRACE_MINUTES) * 60_000;
  const states: SlotState[] = [];
  for (let occurrenceIndex = 0; occurrenceIndex < occurrences.length; occurrenceIndex += 1) {
    const occurrence = occurrences[occurrenceIndex];
    let rowsAtSlot = 0;
    const latePublishes: string[] = [];
    for (const row of input.rows) {
      if (plannedForSlot(row, occurrence.at)) {
        // The row is the plan, and the plan is what this alarm is about: a published row has left the
        // queue and still proves the slot was planned when it kept its time.
        rowsAtSlot += 1;
        continue;
      }
      if (!row.published_at) continue;
      const published = Date.parse(row.published_at);
      if (!Number.isFinite(published)) continue;
      // The publish belongs to the latest slot at or before it, and only inside the cover window.
      if (published < occurrence.at || published > occurrence.at + coverMs) continue;
      latePublishes.push(new Date(published).toISOString());
    }
    const stampedRequests = coveredByStamp.has(occurrenceIndex) ? 1 : 0;
    const planned = plannedByStamp.get(occurrenceIndex);
    const base = {
      at: new Date(occurrence.at).toISOString(),
      minutesOfDay: occurrence.minutesOfDay,
      slotId: occurrence.slotId ?? null,
      rowsAtSlot,
      stampedRequests,
      plannedRequests: planned ? planned.statuses.length : 0,
      latePublishes,
    };
    if (rowsAtSlot > 0 || stampedRequests > 0) {
      states.push({ ...base, state: "covered" });
      continue;
    }
    if (planned) {
      const ageMs = input.toMs - occurrence.at;
      if (ageMs < inFlightGraceMs) {
        states.push({
          ...base,
          state: "in_flight",
          plannedStatuses: planned.statuses,
          note:
            "a request was created for this slot and is younger than the " + Math.round(inFlightGraceMs / 60_000)
            + "-minute in-flight window (" + planned.statuses.join(", ") + "), so it may still finish",
        });
      } else {
        states.push({
          ...base,
          state: "planned_never_produced",
          plannedStatuses: planned.statuses,
          note:
            "a request was created for this slot " + Math.round(ageMs / 60_000) + " minutes ago and never completed ("
            + planned.statuses.join(", ") + "), and the " + Math.round(inFlightGraceMs / 60_000)
            + "-minute in-flight window has passed",
        });
      }
      continue;
    }
    if (occurrence.at < stampFloorMs) {
      states.push({
        ...base,
        state: "unjudged",
        unjudgedReason: "before the slot stamp existed (" + new Date(stampFloorMs).toISOString() + "), and the queue row loses scheduled_at when it publishes",
      });
      continue;
    }
    if (!occurrence.slotId) {
      states.push({
        ...base,
        state: "unjudged",
        unjudgedReason: "the schedule read carried no slot id, so no stamped request could be matched to it",
      });
      continue;
    }
    states.push({ ...base, state: "uncovered" });
  }
  return states;
}

/**
 * The uncovered slots alone, kept because the issue body and the tests read them that way. Anything
 * unjudged is deliberately absent: it is not a failure, and folding it in here would put it on the
 * issue as one.
 */
export function uncoveredSlots(input: Parameters<typeof slotCoverageStates>[0]): Array<{
  at: string;
  minutesOfDay: number;
  rowsAtSlot: number;
  stampedRequests: number;
  latePublishes: string[];
}> {
  return slotCoverageStates(input)
    .filter((slot) => slot.state === "uncovered")
    .map((slot) => ({
      at: slot.at,
      minutesOfDay: slot.minutesOfDay,
      rowsAtSlot: slot.rowsAtSlot,
      stampedRequests: slot.stampedRequests,
      latePublishes: slot.latePublishes,
    }));
}

/**
 * Whether the open slot issue already records this slot.
 *
 * The alarm is about the transition, not the condition: a slot that passed empty stays empty forever,
 * so re-alarming on it every hour is a metronome. The open issue is the durable record, and this is how
 * a run tells "this is news" from "this is the fact already on the board".
 */
export function slotAlreadyRecorded(issueBody: string | null | undefined, slotIso: string): boolean {
  if (!issueBody || !slotIso) return false;
  return issueBody.includes(slotIso);
}

/**
 * The row that covered a slot, and how. Used in the closing comment, so the record says what filled the
 * slot rather than only that it filled.
 *
 * Only a row scheduled for the slot can close it. A publish is deliberately not consulted: a slot that
 * closed on a publish would be closing on the outcome while the plan was missing, which is the defect
 * #1128 closed through on 2026-12-18.
 */
export function coveringRowFor(
  slotAt: number,
  rows: readonly SlotRow[],
  options: { toleranceMinutes?: number } = {},
): { id: string; how: string; at: string } | null {
  const toleranceMs = (options.toleranceMinutes ?? 5) * 60_000;
  for (const row of rows) {
    if (!row.scheduled_at) continue;
    const at = Date.parse(row.scheduled_at);
    // Same one-sided band the coverage rule uses: scheduled for the slot, not after it.
    if (Number.isFinite(at) && at <= slotAt && at >= slotAt - toleranceMs) {
      return { id: row.id ?? "(no id)", how: "scheduled", at: new Date(at).toISOString() };
    }
  }
  return null;
}

/** "16:00" for minute 960, so an issue title reads like a clock. */
export function clockLabel(minutesOfDay: number): string {
  const hour = Math.floor(minutesOfDay / 60);
  const minute = minutesOfDay % 60;
  return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
}

/**
 * How long after a slot starts before a slot with nothing published counts as declined. Two publisher tick
 * cycles: a run that starts at the slot, or the next one fifteen minutes later, still lands inside it.
 */
export const SLOT_DECLINE_TOLERANCE_MINUTES = 30;

export function evaluateStall(input: StallInput) {
  const lateRows = input.queued.filter(
    (row) => Boolean(row.scheduled_at) && Date.parse(row.scheduled_at as string) < input.now - input.graceMinutes * 60_000,
  );
  const silenceMs = input.lastPublishedAt ? input.now - input.lastPublishedAt : Number.POSITIVE_INFINITY;
  // The silence rule asks whether anything is waiting to go out now. A row scheduled for tomorrow is not
  // waiting - the scheduler works ahead, and on 2026-12-17 five rows were created for 18-19 December in one
  // run - so only rows due inside the grace window count. A row an hour out is still waiting; a row two days
  // out is the scheduler's business, and counting it made a quiet channel look busy for the wrong reason.
  const waitingRows = input.queued.filter((row) => {
    // A declined row is waiting by definition: the publisher pushed its time forward, so reading the
    // new time would say it is scheduled ahead and nothing is holding the channel. It is holding it.
    if (carriesDeferral(row)) return true;
    const at = row.scheduled_at ? Date.parse(row.scheduled_at) : Number.NaN;
    // No readable time is nothing holding it back, so it counts.
    if (!Number.isFinite(at)) return true;
    return at <= input.now + input.graceMinutes * 60_000;
  });
  const silentQueue = waitingRows.length > 0 && silenceMs > input.silenceHours * 3_600_000;
  const deferredRows = input.queued.filter((row) => carriesDeferral(row));
  // The deferral rule is schedule-relative, because six hours is not a measure of a schedule whose own
  // gap is wider than that. On 2026-12-22 the four Cairo slots sat at 04:30, 06:00, 16:00 and 18:00Z;
  // the last publish was 08:02Z, and at 15:01Z the fixed rule reported "publisher declining" while the
  // guard's own slotCoverage block in the same body printed latestSlotAt 06:00Z, latestSlotState
  // "covered" and uncoveredSlots []. It measured the schedule, then decided on a number instead.
  // What the rule asks now: has a scheduled slot come and gone since the last publish?
  const scheduleKnown = typeof input.lastSlotAt === "number" && Number.isFinite(input.lastSlotAt);
  // A slot is not declined the moment it starts. The publisher ticks every fifteen minutes, and a run that
  // starts at the slot can publish minutes later: on 2026-12-23 the 06:00Z film went out on the 06:15:59Z
  // run while the guard had already filed #1955 at 06:15:51Z for a slot that was about to be served. The
  // tolerance is two tick cycles - the smallest number that covers a queued run, and short enough that a
  // slot nothing serves is still reported inside the hour.
  const slotPassedSincePublish = scheduleKnown
    && (input.lastSlotAt as number) <= input.now - SLOT_DECLINE_TOLERANCE_MINUTES * 60_000
    && (!input.lastPublishedAt || (input.lastSlotAt as number) > input.lastPublishedAt);
  const decliningQueue = deferredRows.length > 0
    && (scheduleKnown ? slotPassedSincePublish : silenceMs > DEFERRAL_SILENCE_HOURS * 3_600_000);
  // Which rule decided, so the body can say it rather than implying the schedule was consulted.
  const deferralRule: "schedule" | "fixed_hours" = scheduleKnown ? "schedule" : "fixed_hours";
  const kind: StallKind = lateRows.length > 0
    ? "publisher_stuck"
    : decliningQueue
      ? "publisher_declining"
      : silentQueue
        ? "nothing_due"
        : "healthy";
  return {
    lateRows,
    waitingRows,
    deferredRows,
    silenceMs,
    stalled: lateRows.length > 0 || silentQueue || decliningQueue,
    kind,
    deferralRule,
    lastSlotAt: scheduleKnown ? (input.lastSlotAt as number) : null,
  };
}

export type AuthFailure = { rowId: string; platform: string; error: string };

/**
 * The rows whose failure is the credential, not the content.
 *
 * `platformResults` carries the error the provider actually returned, and
 * `isAuthBlocked` decides whether it is the credential. Rows written before that
 * field carried the message name the blocked platform in `authBlockedPlatforms`
 * instead, so that is the fallback; the same platform is never counted twice.
 * Everything else in a failed row - a timeout, a 5xx, a rate limit - is left out
 * on purpose and stays with the stall rule.
 */
export function findAuthClassFailures(rows: FailedRow[]): AuthFailure[] {
  const failures: AuthFailure[] = [];
  const seen = new Set<string>();
  const record = (rowId: string, platform: string, error: string) => {
    const key = rowId + "\u0000" + platform;
    if (seen.has(key)) return;
    seen.add(key);
    failures.push({ rowId, platform, error });
  };
  for (const row of rows) {
    const metadata = row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
      ? (row.metadata as Record<string, unknown>)
      : {};
    const results = metadata.platformResults && typeof metadata.platformResults === "object" && !Array.isArray(metadata.platformResults)
      ? (metadata.platformResults as Record<string, unknown>)
      : {};
    for (const [platform, value] of Object.entries(results)) {
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const result = value as { ok?: unknown; error?: unknown };
      if (result.ok === true) continue;
      const error = typeof result.error === "string" ? result.error : "";
      if (isAuthBlocked(platform as SocialPlatform, error)) record(row.id, platform, error);
    }
    const blocked = Array.isArray(metadata.authBlockedPlatforms) ? metadata.authBlockedPlatforms : [];
    for (const platform of blocked) {
      if (typeof platform === "string") record(row.id, platform, "marked auth-blocked by the publisher");
    }
  }
  return failures;
}

const REAUTH_HINTS: Record<string, string> = {
  youtube: "https://zikrmediaofficial.dpdns.org/api/admin/social/youtube/connect",
  facebook: "the admin panel's Facebook page reconnect",
  facebook_reels: "the admin panel's Facebook page reconnect",
};

export function reauthHint(platform: string) {
  return REAUTH_HINTS[platform] ?? "the admin panel's " + platform + " reconnect";
}

/** One line per platform, because the same credential fails on every row it touched. */
export function describeAuthFailures(failures: AuthFailure[]): string | null {
  if (failures.length === 0) return null;
  const errorsByPlatform = new Map<string, string[]>();
  for (const failure of failures) {
    const errors = errorsByPlatform.get(failure.platform) ?? [];
    if (failure.error && !errors.includes(failure.error)) errors.push(failure.error);
    errorsByPlatform.set(failure.platform, errors);
  }
  const parts = [...errorsByPlatform].map(([platform, errors]) =>
    platform + " rejected the stored credential" + (errors.length ? " (" + errors.slice(0, 2).join(" / ") + ")" : ""),
  );
  return parts.join(", ") + " - a retry does not fix this, the connector has to be reconnected";
}

function configured(value: string | undefined) {
  return value?.trim() || null;
}

function positive(name: string, fallback: number) {
  const value = Number(process.env[name] ?? "");
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

// Zero is a meaningful grace period (everything due counts as late), so this
// parser accepts it where positive() would fall back to the default.
function nonNegative(name: string, fallback: number) {
  const raw = (process.env[name] ?? "").trim();
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

async function sendWebhook(payload: Record<string, unknown>) {
  const url = configured(process.env.ADMIN_QUEUE_ALERT_WEBHOOK_URL) ?? configured(process.env.ADMIN_ALERT_WEBHOOK_URL);
  if (!url) return "webhook: not configured";
  const secret = configured(process.env.ADMIN_QUEUE_ALERT_WEBHOOK_SECRET) ?? configured(process.env.WEBHOOK_SECRET);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Zikr-Stall-Guard/1.0",
        ...(secret ? { "X-Zikr-Alert-Secret": secret } : {}),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
    return "webhook: HTTP " + response.status;
  } catch (error) {
    return "webhook: failed (" + (error instanceof Error ? error.message : String(error)) + ")";
  }
}

async function sendEmail(subject: string, text: string) {
  const apiKey = configured(process.env.RESEND_API_KEY);
  const to = configured(process.env.ADMIN_QUEUE_ALERT_EMAIL_TO) ?? configured(process.env.ADMIN_ALERT_EMAIL_TO);
  const from = configured(process.env.ADMIN_QUEUE_ALERT_EMAIL_FROM) ?? configured(process.env.RESEND_FROM_EMAIL);
  if (!apiKey || !to || !from) return "email: not configured";
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: to.split(",").map((item) => item.trim()).filter(Boolean), subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    return "email: HTTP " + response.status;
  } catch (error) {
    return "email: failed (" + (error instanceof Error ? error.message : String(error)) + ")";
  }
}

const STALL_TITLE_PREFIX = "STALL: publishing stopped";

/**
 * A refused publish is NOT a stall: the publisher is draining, it refused these rows. So it gets its
 * own issue, its own lifecycle, and a GREEN run while that issue does the work - a red cron that is
 * expected is a red cron nobody reads, which is how the failed rows stayed invisible for a week.
 *
 * The one exception is age. A row that has been failed past FAILED_CONTENT_RED_AFTER_HOURS has stopped
 * being news: the issue has been open long enough to be seen, and a film cannot sit refused for a week
 * inside a green pipeline. That is when the run turns red, and it names the row and since when.
 */
const FAILED_CONTENT_TITLE_PREFIX = "FAILED: a publish was refused and nothing retries it";
export const FAILED_CONTENT_RED_AFTER_HOURS = 24;

/** A deploy that finished without shipping all three Workers. */
const DEPLOY_TITLE_PREFIX = "STALL: a deploy did not ship every Worker";

/**
 * The last completed deploy run, and the conclusions of its three deploy steps.
 *
 * Null when the run or its jobs cannot be read: an unreadable deploy is not a shipped one, and it is
 * not a half deploy either - the guard stays quiet rather than closing an issue on a failed read.
 */
async function readLastDeployShipment(): Promise<DeployShipment | null> {
  try {
    const runs = await githubFetch("/actions/workflows/deploy-cloudflare.yml/runs?per_page=5");
    if (!runs) return null;
    if (!runs.ok) throw new Error("the deploy run list answered HTTP " + runs.status);
    const listing = (await runs.json()) as { workflow_runs?: Array<{ id?: number; status?: string | null; conclusion?: string | null; created_at?: string | null }> };
    const last = (listing.workflow_runs ?? []).find((run) => run.status === "completed");
    if (!last) return null;
    const jobs = await githubFetch("/actions/runs/" + String(last.id ?? "") + "/jobs?per_page=10");
    if (!jobs) return null;
    if (!jobs.ok) throw new Error("the deploy job list answered HTTP " + jobs.status);
    const jobListing = (await jobs.json()) as { jobs?: Array<{ steps?: Array<{ name?: string | null; conclusion?: string | null; status?: string | null }> }> };
    const steps = (jobListing.jobs ?? []).flatMap((job) => job.steps ?? []);
    return readDeployShipment({ run: last, steps });
  } catch (error) {
    console.log("[publish-stall-guard] deploy shipment skipped: the deploy run could not be read (" + (error instanceof Error ? error.message : String(error)) + ")");
    return null;
  }
}

/** Production serving a commit that is not main's head. */
const DEPLOY_LAG_TITLE_PREFIX = "STALL: production is behind main";

/**
 * Production's own answer about the commit it serves, against main's head.
 *
 * The site is asked, not a run: /api/health reports the commit the Worker is running, and main's head
 * comes from the API. Null when neither can be read - an unreadable pair is not a lag and not a pass,
 * and it must not clear a lag that is already open.
 */
async function readDeployLag(): Promise<{ verdict: DeployLagVerdict; stateUnreadable: boolean; persistenceFailed: boolean; loud: boolean } | null> {
  try {
    const origin = (configured(process.env.ZIKR_PUBLIC_ORIGIN) ?? "https://zikrmediaofficial.dpdns.org").replace(/\/$/, "");
    const healthResponse = await fetch(origin + "/api/health", {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const health = healthResponse.ok ? await healthResponse.json().catch(() => null) : null;
    const mainResponse = await githubFetch("/commits/main");
    const mainCommit = mainResponse && mainResponse.ok
      ? ((await mainResponse.json().catch(() => ({}))) as { sha?: string }).sha ?? null
      : null;
    const stateRead = await readDeployLagStateResult();
    const verdict = evaluateDeployLag({
      servedCommit: readServedCommit(health),
      mainCommit: typeof mainCommit === "string" ? mainCommit : null,
      previous: stateRead.state,
      now: Date.now(),
    });
    // The grace lives in storage so it survives between runs. Only a served commit equal to main's
    // head clears it; an unreadable pair leaves whatever was there alone. An unreadable STATE STORE
    // is a third case and must not be read as a fresh start - see planDeployLagPersistence.
    const plan = planDeployLagPersistence({ verdict, stateReadable: stateRead.readable, hasStoredState: Boolean(stateRead.state) });
    if (plan.note) console.log((plan.loud ? "::error::" : "::warning::") + "[publish-stall-guard] " + plan.note);
    let persistenceFailed = false;
    if (plan.write !== undefined) {
      if (!(await writeDeployLagState(plan.write))) {
        persistenceFailed = true;
        console.log("::error::[publish-stall-guard] the deploy lag state could not be " + (plan.write ? "written" : "cleared") + ", so " + (plan.write ? "this lag's grace can never elapse" : "the next lag would inherit this one's clock") + ". Failing loudly rather than going quiet.");
      }
    }
    return { verdict, stateUnreadable: !stateRead.readable, persistenceFailed, loud: plan.loud };
  } catch (error) {
    console.log("[publish-stall-guard] deploy lag skipped: production could not be compared to main (" + (error instanceof Error ? error.message : String(error)) + ")");
    return null;
  }
}

function githubEnv() {
  const token = configured(process.env.GH_TOKEN) ?? configured(process.env.GITHUB_TOKEN);
  const repo = configured(process.env.GITHUB_REPOSITORY);
  return token && repo ? { token, repo } : null;
}

async function githubFetch(path: string, init: RequestInit = {}) {
  const env = githubEnv();
  if (!env) return null;
  const response = await fetch("https://api.github.com/repos/" + env.repo + path, {
    ...init,
    headers: {
      Authorization: "Bearer " + env.token,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(path + " returned HTTP " + response.status);
  return response;
}

/**
 * One issue, not one per hour: reuse the open STALL issue and comment on it.
 * The workflow's own GITHUB_TOKEN opens it, so no extra secret is needed.
 */
/** The open issue for a prefix, with its body, so a run can tell what it already reported. */
export async function findOpenIssue(titlePrefix: string): Promise<{ number: number; body: string } | null> {
  const listing = await githubFetch("/issues?state=open&per_page=100&sort=created&direction=desc");
  // No token or no repository is an unreadable issue, not an empty one. The caller must see the
  // difference: an issue it cannot read is an unknown, and an unknown is not a pass.
  if (!listing) throw new Error("no GitHub token or repository in the environment");
  if (!listing.ok) throw new Error(`the issue list answered HTTP ${listing.status}`);
  const open = (await listing.json()) as Array<{ number: number; title: string; body?: string | null }>;
  const existing = open.find((issue) => issue.title.startsWith(titlePrefix));
  return existing ? { number: existing.number, body: existing.body ?? "" } : null;
}

export async function openOrUpdateStallIssue(title: string, body: string, titlePrefix: string = STALL_TITLE_PREFIX) {
  const env = githubEnv();
  if (!env) return "issue: no GitHub token or repository in the environment";
  try {
    const listing = await githubFetch("/issues?state=open&per_page=100&sort=created&direction=desc");
    const open = listing ? ((await listing.json()) as Array<{ number: number; title: string }>) : [];
    const existing = open.find((issue) => issue.title.startsWith(titlePrefix));
    if (existing) {
      await githubFetch("/issues/" + existing.number + "/comments", { method: "POST", body: JSON.stringify({ body }) });
      return "issue: commented on #" + existing.number;
    }
    const created = await githubFetch("/issues", { method: "POST", body: JSON.stringify({ title, body }) });
    const issue = created ? ((await created.json()) as { number?: number }) : {};
    return "issue: opened #" + (issue.number ?? "?");
  } catch (error) {
    return "issue: failed (" + (error instanceof Error ? error.message : String(error)) + ")";
  }
}

/** A green check closes the STALL issue, so the next stall opens a fresh one. */
export async function closeStallIssues(comment: string, titlePrefix: string = STALL_TITLE_PREFIX) {
  const env = githubEnv();
  if (!env) return "issue: no GitHub token or repository in the environment";
  try {
    const listing = await githubFetch("/issues?state=open&per_page=100&sort=created&direction=desc");
    const open = listing ? ((await listing.json()) as Array<{ number: number; title: string }>) : [];
    const stalls = open.filter((issue) => issue.title.startsWith(titlePrefix));
    for (const issue of stalls) {
      await githubFetch("/issues/" + issue.number + "/comments", { method: "POST", body: JSON.stringify({ body: comment }) });
      await githubFetch("/issues/" + issue.number, { method: "PATCH", body: JSON.stringify({ state: "closed" }) });
    }
    return stalls.length ? "issue: closed #" + stalls.map((issue) => issue.number).join(", #") : "issue: none open";
  } catch (error) {
    return "issue: failed (" + (error instanceof Error ? error.message : String(error)) + ")";
  }
}

async function requestPublisherRun() {
  const token = configured(process.env.GH_TOKEN) ?? configured(process.env.GITHUB_DISPATCH_TOKEN);
  if (!token) return "self-heal: no token configured";
  try {
    const response = await fetch("https://api.github.com/repos/zikrmediaofficial-Main/Zikr/actions/workflows/447531017/dispatches", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
      body: JSON.stringify({ ref: "main", inputs: { operation: "publish_queue" } }),
      signal: AbortSignal.timeout(20_000),
    });
    return "self-heal: HTTP " + response.status;
  } catch (error) {
    return "self-heal: failed (" + (error instanceof Error ? error.message : String(error)) + ")";
  }
}

function reconnectTargets(failures: AuthFailure[]) {
  return [...new Set(failures.map((failure) => reauthHint(failure.platform)))];
}

/**
 * A cache purge that failed after a publish, as its own named condition.
 *
 * The purge is what retires a page when the version read cannot - and from 21 December a 402 leaves
 * the Worker on the static token, where a bump changes no key. So a purge failure means a published
 * change is not visible and nothing retries it. It is deliberately NOT part of the stall verdict:
 * the queue is healthy in that case, and folding it into the stall alarm would make a healthy queue
 * read as a stall. Its own issue, its own name, closed when the record clears.
 */
export const CACHE_PURGE_TITLE_PREFIX = "STALL: a published page did not retire";

export async function reportCachePurgeFailure(
  now: number,
  deps: {
    read: () => Promise<unknown>;
    openOrUpdate: (title: string, body: string, prefix: string) => Promise<string>;
    close: (comment: string, prefix: string) => Promise<string>;
  },
): Promise<string> {
  let stored: unknown;
  try {
    stored = await deps.read();
  } catch (error) {
    // An unreadable record is an unknown, not a pass - the same rule the queue read follows.
    return "cache purge: record unreadable (" + (error instanceof Error ? error.message : String(error)) + ")";
  }
  const live = cachePurgeFailureIsLive(stored, now);
  if (!live) return deps.close("The cache purge is no longer failing. This issue closes itself.", CACHE_PURGE_TITLE_PREFIX);
  const body = [
    "A publish bumped the cache version and the purge that follows it failed, at " + live.at + ".",
    "",
    "- Error: " + live.error,
    "- Paths: " + (live.paths.length ? live.paths.join(", ") : "none recorded"),
    "",
    "What this means: the version token in the cache key retires pages while it can be read. When it cannot - a 402, an outage - the Worker falls back to the static token and a bump changes no key, so the purge is the only thing that retires the page. If the purge is failing in that state, the change is live in the database and not on the site, and nothing retries it.",
    "",
    "This is not a publishing stall: the queue is fine. The issue closes itself when a later purge succeeds.",
  ].join("\n");
  console.error("[publish-stall-guard] CACHE PURGE FAILING: " + live.error);
  // A warning, not an error annotation. This guard does not fail on a stored purge record - the
  // exit paths are the unreadable queue, the empty slot, the stall verdict and an uncaught throw -
  // so an ::error:: here was an annotation that looked like a failure while the step stayed green.
  // On 22 December that line was read as the cause of a red Quality Gate twice: once by a lane
  // looking at a green run, once by a lane looking at a red run whose real failure was a different
  // test. It says what it is: a stored record, with its timestamp, reported and not a verdict.
  console.log(
    "::warning::The cache purge failed after a publish, so a published change is not visible on the site. " +
      "Reported from the stored record at " + live.at + "; this guard does not fail on it. " + live.error,
  );
  return deps.openOrUpdate(CACHE_PURGE_TITLE_PREFIX + " (" + live.at.slice(0, 16) + "Z)", body, CACHE_PURGE_TITLE_PREFIX);
}

async function main() {
  // Before the first read, not after it. This guard reads the queue through
  // supabaseServerAdminRequest, which routes on QUEUE_BACKEND, and the Postgres branch needs a
  // driver registered by whoever runs it. Without this line the guard took the Supabase path every
  // hour, which answered 402 exceed_egress_quota, so the guard failed its own runs with "could not
  // read the publish queue" and filed no stall - blind for as long as the restriction lasts. A
  // guard that cannot read the queue is not a guard, and the fix is the line the publisher has.
  await installQueueBackend("[publish-stall-guard]");
  const graceMinutes = nonNegative("STALL_GRACE_MINUTES", 90);
  const silenceHours = positive("STALL_SILENCE_HOURS", 14);
  const authLookbackHours = positive("STALL_AUTH_LOOKBACK_HOURS", 6);
  const now = Date.now();

  // Reported on its own, before the queue verdict, and never folded into it: a purge failure leaves
  // the queue healthy while a published change stays invisible, and one alarm must not claim to be
  // the other.
  const cachePurgeResult = await reportCachePurgeFailure(now, {
    read: readCachePurgeFailure,
    openOrUpdate: (title, body, prefix) => openOrUpdateStallIssue(title, body, prefix),
    close: (comment, prefix) => closeStallIssues(comment, prefix),
  });
  console.log("[publish-stall-guard] " + cachePurgeResult);

  // The two reads the whole verdict rests on. They used to be bare awaits, so a database that could
  // not be reached ended the run with an uncaught abort: "Failed to run: This operation was aborted",
  // exit 1, and nothing else. On 2026-12-18 that is exactly what the guard did while the database was
  // answering 522 - the alarm was dark for a whole run, and the run said only that it had crashed.
  // A guard that cannot read the queue has no verdict, and it must say that in its own name.
  let queued: QueueRow[];
  let recent: PublishedRow[];
  try {
    queued = await supabaseServerAdminRequest<QueueRow[]>(
      "/rest/v1/social_publish_queue?status=eq.queued&select=id,title,scheduled_at,video_url,metadata&order=scheduled_at.asc&limit=20",
    );
    recent = await supabaseServerAdminRequest<PublishedRow[]>(
      "/rest/v1/social_publish_queue?status=eq.published&select=published_at&order=published_at.desc&limit=1",
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const message = describeUnreadableQueue(detail);
    console.error("[publish-stall-guard] " + message);
    // An annotation is the one channel that reaches the run page without a log read, and it is the
    // channel this failure lacked. The issue is the record; the annotation is the alarm.
    console.log("::error::" + message);
    const issueResult = await openOrUpdateStallIssue(
      UNREADABLE_TITLE_PREFIX + " (" + new Date(now).toISOString().slice(0, 16) + "Z)",
      [
        message,
        "",
        "- Error: " + detail,
        "- This is not a stall and not a health check. The guard has no verdict because it could not read the queue.",
        "- Any STALL issue already open is left open: with no reading, closing it would be a false all-clear.",
        "- The next run that can read the queue will report normally and close this issue.",
      ].join("\n"),
      UNREADABLE_TITLE_PREFIX,
    );
    console.log("[publish-stall-guard] " + issueResult);
    process.exitCode = 1;
    return;
  }
  // Rows that can never publish are retired rather than left queued, and they are counted here so
  // "nothing has published in 27 hours" can never again be caused by rows that will never publish. The
  // read is caught: a failure here must not hold the stall rule back.
  let retiredRows: Array<{ id: string }> = [];
  try {
    retiredRows = await supabaseServerAdminRequest<Array<{ id: string }>>(
      "/rest/v1/social_publish_queue?status=eq.retired&select=id&order=updated_at.desc&limit=50",
    );
  } catch (error) {
    console.log("[publish-stall-guard] retired-row count skipped: the read did not complete ("
      + (error instanceof Error ? error.message : String(error)) + ")");
  }
  // A rejected credential shows up on the failed attempt, minutes after the attempt, instead of
  // after STALL_GRACE_MINUTES. The read is caught: a failure here is no reason to hold the stall
  // rule back, so the run continues with the stall evidence alone and says the auth read failed.
  const authSince = new Date(now - authLookbackHours * 3_600_000).toISOString();
  let failedRows: FailedRow[] = [];
  try {
    failedRows = await supabaseServerAdminRequest<FailedRow[]>(
      "/rest/v1/social_publish_queue?status=in.(failed,partial)&updated_at=gte." + encodeURIComponent(authSince)
      + "&select=id,title,status,updated_at,metadata&order=updated_at.desc&limit=20",
    );
  } catch (error) {
    console.log("[publish-stall-guard] auth check skipped: the failed-row read did not complete ("
      + (error instanceof Error ? error.message : String(error)) + ")");
  }
  const authFailures = findAuthClassFailures(failedRows);

  // Slot coverage, read separately from the stall rule and never folded into its verdict. A slot that
  // passed with no row scheduled for it is the failure the lateness rule cannot see: on 2026-12-18 the
  // Friday 16:00 Cairo slot produced nothing, nothing was overdue, and the guard was green.
  const slotLookbackHours = positive("SLOT_LOOKBACK_HOURS", 24);
  const slotTimeZone = "Africa/Cairo";
  const slotToleranceMinutes = positive("SLOT_TOLERANCE_MINUTES", 5);
  const slotCoverMinutes = positive("SLOT_COVER_MINUTES", 90);
  const slotFrom = now - slotLookbackHours * 3_600_000;
  let slotCoverage: {
    slotsChecked: number;
    lookbackHours: number;
    toleranceMinutes: number;
    coverMinutes: number;
    occurrences: number;
    uncoveredSlots: Array<{ at: string; minutesOfDay: number; rowsAtSlot: number; stampedRequests: number; latePublishes: string[] }>;
    neverProducedSlots: Array<{ at: string; minutesOfDay: number; plannedRequests: number; statuses: string[] }>;
    inFlightSlots: Array<{ at: string; minutesOfDay: number; plannedRequests: number; statuses: string[] }>;
    unjudgedSlots: Array<{ at: string; minutesOfDay: number; reason: string }>;
    latestSlotAt: string | null;
    latestSlotUncovered: boolean;
    /** A slot is alarming when nothing filled it OR when a plan for it never produced anything. */
    latestSlotAlarming: boolean;
    latestSlotState: "covered" | "uncovered" | "unjudged" | "in_flight" | "planned_never_produced" | null;
    readError: string | null;
  } = {
    slotsChecked: 0,
    lookbackHours: slotLookbackHours,
    toleranceMinutes: slotToleranceMinutes,
    coverMinutes: slotCoverMinutes,
    occurrences: 0,
    uncoveredSlots: [],
    neverProducedSlots: [],
    inFlightSlots: [],
    unjudgedSlots: [],
    latestSlotAt: null,
    latestSlotUncovered: false,
    latestSlotAlarming: false,
    latestSlotState: null,
    readError: null,
  };
  let slotRowsRead: SlotRow[] = [];
  try {
    const slots = await loadVideoPublishSlots();
    // Rows scheduled in the window OR published in it. The first version filtered on scheduled_at
    // alone, so a row whose scheduled_at moved at claim time vanished from the read and its slot
    // looked empty even though it published.
    const slotSince = encodeURIComponent(new Date(slotFrom).toISOString());
    const slotUntil = encodeURIComponent(new Date(now).toISOString());
    const slotRows = await supabaseServerAdminRequest<SlotRow[]>(
      "/rest/v1/social_publish_queue?select=id,scheduled_at,published_at,status"
      + "&or=(and(scheduled_at.gte." + slotSince + ",scheduled_at.lte." + slotUntil + ")"
      + ",and(published_at.gte." + slotSince + ",published_at.lte." + slotUntil + "))"
      + "&order=scheduled_at.asc&limit=500",
    );
    slotRowsRead = slotRows;
    // The record that survives publishing. The queue row loses scheduled_at on success, so the stamp on
    // the generation request is the only durable evidence that a slot was planned; a request is tied to
    // its slot by publish_slot_id plus the Cairo day it was created on.
    const stampFloorMs = Date.parse(process.env.SLOT_STAMP_FLOOR ?? "2026-12-17T03:22:20Z");
    const stampSince = encodeURIComponent(new Date(Math.min(slotFrom, stampFloorMs) - 86_400_000).toISOString());
    const stampUntil = encodeURIComponent(new Date(now).toISOString());
    // A stamp read that fails is not evidence that the slots were empty, and it must not switch the
    // alarm off either. It is its own state: every slot in the window reads unjudged, and the log says
    // which read broke. The alternative - folding it into readError - would turn the alarm green on a
    // broken query, which is the failure this whole guard exists to stop.
    let stampedRequests: SlotRequest[] = [];
    let stampReadError: string | null = null;
    try {
      stampedRequests = await supabaseServerAdminRequest<SlotRequest[]>(
        "/rest/v1/video_generation_requests?select=publish_slot_id,created_at,status"
        + "&publish_slot_id=not.is.null"
        + "&created_at=gte." + stampSince + "&created_at=lte." + stampUntil
        + "&order=created_at.asc&limit=1000",
      );
    } catch (stampError) {
      stampReadError = stampError instanceof Error ? stampError.message : String(stampError);
      console.error("[publish-stall-guard] the slot stamp read failed (" + stampReadError + "); every slot in the window is unjudged this run.");
    }
    const occurrences = slotOccurrences(slots, slotFrom, now, slotTimeZone);
    const states = slotCoverageStates({
      slots,
      rows: slotRows,
      requests: stampedRequests,
      fromMs: slotFrom,
      toMs: now,
      timeZone: slotTimeZone,
      toleranceMinutes: slotToleranceMinutes,
      coverMinutes: slotCoverMinutes,
      // No stamp evidence at all: nothing in this window can be called covered or empty.
      stampFloorMs: stampReadError ? Number.POSITIVE_INFINITY : stampFloorMs,
    });
    const latest = occurrences.length ? occurrences[occurrences.length - 1] : null;
    const latestIso = latest ? new Date(latest.at).toISOString() : null;
    const latestState = latestIso ? (states.find((slot) => slot.at === latestIso)?.state ?? null) : null;
    slotCoverage = {
      ...slotCoverage,
      slotsChecked: slots.length,
      occurrences: occurrences.length,
      uncoveredSlots: states
        .filter((slot) => slot.state === "uncovered")
        .map((slot) => ({ at: slot.at, minutesOfDay: slot.minutesOfDay, rowsAtSlot: slot.rowsAtSlot, stampedRequests: slot.stampedRequests, latePublishes: slot.latePublishes })),
      unjudgedSlots: states
        .filter((slot) => slot.state === "unjudged")
        .map((slot) => ({ at: slot.at, minutesOfDay: slot.minutesOfDay, reason: slot.unjudgedReason ?? "no reason recorded" })),
      neverProducedSlots: states
        .filter((slot) => slot.state === "planned_never_produced")
        .map((slot) => ({ at: slot.at, minutesOfDay: slot.minutesOfDay, plannedRequests: slot.plannedRequests, statuses: slot.plannedStatuses ?? [] })),
      inFlightSlots: states
        .filter((slot) => slot.state === "in_flight")
        .map((slot) => ({ at: slot.at, minutesOfDay: slot.minutesOfDay, plannedRequests: slot.plannedRequests, statuses: slot.plannedStatuses ?? [] })),
      latestSlotAt: latestIso,
      latestSlotUncovered: latestState === "uncovered",
      latestSlotAlarming: latestState === "uncovered" || latestState === "planned_never_produced",
      latestSlotState: latestState,
    };
  } catch (error) {
    // A schedule or queue read that fails must not turn into a claim about the calendar.
    slotCoverage.readError = error instanceof Error ? error.message : String(error);
    console.log("[publish-stall-guard] slot coverage skipped: the schedule or queue read did not complete (" + slotCoverage.readError + ")");
  }

  // The read worked, so an earlier "could not read" issue is answered. It is closed here rather than
  // in the stall branch, because either verdict - stalled or healthy - proves the read happened.
  if ((process.env.STALL_ALERT_DRY_RUN ?? "").trim().toLowerCase() !== "true") {
    const unreadableClosed = await closeStallIssues(
      "The guard could read the publish queue again at " + new Date(now).toISOString() + ". Closing.",
      UNREADABLE_TITLE_PREFIX,
    );
    if (!unreadableClosed.includes("none open")) console.log("[publish-stall-guard] " + unreadableClosed);
  }

  // A deploy that finished without shipping all three Workers, as its own named condition.
  //
  // The guard used to be satisfied by a secret being present. On 2026-12-22 the purge-secret step
  // failed, the admin Worker and the cron-trigger Worker were skipped, and nothing said so: the
  // secret was set, the run was red, and the two facts never met. This reads the run's own record of
  // its steps instead - a skipped deploy is not a shipped Worker - so a green guard cannot sit
  // beside a half deploy.
  if ((process.env.STALL_ALERT_DRY_RUN ?? "").trim().toLowerCase() !== "true") {
    const shipment = await readLastDeployShipment();
    if (shipment) {
      if (!shipment.shipped) {
        const deployBody = [
          shipment.reason,
          "",
          ...shipment.workers.map((entry) => "- " + entry.worker + ": `" + entry.step + "` concluded " + (entry.conclusion ?? "not run")),
          "",
          "What this means: a Worker that did not deploy is still serving its previous version. The public Worker can ship in the same run, so production can be newer than the admin surface and the cron surface at the same time.",
          "",
          "This is not a publishing stall: the queue is untouched. The issue closes itself when a deploy ships all three Workers.",
        ].join("\n");
        const deployResult = await openOrUpdateStallIssue(
          "STALL: a deploy did not ship every Worker" + (shipment.runId ? " (run " + shipment.runId + ")" : ""),
          deployBody,
          DEPLOY_TITLE_PREFIX,
        );
        console.log("[publish-stall-guard] " + deployResult);
      } else {
        const deployClosed = await closeStallIssues(
          "The last deploy shipped every Worker: " + shipment.reason + " Closing.",
          DEPLOY_TITLE_PREFIX,
        );
        if (!deployClosed.includes("none open")) console.log("[publish-stall-guard] " + deployClosed);
      }
    }
  }

  // Production behind main, as its own named condition.
  //
  // Every reading of a deploy's colour failed on 2026-12-22: a red run that had shipped, a green run
  // that had not, a cancelled run that shipped everything, a half deploy that skipped two Workers,
  // and a guard green because a secret existed. The fact a person cares about is one line lower -
  // what the site serves, and whether that is what main holds - so the condition is that difference.
  // The shipment of the last deploy run is the explanation in the body, not the trigger.
  if ((process.env.STALL_ALERT_DRY_RUN ?? "").trim().toLowerCase() !== "true") {
    const lag = await readDeployLag();
    if (lag) {
      if (lag.verdict.report) {
        const shipment = await readLastDeployShipment();
        const lines = [
          lag.verdict.reason + ".",
          "",
          "What the last deploy run did: " + (shipment ? shipment.reason : "the run could not be read"),
        ];
        if (shipment) {
          for (const entry of shipment.workers) {
            lines.push("- " + entry.worker + ": `" + entry.step + "` concluded " + (entry.conclusion ?? "not run"));
          }
        }
        lines.push(
          "",
          "This is not a publishing stall: the queue is untouched. Production can serve an older commit while every run is green, and that is the state this names. The issue closes itself when /api/health serves main's head.",
        );
        const lagResult = await openOrUpdateStallIssue(
          "STALL: production is behind main (" + (lag.verdict.servedCommit ?? "unknown").slice(0, 12) + ")",
          lines.join("\n"),
          DEPLOY_LAG_TITLE_PREFIX,
        );
        console.log("[publish-stall-guard] " + lagResult);
      } else if (!lag.verdict.behind) {
        const lagClosed = await closeStallIssues(
          "Production serves main again: " + lag.verdict.reason + ". Closing.",
          DEPLOY_LAG_TITLE_PREFIX,
        );
        if (!lagClosed.includes("none open")) console.log("[publish-stall-guard] " + lagClosed);
      }
      // A guard that cannot tell how long production has been behind, or cannot store what it found,
      // must not end green: that is the silence this condition exists to break. The issue above is
      // still opened when it can be; the exit code carries the part the issue cannot say.
      if (lag.persistenceFailed || lag.loud) {
        process.exitCode = 1;
      }
    }
  }

  const lastPublishedAt = recent[0]?.published_at ? Date.parse(recent[0].published_at) : 0;
  const lastSlotAt = slotCoverage.latestSlotAt ? Date.parse(slotCoverage.latestSlotAt) : null;
  const { lateRows, silenceMs, stalled, kind, deferralRule } = evaluateStall({ queued, now, graceMinutes, silenceHours, lastPublishedAt, lastSlotAt });
  const retired = retiredQueuedRows(queued);
  const hoursSincePublish = Number.isFinite(silenceMs) ? Math.round((silenceMs / 3_600_000) * 10) / 10 : null;

  const channels = {
    webhook: Boolean(configured(process.env.ADMIN_QUEUE_ALERT_WEBHOOK_URL) ?? configured(process.env.ADMIN_ALERT_WEBHOOK_URL)),
    email: Boolean(
      configured(process.env.RESEND_API_KEY)
      && (configured(process.env.ADMIN_QUEUE_ALERT_EMAIL_TO) ?? configured(process.env.ADMIN_ALERT_EMAIL_TO))
      && (configured(process.env.ADMIN_QUEUE_ALERT_EMAIL_FROM) ?? configured(process.env.RESEND_FROM_EMAIL)),
    ),
    selfHealToken: Boolean(configured(process.env.GH_TOKEN) ?? configured(process.env.GITHUB_DISPATCH_TOKEN)),
  };
  // The failed content publishes, read before the verdict so a failed row can never be reported as a
  // healthy queue. A read that fails is named rather than treated as zero: an empty list and an
  // unreadable one are the same shape and opposite meanings.
  let failedContent: FailedContentRow[] = [];
  let failedContentReadError: string | null = null;
  try {
    failedContent = (await supabaseServerAdminRequest<FailedContentRow[]>(
      "/rest/v1/content_publish_queue?status=eq.failed" +
        "&select=id,content_table,content_id,error_message,updated_at&order=updated_at.desc&limit=50",
    )) ?? [];
  } catch (error) {
    failedContentReadError = error instanceof Error ? error.message : String(error);
    console.error("[publish-stall-guard] could not read the failed content rows: " + failedContentReadError);
  }

  const report = {
    checkedAt: new Date(now).toISOString(),
    graceMinutes,
    silenceHours,
    authLookbackHours,
    queuedRows: queued.length,
    failedContentRows: failedContent.length,
    failedContentReadError,
    failedContentRowIds: failedContent.map((row) => row.id),
    retiredRows: retiredRows.length,
    lateRows: lateRows.map((row) => ({ id: row.id, title: row.title, scheduledAt: row.scheduled_at, reason: queuedRowReason(row) })),
    earliestQueuedScheduledAt: earliestQueuedScheduledAt(queued),
    deferredQueuedRows: countDeferredQueuedRows(queued),
    retiredQueuedRows: retired.length,
    retiredRowIds: retired.slice(0, 10).map((row) => row.id),
    lastPublishedAt: lastPublishedAt ? new Date(lastPublishedAt).toISOString() : null,
    hoursSincePublish,
    channels,
    stalled,
    stallKind: kind,
    deferralRule,
    lastSlotAt: lastSlotAt ? new Date(lastSlotAt).toISOString() : null,
    authFailures,
    slotCoverage,
  };
  console.log("[publish-stall-guard] " + JSON.stringify(report));

  const stalledReason = lateRows.length > 0
    ? lateRows.length + " queue row(s) overdue by more than " + graceMinutes + " minutes"
    : stalled
      ? "no publish in " + (hoursSincePublish ?? "an unknown number of") + " hours"
      : null;
  const authReason = describeAuthFailures(authFailures);
  let reason = [stalledReason, authReason].filter((part): part is string => Boolean(part)).join("; ");
  // A failed publish is not a stall - the publisher is draining, it refused these - so it raises the
  // attention path rather than the stall one, and it is named with its own reason on the row.
  // Deliberately NOT folded into `reason`: that string decides the stall alarm, and a refused publish is
  // not a stall. It is handled on its own below, with its own issue and its own exit code.
  const kindLine = kind === "publisher_stuck"
    ? "publisher stuck - " + lateRows.length + " row(s) past due and still queued, so the publisher is not draining the queue. Look at the publisher."
    : kind === "publisher_declining"
      ? deferralRule === "schedule"
        ? "publisher declining - " + report.deferredQueuedRows + " queued row(s) carry a deferral history, and the scheduled slot at "
          + (report.lastSlotAt ? String(report.lastSlotAt) : "an unreadable time")
          + " has passed since the last publish at " + (report.lastPublishedAt ?? "an unreadable time")
          + ". A slot came and went and nothing went out for it. The slots are being declined, not published."
        : "publisher declining - " + report.deferredQueuedRows + " queued row(s) carry a deferral history and nothing has published for "
          + (hoursSincePublish ?? "an unknown number of") + " hours, which is at least one full six-hour deferral cycle. The publish schedule could not be read this run, so the fixed six-hour threshold applied rather than a slot comparison. The slots are being declined, not published."
    : kind === "nothing_due"
      ? "nothing due - no row is past due, so the publisher was right to publish nothing. "
        + (retired.length > 0
          ? retired.length + " queued row(s) point at no media, so the publisher cannot offer them; that is a retired row, not a producer fault."
          : report.deferredQueuedRows > 0
            ? "The publisher is declining slots: " + report.deferredQueuedRows + " queued row(s) carry a deferral history. Read the reason on those rows before looking for a producer fault."
            : "The pipeline is not producing rows. Look upstream, at the renderer.")
      : "healthy - nothing past due and publishing is inside the silence window.";

  // A forced stall exists only to prove the alarm, and it is honoured only alongside issue_only,
  // so it can never page anyone and never touches the queue. Grace minutes cannot manufacture a
  // late row, and seeding one in production would put a fake obligation in the real database, so
  // this is the only way to exercise the POST and the dedup that the alarm depends on.
  const issueOnly = (process.env.STALL_ALERT_ISSUE_ONLY ?? "").trim().toLowerCase() === "true";
  const forceStall = (process.env.STALL_ALERT_FORCE_STALL ?? "").trim().toLowerCase() === "true" && issueOnly;
  if (forceStall && !reason) {
    reason = "forced stall (STALL_ALERT_FORCE_STALL, honoured only with STALL_ALERT_ISSUE_ONLY)";
  }

  const dryRun = (process.env.STALL_ALERT_DRY_RUN ?? "").trim().toLowerCase() === "true";

  // The second alarm, kept apart from the stall one on purpose: its own title, its own issue, its own
  // verdict. One open issue that carries the running list of empty slots, updated in place, so a thin
  // calendar cannot produce four issues a day and get the alarm muted.
  if (slotCoverage.readError) {
    console.log("[publish-stall-guard] slot alarm not evaluated: " + slotCoverage.readError);
  } else if (slotCoverage.latestSlotAlarming) {
    const latest = slotCoverage.latestSlotAt as string;
    const latestMinutes = (slotCoverage.uncoveredSlots.find((slot) => slot.at === latest)
      ?? slotCoverage.neverProducedSlots.find((slot) => slot.at === latest))?.minutesOfDay ?? 0;
    const latestNeverProduced = slotCoverage.neverProducedSlots.some((slot) => slot.at === latest);
    const slotTitle = SLOT_TITLE_PREFIX + " (" + clockLabel(latestMinutes) + " Cairo, " + latest.slice(0, 10) + ")"
      + (latestNeverProduced ? " - planned, never produced" : "");
    const slotBody = [
      "A publish slot passed and no row was ever scheduled for it, at " + new Date(now).toISOString() + ".",
      "",
      "This is not a publisher stall: nothing was due, so the publisher was right to publish nothing. It is the calendar, and the fault is upstream of the publisher.",
      "",
      "- Slot that passed empty: " + clockLabel(latestMinutes) + " Cairo on " + latest.slice(0, 10) + " (" + latest + ")",
      "- Every slot in the last " + slotLookbackHours + " hours: " + slotCoverage.occurrences + " (" + slotCoverage.slotsChecked + " slot times in the schedule)",
      "- Empty among them: " + slotCoverage.uncoveredSlots.length,
      "- Planned but never produced: " + slotCoverage.neverProducedSlots.length
        + " (a request was created for the slot, nothing completed, and the in-flight window has passed)",
      "- Still in flight, not judged: " + slotCoverage.inFlightSlots.length,
      "- How this is measured: a slot is covered when a queue row was scheduled for it - scheduled_at at the slot or within " + slotToleranceMinutes + " minutes before it - or when a video generation request carries the slot's id for that slot's day. A publish does not cover a slot by itself: publishing is the outcome, and this alarm asks whether anything was ever planned for the slot.",
      "- Why the request is read: publishing nulls the queue row's scheduled_at on success, so a slot that worked leaves no scheduled time behind. The stamp on the generation request is the record that survives.",
      "- Not judged: " + slotCoverage.unjudgedSlots.length + " slot(s) in the window carry no evidence either way (before the stamp existed, or no slot id to match). They are listed below and are not counted as empty.",
      // Named rather than hidden: this programme request is after the floor and has no stamp, so the slot
      // it was made for reads uncovered once. That is the expected reading of a real gap, not a bug in
      // the guard, and it is written here so the next person does not go looking for a stamp that never
      // existed. Remove this line when the row is stamped or retired.
      "- Known unstamped programme request: `036baaef-960d-4437-8b7d-ef418f4e91cc` (automation_key `quran:109:replacement-20261218`, programScheduledAt 2026-12-18T06:00Z, completed). The 08:00 Cairo slot on 18 December therefore reads uncovered, and that is the measured position rather than a missing read.",
      "",
      "Empty slots in the last " + slotLookbackHours + " hours, oldest first:",
      // Each line says what was measured and nothing more: an empty slot has no row, and WHY it has no
      // row is not known here. A declined row moves its scheduled_at six hours forward and leaves the slot
      // empty, so this line is true for a decline too, and it will say so once the row's deferral history
      // is read. Naming a cause the guard has not measured is how a green light became untrustworthy.
      ...slotCoverage.uncoveredSlots.map((slot) => "  - " + slot.at + "  " + clockLabel(slot.minutesOfDay) + " Cairo - no row scheduled for it and no stamped request"
        + (slot.latePublishes.length
          ? "; a publish landed at " + slot.latePublishes.join(", ") + " with no row planned for the slot - an outcome with no plan, which does not cover it"
          : "")),
      ...slotCoverage.neverProducedSlots.map((slot) => "  - " + slot.at + "  " + clockLabel(slot.minutesOfDay) + " Cairo - PLANNED BUT NEVER PRODUCED: "
        + slot.plannedRequests + " request(s) were created for it (" + slot.statuses.join(", ") + ") and none completed, and the in-flight window has passed"),
      ...slotCoverage.unjudgedSlots.map((slot) => "  - " + slot.at + "  " + clockLabel(slot.minutesOfDay) + " Cairo - NOT JUDGED: " + slot.reason),
      "",
      "```json",
      JSON.stringify(slotCoverage, null, 2),
      "```",
      "",
      "This issue closes itself when the most recent slot is covered again. One issue, updated in place, not one per slot.",
    ].join("\n");
    // The alarm is about the transition. A slot that passed empty stays empty forever, so the run is
    // red only when this slot is NOT already on the open issue; otherwise it exits 0 and says where the
    // fact is recorded. If the issue cannot be read, that is an unknown and an unknown is not a pass.
    let alreadyRecorded: { number: number } | null = null;
    let unknown = false;
    if (!dryRun) {
      try {
        const open = await findOpenIssue(SLOT_TITLE_PREFIX);
        if (open && slotAlreadyRecorded(open.body, latest)) alreadyRecorded = { number: open.number };
      } catch (error) {
        unknown = true;
        console.error("[publish-stall-guard] could not read the open slot issue (" + (error instanceof Error ? error.message : String(error)) + "); treating the slot as unrecorded and staying red.");
      }
    }
    if (alreadyRecorded) {
      console.log("[publish-stall-guard] one slot empty (" + clockLabel(latestMinutes) + " Cairo on " + latest.slice(0, 10) + "), already recorded in #" + alreadyRecorded.number + "; no new information, run stays green.");
    } else {
      const slotResult = dryRun
        ? "slot issue: dry run, not opened"
        : await openOrUpdateStallIssue(slotTitle, slotBody, SLOT_TITLE_PREFIX);
      console.log("[publish-stall-guard] " + slotResult);
      console.error("[publish-stall-guard] SLOT: no row was scheduled for the " + clockLabel(latestMinutes) + " Cairo slot on " + latest.slice(0, 10) + "." + (unknown ? " The open issue could not be read, so this is reported regardless." : ""));
      process.exitCode = 1;
    }
  } else if (slotCoverage.latestSlotState === "unjudged") {
    // No evidence is not a pass and not a failure. Nothing is opened, nothing is closed, and the run
    // says which slot it could not judge so the state is visible rather than silently green.
    const latestAt = slotCoverage.latestSlotAt ?? "none in the window";
    const reason = slotCoverage.unjudgedSlots.find((slot) => slot.at === latestAt)?.reason ?? "no reason recorded";
    console.log("[publish-stall-guard] latest slot " + latestAt + " not judged: " + reason + ". No issue opened, none closed.");
  } else {
    const latestAt = slotCoverage.latestSlotAt ? Date.parse(slotCoverage.latestSlotAt) : Number.NaN;
    const filler = Number.isFinite(latestAt)
      ? coveringRowFor(latestAt, slotRowsRead, { toleranceMinutes: slotToleranceMinutes })
      : null;
    const closed = dryRun
      ? "slot issue: dry run, not closed"
      : await closeStallIssues(
        "Slot coverage at " + new Date(now).toISOString() + ": the most recent slot ("
        + (slotCoverage.latestSlotAt ?? "none in the window") + ") is covered"
        + (filler
          ? " by row " + filler.id + ", " + filler.how + " at " + filler.at + "."
          : " and no covering row could be named.")
        + " Closing.",
        SLOT_TITLE_PREFIX,
      );
    console.log("[publish-stall-guard] " + closed);
  }

  // FAILED CONTENT: its own issue, its own lifecycle, and a green run while that issue is doing the
  // work - unless a row has been failed longer than the threshold, which is when the run turns red.
  const failedAges = failedContent.map((row) => ({
    row,
    ageHours: row.updated_at ? (now - Date.parse(row.updated_at)) / 3_600_000 : null,
  }));
  const overAgeIds = new Set(failedRowsOverAge(failedContent, now).map((row) => row.id));
  const overAge = failedAges.filter((entry) => overAgeIds.has(entry.row.id));
  const describeAge = (entry: { ageHours: number | null }): string =>
    entry.ageHours === null ? "age unknown (no updated_at)" : entry.ageHours.toFixed(1) + "h failed";
  if (failedContent.length === 0 && !failedContentReadError) {
    const closedFailed = dryRun
      ? "failed content issue: dry run, not closed"
      : await closeStallIssues(
        "No refused publish at " + report.checkedAt + ": no row is in status failed. Closing.",
        FAILED_CONTENT_TITLE_PREFIX,
      );
    console.log("[publish-stall-guard] " + closedFailed);
  } else {
    const failedBody = [
      "The publish queue holds " + failedContent.length + " row(s) in status failed. The publisher is"
        + " draining; it refused these rows, and nothing retries them.",
      "",
      ...failedAges.map((entry) =>
        "- `" + entry.row.id + "` (" + String(entry.row.content_table ?? "?") + " " + String(entry.row.content_id ?? "?")
        + "), " + describeAge(entry) + ": " + String(entry.row.error_message ?? "no reason recorded on the row")),
      ...(failedContentReadError ? ["- The list could not be read completely: " + failedContentReadError] : []),
      "",
      overAge.length > 0
        ? "**" + overAge.length + " row(s) have been failed for " + FAILED_CONTENT_RED_AFTER_HOURS
          + " hours or more, so this run is red:** "
          + overAge.map((entry) => "`" + entry.row.id + "` since " + String(entry.row.updated_at ?? "unknown")).join(", ") + "."
        : "Every row is inside the " + FAILED_CONTENT_RED_AFTER_HOURS
          + "-hour window, so the run stays green and this issue carries the signal.",
      "",
      "This issue closes itself when no row is in status failed.",
    ].join("\n");
    const failedResult = dryRun
      ? "failed content issue: dry run, not opened"
      : await openOrUpdateStallIssue(
        FAILED_CONTENT_TITLE_PREFIX + " (" + failedContent.length + " row" + (failedContent.length === 1 ? "" : "s") + ")",
        failedBody,
        FAILED_CONTENT_TITLE_PREFIX,
      );
    console.log("[publish-stall-guard] " + failedResult);
    if (overAge.length > 0) {
      console.error(
        "[publish-stall-guard] FAILED: " + overAge.length + " refused publish row(s) are older than "
        + FAILED_CONTENT_RED_AFTER_HOURS + " hours: "
        + overAge.map((entry) => entry.row.id + " since " + String(entry.row.updated_at ?? "unknown")).join(", "),
      );
      process.exitCode = 1;
    }
  }

  if (!reason) {
    const closed = await closeStallIssues(
      "No stall at " + report.checkedAt + ": " + queued.length + " row(s) queued, "
      + (retiredRows.length ? retiredRows.length + " retired (status retired, kept for the record), " : "")
      + report.deferredQueuedRows + " deferred, " + retired.length + " queued with no media, none overdue, no rejected credential in the last "
      + authLookbackHours + " hours, last publish " + (report.lastPublishedAt ?? "never recorded") + ". Closing.",
    );
    console.log("[publish-stall-guard] " + closed);
    appendRunSummary(
      "## Publish stall guard: healthy\n\n"
      + "- Verdict: " + kindLine + "\n"
      + "- Checked: " + report.checkedAt + "\n"
      + "- Queued: " + queued.length + " (" + lateRows.length + " overdue, " + report.deferredQueuedRows + " deferred, " + retired.length + " with no media)\n"
      + "- Last publish: " + (report.lastPublishedAt ?? "never recorded") + "\n"
      + "- Slots: " + slotCoverage.occurrences + " checked, " + slotCoverage.uncoveredSlots.length + " empty, "
      + slotCoverage.neverProducedSlots.length + " planned but never produced, " + slotCoverage.inFlightSlots.length + " in flight\n",
    );
    return;
  }

  const lines = [
    (stalledReason ? "ZIKR publishing has stalled: " : "ZIKR publishing needs attention: ") + reason + ".",
    "",
    "Last publish: " + (report.lastPublishedAt ?? "never recorded"),
    "Queued rows: " + queued.length + (lateRows.length ? " (" + lateRows.length + " overdue)" : ""),
    "Earliest queued row: " + (report.earliestQueuedScheduledAt ?? "none carries a scheduled time"),
    "Deferred by the publisher: " + report.deferredQueuedRows + " of " + queued.length + " queued row(s) carry a deferral history",
    ...(retiredRows.length ? ["Retired rows: " + retiredRows.length + " (status retired, kept for the record, not waiting and will not publish)"] : []),
    ...(retired.length
      ? ["Queued rows with no media: " + retired.length + " of " + queued.length + " queued row(s) point at no media (no video_url, or marked sourceMediaMissing): " + retired.slice(0, 10).map((row) => "`" + row.id + "`").join(", ") + ". These are not a publisher stall - the publisher cannot offer them until their media is restored or the rows are closed."]
      : []),
    ...lateRows.map((row) => {
      const why = queuedRowReason(row);
      return "  - " + row.scheduled_at + "  " + (row.title ?? row.id) + "\n    why: " + (why ?? "no reason recorded on the row");
    }),
    ...authFailures.map((failure) => "  - " + failure.platform + " rejected the credential: " + failure.error),
    ...(authFailures.length ? ["Reconnect: " + reconnectTargets(authFailures).join(" | ")] : []),
    "",
    stalledReason
      ? "A publisher run has been requested. If the queue is still stalled at the next hourly check, publishing is down and needs a look."
      : "No publisher run was requested: a rejected credential is not fixed by a retry. Reconnect it and the next attempt will say whether it took.",
  ];

  // issueOnly is read above, next to the forced stall it guards.
  const titleDetail = lateRows[0]?.id
    ?? (authFailures[0] ? authFailures[0].platform + " credential" : "no overdue row");
  const issueTitle = STALL_TITLE_PREFIX + " (" + titleDetail + ")";
  const issueBody = [
    "The publish stall guard found publishing unhealthy at " + report.checkedAt + ".",
    "",
    "```json",
    JSON.stringify(report, null, 2),
    "```",
    "",
    "- Reason: " + reason,
    ...(forceStall ? ["", "This is a forced test of the alarm. Publishing is not known to be stalled; the next green guard run closes this issue by itself."] : []),
    "- Last publish: " + (report.lastPublishedAt ?? "never recorded"),
    "- Kind: " + kindLine,
    "- Queued rows: " + queued.length,
    "- Failed content rows: " + failedContent.length + (failedContentReadError ? " (read failed: " + failedContentReadError + ")" : ""),
    ...failedContent.map((row) => "- Failed row `" + row.id + "` (" + String(row.content_table ?? "?") + " " + String(row.content_id ?? "?") + "): " + (row.error_message ?? "no reason recorded on the row")),
    "- Earliest queued row: " + (report.earliestQueuedScheduledAt ?? "none carries a scheduled time"),
    "- Deferred by the publisher: " + report.deferredQueuedRows + " of " + queued.length + " queued row(s) carry a deferral history",
    "- Read an empty overdue list with care: a deferred row is pushed six hours forward each time it comes due, so it never becomes overdue. Check whether the earliest queued row moved before calling the queue healthy.",
    ...(retiredRows.length ? ["- Retired rows: " + retiredRows.length + " (status retired, kept for the record, not waiting and will not publish)"] : []),
    ...(retired.length
      ? ["- Queued rows with no media: " + retired.length + " of " + queued.length + " queued row(s) point at no media (no video_url, or marked sourceMediaMissing): " + retired.slice(0, 10).map((row) => "`" + row.id + "`").join(", ") + ". This is not a publisher stall: the publisher cannot offer these rows until their media is restored or the rows are closed."]
      : []),
    ...lateRows.map((row) => "- Overdue row `" + row.id + "` was due at " + row.scheduled_at + (row.title ? " (" + row.title + ")" : "")),
    ...authFailures.map((failure) => "- Row `" + failure.rowId + "`: " + failure.platform + " rejected the credential (" + failure.error + ")"),
    ...(authFailures.length ? ["", "Reconnect: " + reconnectTargets(authFailures).join(" | ")] : []),
    "",
    forceStall
      ? "This is a forced test of the alarm, so no publisher run was requested. This issue closes itself on the next green guard run."
      : stalledReason
        ? "One publisher run has been requested. This issue closes itself on the next green guard run."
        : "A rejected credential is not fixed by a retry, so no publisher run was requested. This issue closes itself once no attempt has failed on the credential inside the lookback window.",
  ].join("\n");

  const subject = "[ZIKR] Publishing " + (stalledReason ? "stalled: " : "needs attention: ") + reason;
  const [webhookResult, emailResult, dispatchResult] = dryRun || issueOnly
    ? [
        "webhook: " + (issueOnly ? "issue-only run, not sent" : configured(process.env.ADMIN_QUEUE_ALERT_WEBHOOK_URL) ?? configured(process.env.ADMIN_ALERT_WEBHOOK_URL) ? "configured (dry run, not sent)" : "not configured"),
        "email: " + (configured(process.env.RESEND_API_KEY) && (configured(process.env.ADMIN_QUEUE_ALERT_EMAIL_TO) ?? configured(process.env.ADMIN_ALERT_EMAIL_TO)) && (configured(process.env.ADMIN_QUEUE_ALERT_EMAIL_FROM) ?? configured(process.env.RESEND_FROM_EMAIL)) ? "configured (dry run, not sent)" : "not configured"),
        "self-heal: " + (issueOnly ? "issue-only run, not dispatched" : (configured(process.env.GH_TOKEN) ?? configured(process.env.GITHUB_DISPATCH_TOKEN)) ? "token present (dry run, not dispatched)" : "no token configured"),
      ]
    : await Promise.all([
        sendWebhook({ event: "publish_stall", reason, ...report }),
        sendEmail(subject, lines.join("\n")),
        stalledReason
          ? requestPublisherRun()
          : Promise.resolve("self-heal: not requested, a rejected credential is not fixed by a retry"),
      ]);
  const issueResult = dryRun && !issueOnly
    ? "issue: dry run, not opened"
    : await openOrUpdateStallIssue(issueTitle, issueBody);
  console.log("[publish-stall-guard] " + [webhookResult, emailResult, dispatchResult, issueResult].join(" | "));
  console.error("[publish-stall-guard] " + (stalledReason ? "STALL: " : "CREDENTIAL: ") + reason + ".");
  appendRunSummary(
    "## Publish stall guard: " + (stalledReason ? "STALL" : "credential rejected") + "\n\n"
    + "- Reason: " + reason + "\n"
    + "- Verdict: " + kindLine + "\n"
    + "- Checked: " + report.checkedAt + "\n"
    + "- Queued: " + queued.length + " (" + lateRows.length + " overdue, " + report.deferredQueuedRows + " deferred, " + retired.length + " with no media)\n"
    + "- Failed content rows: " + failedContent.length + (failedContentReadError ? " (read failed: " + failedContentReadError + ")" : "") + "\n"
    + "- Last publish: " + (report.lastPublishedAt ?? "never recorded") + "\n"
    + "- Channels: webhook " + (channels.webhook ? "configured" : "not configured") + ", email " + (channels.email ? "configured" : "not configured") + ", self-heal token " + (channels.selfHealToken ? "present" : "absent") + "\n"
    + "- Issue: " + issueResult + "\n"
    + "- Slots: " + slotCoverage.occurrences + " checked, " + slotCoverage.uncoveredSlots.length + " empty, "
    + slotCoverage.neverProducedSlots.length + " planned but never produced, " + slotCoverage.inFlightSlots.length + " in flight\n",
  );
  process.exitCode = 1;
}

// Only run when executed directly: the test imports evaluateStall and must not
// touch the database or the network.
const directRun = process.argv[1] ? import.meta.url === pathToFileURL(process.argv[1]).href : false;
if (directRun) {
  main().catch((error) => {
    console.error("[publish-stall-guard] Failed to run:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
