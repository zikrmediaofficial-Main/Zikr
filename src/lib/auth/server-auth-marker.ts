// The identity a server render already resolved, handed to the browser instead of being resolved again.
//
// `AuthStateProvider` is a client provider in the shell. On mount it lazy-imports @supabase/supabase-js
// and reads the session, on every page, because a prerendered shell knows nothing about the visitor.
// On the admin panel that read is waste: src/app/(ar)/admin/layout.tsx has already resolved the
// profile through requireAdmin() and renders its email and role into the HTML. Measured 2026-12-31,
// the two Supabase chunks are 256 KB of the 1,071 KB of script every admin route fetches, and they
// are fetched to learn something the page was handed at render time.
//
// So the admin layout renders this marker and the provider uses it when it is there. Absent - every
// page that is not the panel - the provider does exactly what it does today.

export const SERVER_AUTH_MARKER_ID = "zikr-server-auth";

export type ServerAuthIdentity = { id: string; email: string | null; isAdmin: boolean };

const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Parse the marker's JSON.
 *
 * Anything that is not a well-formed identity is null, and the caller then reads the session itself:
 * a marker this code cannot trust must cost a round trip, never a wrong answer about who is signed in.
 */
export function parseServerAuthIdentity(raw: string | null | undefined): ServerAuthIdentity | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const record = value as { id?: unknown; email?: unknown; isAdmin?: unknown };
  const id = typeof record.id === "string" ? record.id.trim() : "";
  if (!USER_ID.test(id)) return null;
  const email = typeof record.email === "string" && record.email.trim() ? record.email.trim() : null;
  return { id, email, isAdmin: record.isAdmin === true };
}

/** The marker's JSON as the server writes it. */
export function serializeServerAuthIdentity(identity: ServerAuthIdentity): string {
  return JSON.stringify({ id: identity.id, email: identity.email, isAdmin: identity.isAdmin });
}
