/**
 * Two things the proxy owes the request it is forwarding, both about the session.
 *
 * 1. Carry a refreshed session to the request the handler actually reads.
 *    The proxy refreshes an expired access token and writes the new cookies onto
 *    the response (and onto `request.cookies`), but the headers handed to
 *    `NextResponse.next()` were snapshotted before that refresh ran. The route
 *    handler then built its own Supabase client from the stale `cookie` header,
 *    `getUser()` found no user, and it answered 401 "Unauthorized" to a signed-in
 *    admin whose next request would have worked. On 2026-12-17 that was the red
 *    badge on the generate-next button.
 *
 * 2. Know when there is no session to read at all.
 *    `supabase.auth.getUser()` runs on every non-asset request, and the Supabase
 *    client is constructed before it. A request carrying no Supabase session
 *    cookie cannot belong to a signed-in user, so asking is pure cost - and on
 *    /auth/login, which is no-store, it is cost paid on the route that has to
 *    start a cold isolate.
 */
export function withRefreshedCookies(
  headers: Headers,
  cookies: readonly { name: string; value: string }[],
): Headers {
  const forwarded = new Headers(headers);
  if (cookies.length === 0) return forwarded;
  const serialized = cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
  forwarded.set("cookie", serialized);
  return forwarded;
}

/**
 * The cookie prefix @supabase/ssr writes for a project: `sb-<ref>-auth-token`,
 * and the same name with a numeric suffix when the session is chunked.
 * Derived from the project URL rather than hardcoded, so it follows the project
 * the deployment actually talks to.
 */
export function supabaseAuthCookiePrefix(supabaseUrl: string): string | null {
  try {
    const ref = new URL(supabaseUrl).hostname.split(".")[0];
    if (!ref) return null;
    return `sb-${ref}-auth-token`;
  } catch {
    return null;
  }
}

/**
 * Whether this request carries a Supabase session cookie worth validating.
 *
 * A false here means "anonymous, do not call getUser()". A stale, expired or
 * malformed token still counts as carrying one: the refresh and the failure both
 * have to happen for the user to be told anything true, so this only skips the
 * case where there is nothing to read. A PKCE code-verifier cookie is not a
 * session and does not count.
 */
export function carriesSupabaseSession(
  cookies: readonly { name: string }[],
  supabaseUrl: string,
): boolean {
  const prefix = supabaseAuthCookiePrefix(supabaseUrl);
  if (!prefix) return true; // Unknown project: never skip the session read.
  return cookies.some((cookie) => {
    if (cookie.name === prefix) return true;
    const suffix = cookie.name.slice(prefix.length);
    return cookie.name.startsWith(prefix) && /^\.\d+$/.test(suffix);
  });
}
