/**
 * What to do when a request carries a session cookie but getUser() says anonymous.
 *
 * Measured on 2026-12-29, after the signed-in-landing fix shipped: 18 navigations
 * of two admin URLs, 7 of them took 2, 2, 2, 4, 4, 4 or 6 HTTP redirects, and the
 * churned ones cost 5.9-11.7 seconds against 3.4-5.4 for a clean one. The pattern
 * was 6 of the first 10, then 1 of the next 8 eight minutes later - an hourly
 * access-token expiry, where concurrent requests present the same refresh token,
 * Supabase rotates it on first use, and the losers get a null user. When the token
 * is valid the check costs 43-56 ms (Server-Timing, eight navigations), so the
 * whole cost sits in that window and not in the check.
 *
 * Two things are true about the failure and they shape this decision:
 *
 * 1. The refresh may have written fresh cookies onto this request's cookie store
 *    before failing, so one more read inside the same request is cheap and is
 *    sometimes enough.
 * 2. If it was not enough, this request cannot recover the token: the winning
 *    request rotated it and the browser holds the new one, not us. Only a new
 *    request from the browser can use it. That hop cannot be removed - but it does
 *    not have to be a hop through the login page, and it does not have to be six.
 *
 * So: retry once in-request; if that fails, send the browser back to the same URL
 * carrying a marker; if the marker is already there, the session is genuinely gone
 * and the login form is the honest answer. At most one hop, never the login page
 * for a signed-in admin, and no loop.
 *
 * Single-flight refresh was considered and rejected. On Cloudflare Workers module
 * scope survives inside one isolate and consecutive requests from one browser are
 * not guaranteed to share an isolate, so it is best-effort exactly when it matters.
 * Worse, inside one isolate it would hand the waiting request the user but not the
 * refreshed cookies - those were written to the winning response - so the handler
 * would build its own client from a stale cookie and answer 401. That is the bug
 * forward-refreshed-cookies.ts already documents, reintroduced.
 *
 * The marker is a cookie rather than a query parameter so it cannot be mistaken for
 * a `next` path, it is scoped to the path that failed, and it expires in seconds so
 * a dead session does not keep looking alive.
 */
export const SESSION_RETRY_COOKIE = "zikr-auth-retry";
export const SESSION_RETRY_MAX_AGE_SECONDS = 10;

export type SessionRecovery = "proceed" | "retry-in-request" | "same-url-retry" | "login";

export function decideSessionRecovery(input: {
  /** The request carried a Supabase session cookie. */
  carriedSession: boolean;
  /** getUser() returned a user. */
  hasUser: boolean;
  /** This request is for a protected path. */
  isProtected: boolean;
  /** The marker cookie from a previous same-URL retry was present. */
  alreadyRetried: boolean;
}): SessionRecovery {
  if (input.hasUser) return "proceed";
  // A request with no session cookie is a visitor, not a failure: straight to login.
  if (!input.carriedSession) return input.isProtected ? "login" : "proceed";
  if (!input.isProtected) return "proceed";
  if (input.alreadyRetried) return "login";
  return "retry-in-request";
}

/** After an in-request retry has also failed. */
export function decideAfterRetry(alreadyRetried: boolean): SessionRecovery {
  return alreadyRetried ? "login" : "same-url-retry";
}
