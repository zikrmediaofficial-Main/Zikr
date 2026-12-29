import { sanitizeInternalPath } from "../safe-redirect";

/**
 * Where a signed-in visitor goes when they land on an auth page.
 *
 * The proxy sends an anonymous request for a protected page to
 * /auth/login?next=<the page it asked for>. A moment later that same browser is
 * signed in again - a refresh token that rotated under a concurrent request is
 * the usual way - and the auth-only branch answered /profile regardless of the
 * `next` it had just been given. An admin navigating the panel therefore landed
 * on their own profile, with no explanation and no way back to what they
 * clicked. Measured on 2026-12-29: /admin 3 of 4 navigations, /admin/video/studio
 * 3 of 6, /admin/seerah 2 of 3.
 *
 * So the auth-only redirect keeps the request: whatever `next` the visitor was
 * already carrying, sanitised the same way every other post-auth path is.
 * /profile stays the answer when there is no next, or when next is not a path we
 * are willing to send someone to - including another auth page, which would loop.
 */
const AUTH_ONLY_PATHS = ["/auth/login", "/auth/register"] as const;

function isAuthOnly(pathname: string): boolean {
  return AUTH_ONLY_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}

export function signedInLandingPath(next: unknown): string {
  const requested = sanitizeInternalPath(next);
  const pathname = requested.split(/[?#]/, 1)[0] ?? "";
  return isAuthOnly(pathname) ? "/profile" : requested;
}
