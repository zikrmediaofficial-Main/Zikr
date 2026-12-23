/**
 * One film per publish slot per Cairo day, as the writers share it.
 *
 * The rule itself is a partial unique index in Postgres (migration
 * 20261223053000_video_request_one_per_slot_day.sql): `(publish_slot_id, Cairo day of created_at)`
 * where the slot stamp is present. A constraint is the only form of this rule that holds whichever
 * path writes the row - the scheduler's dispatch, the worker's own six-hourly seeding, a manual run -
 * so it lives there and not in either caller.
 *
 * This module is the other half: what a writer does when the database says no. A unique violation
 * arriving as an exception would fail the generation run, and a failed run is a silent slot - the
 * exact failure mode the control centre cannot see. So the writers ask `isSlotDayConflict` first and,
 * when it is this index, log which row already covers the slot and carry on: the slot is covered,
 * not broken, and the log line is the evidence a person needs to agree.
 *
 * Kept free of the database and of any request shape, so the decision can be tested without either.
 */
/**
 * The Cairo calendar day an instant falls on, as yyyy-mm-dd.
 *
 * The same rule as `cairoDayKey` in the social services, and deliberately not imported from there:
 * this module is the videos side of a database constraint and must not drag the publishing stack into
 * a writer that only needs to know which day a row belongs to. If the two ever disagree, the index is
 * the one that decides, and the migration states it.
 */
export function cairoDayKey(value: string | Date | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const at = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(at.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const year = pick("year");
  const month = pick("month");
  const day = pick("day");
  return year && month && day ? `${year}-${month}-${day}` : null;
}

/** The index name Postgres reports in a unique violation. Also the migration's own name. */
export const SLOT_DAY_INDEX = "video_generation_requests_slot_day_unique";

/** A row as far as this rule needs it: which row, and when it was created. */
export type SlotCoveringRow = {
  id: string;
  status?: string | null;
  created_at?: string | null;
};

/**
 * Whether an error is this rule refusing a second row.
 *
 * Matched on the index name rather than on the SQLSTATE: a 23505 on this table could be the content
 * hash, the automation key or the film hash, and treating any of those as "the slot is already
 * covered" would swallow a real duplicate-content fault. PostgREST passes the database's message
 * through, so the index name is in the text.
 */
export function isSlotDayConflict(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return message.includes(SLOT_DAY_INDEX);
}

/**
 * The line a person reads when the second write was refused: which slot, which day, and which row
 * already fills it. It says "not a second film" in words, because the same log also carries runs that
 * legitimately made several films and a reader should not have to infer which case they are in.
 */
export function describeSlotCovered(input: {
  slotId: string;
  /** The Cairo day the refused row was being written for, yyyy-mm-dd. */
  day: string;
  /** Rows already carrying this slot stamp, newest first or in any order. */
  covering: readonly SlotCoveringRow[];
}): string {
  const sameDay = input.covering.filter((row) => row.created_at && cairoDayKey(row.created_at) === input.day);
  const row = sameDay[0] ?? input.covering[0];
  if (!row) {
    return `slot ${input.slotId} already has a request on ${input.day}; this is not a second film`;
  }
  const status = row.status ? ` (${row.status})` : "";
  return `slot ${input.slotId} is already covered by request ${row.id}${status} on ${input.day}; this is not a second film`;
}
