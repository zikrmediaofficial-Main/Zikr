import { READER_COOKIE_PREFIXES } from "@/lib/worker-cache-policy";

/**
 * Where the admin guard sends a request whose session it could not resolve.
 *
 * The loop this exists to end, measured on production 2026-12-29: with a signed-in browser,
 * `/auth/login?next=/admin/health` forwards the signed-in visitor straight to the page they asked
 * for, the admin guard then resolves no user at all, and sends them back to
 * `/auth/login?next=/admin/health` - for ever, until the browser refuses the chain and shows its own
 * error page. Two clients, two answers about one request: the proxy authenticated it, the page did not.
 *
 * The two cases are different and must answer differently.
 *
 * A request that CARRIES a session cookie and still resolved to nobody is the disagreement itself.
 * The login form is where a session gets re-established, and it is where the chain has to end;
 * carrying `next` back into /admin is precisely what turns the end into another turn of the loop.
 *
 * A request that carries NO session cookie is an ordinary signed-out visitor. The login form is
 * right, and carrying `next` costs nothing: nothing will bounce them back, because the proxy will
 * not read them as signed in either.
 */
export function adminAnonymousDestination(input: {
  /** The request carried a Supabase session cookie. */
  carriesSession: boolean;
  /** The admin path that was asked for. */
  requestedPath: string;
}): string {
  if (input.carriesSession) return "/auth/login";
  return `/auth/login?next=${encodeURIComponent(input.requestedPath)}`;
}

/** True when any cookie name on this request is one the session client writes. */
export function carriesSessionCookie(names: readonly string[]): boolean {
  return names.some((name) => {
    const lower = name.toLowerCase();
    return READER_COOKIE_PREFIXES.some((prefix) => lower.startsWith(prefix));
  });
}
