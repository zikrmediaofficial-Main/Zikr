/**
 * When the VAPID key pair was made, and when it was last replaced.
 *
 * On 2026-12-19 a browser subscription created on 21 November had every push answered with HTTP
 * 403 by the push service. The obvious cause was a key rotation: a subscription is bound to the
 * public key it was created with, so a pair replaced afterwards makes every later push a refusal.
 * The bundle carried only `keys` and `publicKey`, so the question could not be answered - there
 * was no record of when the pair was created or whether it had ever changed.
 *
 * The database writes the bundle once (`ensure_push_vapid_bundle` inserts and does nothing on
 * conflict), so a rotation is not possible through the current code. That is a fact about today's
 * code, not a guarantee about tomorrow's: the moment a replacement path exists, a 403 becomes
 * unexplainable again unless the bundle says when it changed. So the timestamps are stamped here,
 * where the decision to write a bundle is made, rather than left to the caller to remember.
 */

export type StampedVapidBundle<T> = T & { createdAt?: string; rotatedAt?: string };

type BundleLike = { publicKey?: unknown; createdAt?: unknown; rotatedAt?: unknown };

/**
 * Stamp a bundle with when it was made, and with when it changed if it did.
 *
 * A bundle replacing one with a different public key is a rotation: the original creation time is
 * kept, because it is still when this lineage started, and `rotatedAt` records the change. The
 * same public key is not a rotation, and returns the stored bundle untouched.
 */
export function stampVapidBundle<T extends BundleLike>(
  existing: T | null | undefined,
  candidate: T,
  now: string,
): StampedVapidBundle<T> {
  if (!existing) {
    return {
      ...candidate,
      createdAt: typeof candidate.createdAt === "string" ? candidate.createdAt : now,
    } as StampedVapidBundle<T>;
  }

  if (existing.publicKey === candidate.publicKey) {
    return { ...existing } as StampedVapidBundle<T>;
  }

  return {
    ...candidate,
    createdAt:
      typeof existing.createdAt === "string"
        ? existing.createdAt
        : typeof candidate.createdAt === "string"
          ? candidate.createdAt
          : now,
    rotatedAt: now,
  } as StampedVapidBundle<T>;
}
