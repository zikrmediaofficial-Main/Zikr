// The user the proxy already verified, carried to the handler on the forwarded request.
//
// Why this exists: the admin guard re-verifies the session that the middleware verified a few
// milliseconds earlier on the same request. `resolveAdminAccess` (src/features/admin/services/admin.ts)
// makes four sequential round trips - createClient, auth.getUser, the profiles row, the role
// assignment - and the second of those is a network call the proxy has already paid. Measured
// 2026-12-31 on /admin/social/written-studio, which renders no data of its own: 1.6 s, 11.0 s and
// 10.4 s on three consecutive requests, then 418-592 ms for six requests twenty minutes later in the
// same session. Every read on that path has a 5 s ceiling (src/lib/supabase/server.ts), so the 10 s
// samples are two ceilings paid in sequence, and one of the two is a verification that had already
// been done.
//
// The rule that makes it safe is not "the header is present": it is that the proxy deletes whatever
// arrived and then writes its own answer, so an inbound copy can never survive. applyVerifiedUser
// does that in one place and a test proves both halves of it.

export const VERIFIED_USER_HEADER = "x-zikr-verified-user";
export const VERIFIED_EMAIL_HEADER = "x-zikr-verified-email";

export type VerifiedUser = { id: string; email?: string };

/** A Supabase user id is a UUID; anything else was not written by the proxy. */
const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Write the verified user onto forwarded headers, or clear it.
 *
 * Delete first, always, and then set only what was verified. That order is the whole security
 * property: with no user the header is absent rather than whatever the client sent, and with a user
 * it is the proxy's answer rather than the client's.
 */
export function applyVerifiedUser(
  headers: { set(name: string, value: string): void; delete(name: string): void },
  user: VerifiedUser | null,
): void {
  headers.delete(VERIFIED_USER_HEADER);
  headers.delete(VERIFIED_EMAIL_HEADER);
  if (!user) return;
  if (!USER_ID.test(user.id)) return;
  headers.set(VERIFIED_USER_HEADER, user.id);
  const email = (user.email ?? "").trim();
  if (email) headers.set(VERIFIED_EMAIL_HEADER, email);
}

/**
 * What the handler may trust from those headers.
 *
 * A missing, empty or malformed id is null, and the caller then does what it does today: verify the
 * session itself. So a proxy that stops setting the header, or a route the matcher does not cover,
 * costs one extra round trip rather than an unauthenticated admin.
 */
export function readVerifiedUser(get: (name: string) => string | null): VerifiedUser | null {
  const id = (get(VERIFIED_USER_HEADER) ?? "").trim();
  if (!USER_ID.test(id)) return null;
  const email = (get(VERIFIED_EMAIL_HEADER) ?? "").trim();
  return { id, ...(email ? { email } : {}) };
}
