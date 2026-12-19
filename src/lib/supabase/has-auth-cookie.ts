/**
 * Does this browser hold a Supabase session cookie?
 *
 * @supabase/ssr keeps the session in a cookie named sb-<ref>-auth-token (chunked into .0, .1 …
 * when it is large). A visitor without that cookie has no session to read, so anything that would
 * call an authenticated endpoint can skip the call instead of making it and taking a 401.
 *
 * On 2026-12-19 /api/user/settings served 382 refusals in 24 hours - a fifth of its traffic - all
 * of them requests from visitors who were never signed in. This is the cheap check that stops them
 * at the client, and it is the same signal the header uses before it reads the session at all.
 */
export function hasSupabaseAuthCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie
    .split(";")
    .some((part) => part.trim().startsWith("sb-") && part.includes("-auth-token"));
}
