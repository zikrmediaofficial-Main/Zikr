/**
 * Holding a queue row is a state, not a date somebody typed.
 *
 * The convention was written down on 2026-12-16 (commit c6d4bcef, #611) and never had code:
 * a held row moved `scheduled_at` to 2099-01-01T00:00:00Z and recorded the original time, the
 * moment and the reason in `metadata`. It was applied by hand, and every hold in production
 * drifted to 2027-01-01T00:00:00Z instead - a date that comes due in eleven days. Midnight is not
 * a publish slot, so on that date the held rows become claimable at once, outside every slot.
 *
 * A date far enough out to be safe always comes due; 2099 has the same defect with a longer fuse.
 * So the sentinel below is not the safety mechanism, it is the marker. What keeps a held row from
 * publishing is that it is recognisably held: the sentinel, the record, and the release condition.
 * This module is the only thing that may write the sentinel, which is what stops the next person
 * from parking a row by typing a year into `scheduled_at`.
 */

/** The documented sentinel. Cited from commit c6d4bcef so the next reader sees why this year. */
export const QUEUE_HOLD_SENTINEL_ISO = "2099-01-01T00:00:00.000Z";

export type QueueHoldRecord = {
  /** The time the row had before it was held, so a release can restore it rather than guess. */
  heldFromScheduledAt: string | null;
  heldAt: string;
  heldBy: string;
  /** Why the row is held. Required: a hold nobody can explain is indistinguishable from a stall. */
  holdReason: string;
  /** What clears it, in the words of whoever held it, so the row can answer for itself. */
  release: string;
};

export type QueueHoldRow = {
  id: string;
  status: string;
  scheduled_at: string | null;
  metadata: Record<string, unknown> | null;
};

export type QueueHoldPlan =
  | { ok: true; scheduledAt: string; metadata: Record<string, unknown> }
  | { ok: false; reason: string };

export type QueueReleasePlan =
  | { ok: true; scheduledAt: string; metadata: Record<string, unknown> }
  | { ok: false; reason: string };

function holdOf(metadata: Record<string, unknown> | null): QueueHoldRecord | null {
  const hold = metadata?.hold;
  if (!hold || typeof hold !== "object" || Array.isArray(hold)) return null;
  const record = hold as Record<string, unknown>;
  const reason = typeof record.holdReason === "string" ? record.holdReason : typeof record.reason === "string" ? record.reason : "";
  return {
    heldFromScheduledAt: typeof record.heldFromScheduledAt === "string" ? record.heldFromScheduledAt : null,
    heldAt: typeof record.heldAt === "string" ? record.heldAt : "",
    heldBy: typeof record.heldBy === "string" ? record.heldBy : "",
    holdReason: reason,
    release: typeof record.release === "string" ? record.release : "",
  };
}

/**
 * Hold one row.
 *
 * It refuses three things rather than doing them quietly: a hold with no reason, a hold on a row
 * that is already held (holding twice loses the original time and turns a release into a guess),
 * and a hold on a row that is already terminal.
 */
export function planQueueHold(input: {
  row: QueueHoldRow;
  heldBy: string;
  reason: string;
  release: string;
  now?: Date;
}): QueueHoldPlan {
  const reason = input.reason.trim();
  if (!reason) return { ok: false, reason: "a hold needs a reason; a row parked without one cannot be told from a stall" };
  const release = input.release.trim();
  if (!release) return { ok: false, reason: "a hold needs the condition that clears it, in words a person can act on" };
  const heldBy = input.heldBy.trim();
  if (!heldBy) return { ok: false, reason: "a hold needs to name who set it" };
  if (input.row.status === "published" || input.row.status === "retired") {
    return { ok: false, reason: `row is ${input.row.status}; a terminal row is not held, it is finished` };
  }
  const existing = holdOf(input.row.metadata);
  if (existing) return { ok: false, reason: `row is already held since ${existing.heldAt || "an unrecorded moment"}; release it first` };
  if (input.row.scheduled_at === QUEUE_HOLD_SENTINEL_ISO) {
    return { ok: false, reason: "row already carries the hold sentinel without a record; that is the orphan case, not a new hold" };
  }
  const now = input.now ?? new Date();
  const record: QueueHoldRecord = {
    heldFromScheduledAt: input.row.scheduled_at,
    heldAt: now.toISOString(),
    heldBy,
    holdReason: reason,
    release,
  };
  return {
    ok: true,
    scheduledAt: QUEUE_HOLD_SENTINEL_ISO,
    metadata: { ...(input.row.metadata ?? {}), hold: record },
  };
}

