import type { AdminProfile } from './admin';

/**
 * A short-lived, per-isolate cache of what a session's permissions already
 * resolved to.
 *
 * Every admin request resolves the same four things: a Supabase client, the
 * session, the profiles row and the role assignment. The first two have to run
 * on every request, because a session can end or be revoked between them and a
 * cached answer would keep a dead session alive. The last two are a lookup of
 * facts that change only when someone changes them, and a panel that fires a
 * handful of calls per page pays for that lookup on each one.
 *
 * So this caches the resolved profile, never the session: the caller still
 * verifies the session, and only the role lookup is skipped.
 *
 * Invalidation is explicit and immediate. A role change bumps that user's
 * version and drops the entry, so the next request in this isolate reads the
 * database again instead of waiting for the TTL. The TTL is the backstop for
 * the case the version counter cannot reach: a role changed by another
 * isolate, or by the database directly, bumps nothing here.
 *
 * The key is the user id from the verified session, never anything the request
 * supplies, so one session can never read another's entry.
 */
export const ADMIN_ACCESS_TTL_MS = 60_000;

// 15 s -> 60 s, 2026-12-31. What still covers a change inside that minute:
//
// - A role changed through the panel calls the explicit invalidation below (the per-user version
//   bump plus the entry drop), so the next request in this isolate reads the database again. The
//   TTL was never the mechanism for that case, and it still is not.
// - The session is verified on every request regardless: this caches only what the session resolved
//   to, never the session, so an ended or revoked session cannot ride an entry.
// - What the TTL alone bounds is a role changed by another isolate or directly in the database, and
//   the window for that goes from 15 s to 60 s. That is the whole of the trade.
//
// Said plainly, because it is the honest limit of this change: it only helps an isolate that serves
// consecutive requests. A request that lands on a fresh isolate misses this cache whatever the TTL
// is, and isolate churn is exactly what the 2026-12-31 measurements showed (three requests 1.2 s
// apart answering 1.6 s, 11.0 s, 10.4 s). The change that removes the wait is not this one; this one
// only makes the warm case warmer.

type CacheEntry = {
  profile: AdminProfile;
  expiresAt: number;
  version: number;
};

const entries = new Map<string, CacheEntry>();
const versions = new Map<string, number>();

export function adminAccessVersion(userId: string): number {
  return versions.get(userId) ?? 0;
}

export function readCachedAdminAccess(userId: string, now: number = Date.now()): AdminProfile | null {
  const entry = entries.get(userId);
  if (!entry) return null;
  if (entry.expiresAt <= now || entry.version !== adminAccessVersion(userId)) {
    entries.delete(userId);
    return null;
  }
  return entry.profile;
}

export function cacheAdminAccess(profile: AdminProfile, now: number = Date.now()): void {
  entries.set(profile.id, {
    profile,
    expiresAt: now + ADMIN_ACCESS_TTL_MS,
    version: adminAccessVersion(profile.id),
  });
}

/**
 * A role change calls this for the account it changed. Bumping the version and
 * dropping the entry are both done here so that a later store for that user,
 * which reads the version it is writing under at store time, cannot resurrect
 * the entry this call just removed.
 */
export function invalidateAdminAccess(userId: string): void {
  versions.set(userId, adminAccessVersion(userId) + 1);
  entries.delete(userId);
}

/** Test seam: one test's entries must not decide another's. */
export function resetAdminAccessCache(): void {
  entries.clear();
  versions.clear();
}
