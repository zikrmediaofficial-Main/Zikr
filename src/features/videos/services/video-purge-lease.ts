/**
 * The purge lock is a lease, not a boolean.
 *
 * video_purge_in_progress is set true before ZIKR-owned generated media is purged and
 * cleared when the purge finishes. Nothing compared its age against anything, so a purge
 * that crashed between the two left value=true for ever: every job that asks
 * isVideoGenerationPaused() returned true and did nothing, and the automation switch
 * refused to change while "the purge was running" - so the one control that looked like
 * the fix was blocked by the fault it was supposed to repair. A purge cannot legitimately
 * run for an hour.
 *
 * This module turns the row into a lease with an age. Callers get four states instead of
 * a boolean, so "the lock is held" and "the lock cannot be read" stop being the same
 * sentence, and an expired lease is reported by the job that takes it over rather than
 * being honoured silently for ever.
 */

import { isVideoPurgeInProgress } from "./background-job-settings";

/** A purge of generated media cannot legitimately hold the lock for longer than this. */
export const PURGE_LEASE_MINUTES = 60;

export type PurgeLeaseState = "clear" | "active" | "expired" | "unreadable";

export type PurgeLease = {
  state: PurgeLeaseState;
  /** Minutes since the lock row was written, when the row carries a usable timestamp. */
  ageMinutes: number | null;
  description: string | null;
};

const UNREADABLE: PurgeLease = { state: "unreadable", ageMinutes: null, description: null };

/**
 * Read the lock row as a lease. The shape rules match isVideoPurgeLockResponseActive:
 * duplicate rows or a malformed payload are unreadable, not "no lock".
 */
export function readPurgeLease(response: unknown, now: number = Date.now()): PurgeLease {
  if (!Array.isArray(response) || response.length > 1) return UNREADABLE;
  if (response.length === 0) return { state: "clear", ageMinutes: null, description: null };

  const row = response[0];
  if (typeof row !== "object" || row === null || Array.isArray(row)) return UNREADABLE;
  const record = row as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(record, "value") || record.value === undefined) return UNREADABLE;

  const description = typeof record.description === "string" ? record.description : null;
  if (!isVideoPurgeInProgress(record.value)) return { state: "clear", ageMinutes: null, description };

  const updatedAt = typeof record.updated_at === "string" ? Date.parse(record.updated_at) : Number.NaN;
  if (!Number.isFinite(updatedAt)) {
    // It is on and we cannot date it: unreadable, which fails closed like the boolean did.
    return { state: "unreadable", ageMinutes: null, description };
  }

  const ageMinutes = Math.max(0, Math.round((now - updatedAt) / 60_000));
  return { state: ageMinutes > PURGE_LEASE_MINUTES ? "expired" : "active", ageMinutes, description };
}

/** Whether the lease should still stop video generation. An expired lease does not. */
export function purgeLeaseBlocksGeneration(lease: PurgeLease): boolean {
  return lease.state === "active" || lease.state === "unreadable";
}

/** One line a job can log when it acts on a lease, including the age it is acting on. */
export function describePurgeLease(lease: PurgeLease): string {
  switch (lease.state) {
    case "clear":
      return "no purge lease";
    case "active":
      return `purge lease held, ${lease.ageMinutes} min old`;
    case "expired":
      return `purge lease expired at ${lease.ageMinutes} min (limit ${PURGE_LEASE_MINUTES}); taking it over`;
    default:
      return "purge lease unreadable: the row is malformed, duplicated or undated";
  }
}
