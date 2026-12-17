/**
 * Carry a refreshed session to the request the route handler actually reads.
 *
 * The proxy refreshes an expired access token and writes the new cookies onto the
 * response (and onto `request.cookies`), but the headers handed to
 * `NextResponse.next()` were snapshotted before that refresh ran. The route
 * handler then built its own Supabase client from the stale `cookie` header,
 * `getUser()` found no user, and it answered 401 "Unauthorized" to a signed-in
 * admin whose next request would have worked. On 2026-12-17 that was the red
 * badge on the generate-next button.
 *
 * Serializing the cookies here, from the same store the refresh wrote to, makes
 * the forwarded request carry the session the refresh just produced. It is not a
 * retry: the handler runs once, with the right cookie.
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
