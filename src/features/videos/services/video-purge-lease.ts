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

/**
 * How long a lease has been held, in words. Minutes below the hour, hours and minutes above it: "1085 دقيقة"
 * makes a person do the division that the page exists to have already done.
 */
export function purgeLeaseAgeAr(minutes: number): string {
  if (minutes < 60) return `${minutes} دقيقة`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder === 0 ? `${hours} ساعة` : `${hours} ساعة و${remainder} دقيقة`;
}

/** The lease's state in his words, so the line reads like the switches above it. */
export function purgeLeaseStateAr(lease: PurgeLease): string {
  if (lease.state === "active") return "مقفول";
  if (lease.state === "expired") return "انتهت مهلته";
  return "غير مضبوط";
}

/**
 * The one line the control centre prints about the purge lock. Null when the lock is clear: a line that says
 * "no lock" every time is a line people stop reading, and the owner asked for nothing at all in that case.
 */
export function purgeLeaseLineAr(lease: PurgeLease): string | null {
  if (lease.state === "clear") return null;
  if (lease.state === "unreadable") {
    return `قفل التنظيف غير مضبوط: الصف غير قابل للقراءة أو بلا تاريخ، ويُعدّ قفلًا حتى يُصلح — فلا توليد ولا تغيير للمفاتيح.`;
  }
  // A lease in one of these two states always carries its age: readVideoPurgeLease sets it from the
  // row's timestamp, and returns "unreadable" instead when the row has none. So this branch is not
  // reachable through the state machine today. It is written out anyway, because the alternative is
  // `lease.ageMinutes ?? 0`, which would report a lock held for zero minutes on the day a refactor
  // let a null through - the same coercion, on the same nullable field, as the four this series
  // removed. An unreachable coercion is a coercion waiting for a refactor.
  if (lease.ageMinutes === null) {
    return `قفل التنظيف ممسوك، وعمره غير متاح: الصف لا يحمل تاريخًا يُحسب منه، ويُعدّ قفلًا حتى يُصلح — فلا توليد ولا تغيير للمفاتيح.`;
  }
  const age = purgeLeaseAgeAr(lease.ageMinutes);
  if (lease.state === "expired") {
    return `قفل التنظيف تجاوز مهلته: ممسوك منذ ${age}، والحد ${PURGE_LEASE_MINUTES} دقيقة، فلا يمنع التوليد ولا تغيير المفاتيح.`;
  }
  return `قفل التنظيف ممسوك منذ ${age}، فيمنع التوليد وتغيير المفاتيح حتى يُحرَّر أو تنتهي مهلته (${PURGE_LEASE_MINUTES} دقيقة).`;
}