/**
 * Re-anchor a hold that was written by hand before this module existed.
 *
 * planQueueHold refuses a row that already carries a hold record, because holding twice loses the
 * original time, and planQueueRelease refuses a row whose scheduled_at is not the sentinel, because
 * it will not overwrite a time a person chose. Between them those two refusals leave the rows the
 * convention left behind with nowhere to go: they are held with a real reason and a real release
 * condition, but their scheduled_at is a hand-typed year - 2027-01-01 in production - so they come
 * due, which is the exact defect this module was written to end.
 *
 * This moves such a row onto the sentinel and changes nothing else. The hold record keeps its reason,
 * its author and its release condition exactly as written, because that record is the only account of
 * why the row is parked, and the date it came from is kept beside them.
 */
export function planQueueHoldReanchor(input: {
  row: QueueHoldRow;
  now?: Date;
}): QueueHoldPlan {
  const record = holdOf(input.row.metadata);
  if (!record) return { ok: false, reason: "row carries no hold record; there is nothing to re-anchor" };
  if (input.row.status === "published" || input.row.status === "retired") {
    return { ok: false, reason: `row is ${input.row.status}; a terminal row is not held, it is finished` };
  }
  if (input.row.scheduled_at === QUEUE_HOLD_SENTINEL_ISO) {
    return { ok: false, reason: "row already sits on the hold sentinel" };
  }
  const now = input.now ?? new Date();
  const metadata = { ...(input.row.metadata ?? {}) };
  metadata.hold = {
    ...(metadata.hold as Record<string, unknown>),
    reanchoredAt: now.toISOString(),
    reanchoredFrom: input.row.scheduled_at,
  };
  return { ok: true, scheduledAt: QUEUE_HOLD_SENTINEL_ISO, metadata };
}

/**
 * Release one row.
 *
 * It refuses to restore a row whose `scheduled_at` is not the sentinel this module writes: that
 * means somebody parked it by hand, and releasing it would overwrite a time a person chose with a
 * time this record only thinks it knows. The release takes the slot to publish in, because "the
 * time it had before" may be long past and putting a stale time back publishes off-schedule.
 */
export function planQueueRelease(input: {
  row: QueueHoldRow;
  scheduledAt: string;
  now?: Date;
}): QueueReleasePlan {
  const record = holdOf(input.row.metadata);
  if (!record) return { ok: false, reason: "row carries no hold record; there is nothing to release" };
  if (input.row.scheduled_at !== QUEUE_HOLD_SENTINEL_ISO) {
    return { ok: false, reason: `row's scheduled_at is ${input.row.scheduled_at ?? "null"}, not the hold sentinel; somebody set that by hand and a release would overwrite it` };
  }
  const target = Date.parse(input.scheduledAt);
  if (!Number.isFinite(target)) return { ok: false, reason: "the release needs a real publish time" };
  const now = input.now ?? new Date();
  if (target <= now.getTime()) return { ok: false, reason: "the release time is in the past; a released row is claimable immediately, so name the slot it should publish in" };
  const metadata = { ...(input.row.metadata ?? {}) };
  delete metadata.hold;
  metadata.releasedFromHoldAt = now.toISOString();
  metadata.releasedFromHoldBy = record.heldBy;
  metadata.releasedFromHoldReason = record.holdReason;
  return { ok: true, scheduledAt: new Date(target).toISOString(), metadata };
}
