import { READER_COOKIE_PREFIXES } from "@/lib/worker-cache-policy";

/**
 * What the admin guard does when it could not resolve a session.
 *
 * The loop this exists to end, measured on production 2026-12-29: with a signed-in browser,
 * `/auth/login?next=/admin/health` forwards the visitor straight to the page they asked for, the
 * admin guard then resolves no user at all, and sends them back to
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
 * not read them as signed in either. That is the case the governance check guards, and it is why
 * the deep-link URL is still built in the admin service itself.
 */
export type AdminAnonymousDecision = "login" | "login-with-destination";

export function decideAdminAnonymous(input: { carriesSession: boolean }): AdminAnonymousDecision {
  return input.carriesSession ? "login" : "login-with-destination";
}

/** True when any cookie name on this request is one the session client writes. */
export function carriesSessionCookie(names: readonly string[]): boolean {
  return names.some((name) => {
    const lower = name.toLowerCase();
    return READER_COOKIE_PREFIXES.some((prefix) => lower.startsWith(prefix));
  });
}
