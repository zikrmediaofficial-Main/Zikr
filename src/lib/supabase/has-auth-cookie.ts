/**
 * Does this browser hold a Supabase session cookie, and is the session in it still alive?
 *
 * @supabase/ssr keeps the session in a cookie named sb-<ref>-auth-token (chunked into .0, .1 …
 * when it is large), holding a base64-encoded JSON session. Two questions are asked of it here:
 *
 *   hasSupabaseAuthCookie()     - is there a cookie at all?
 *   hasLiveSessionCookie()      - is there a cookie, and does its session still have time left?
 *
 * A visitor without the cookie has no session to read, and anything that would call an
 * authenticated endpoint can skip the call instead of making it and taking a 401. On 2026-12-19
 * /api/user/settings served 382 refusals in 24 hours - a fifth of its traffic - all of them
 * requests from visitors who were never signed in.
 *
 * The expiry question matters separately: a browser can hold a cookie whose token died weeks ago,
 * and a check that only looks for the cookie would still let that browser make the request and
 * take the 401. `hasLiveSessionCookie` answers that, and it is deliberately conservative - if the
 * value cannot be read, it says yes and the call is made, because a parse failure is this module's
 * bug and must not silently switch a reader's settings sync off.
 */

const SKEW_SECONDS = 60;

function sessionCookieParts(): string[] {
  if (typeof document === "undefined") return [];
  return document.cookie
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith("sb-") && part.includes("-auth-token"))
    .map((part) => part.slice(part.indexOf("=") + 1));
}

export function hasSupabaseAuthCookie(): boolean {
  return sessionCookieParts().length > 0;
}

/**
 * The session's own expiry, or null when it cannot be read.
 *
 * @supabase/ssr writes `base64-<payload>`; older versions wrote the raw JSON. Chunks arrive as
 * sb-…-auth-token.0, .1, … and have to be joined in order before they mean anything.
 */
function readSessionExpiry(): number | null {
  if (typeof document === "undefined") return null;
  const chunks = document.cookie
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith("sb-") && part.includes("-auth-token"))
    .map((part) => {
      const [name, ...rest] = part.split("=");
      const suffix = name.slice(name.lastIndexOf("-auth-token") + "-auth-token".length);
      const order = suffix.startsWith(".") ? Number(suffix.slice(1)) : 0;
      return { order: Number.isFinite(order) ? order : 0, value: rest.join("=") };
    })
    .sort((a, b) => a.order - b.order);
  if (chunks.length === 0) return null;

  let raw = chunks.map((chunk) => chunk.value).join("");
  try {
    raw = decodeURIComponent(raw);
  } catch {
    /* leave it as it came */
  }
  if (raw.startsWith("base64-")) {
    const encoded = raw.slice("base64-".length);
    try {
      raw = atob(encoded.replace(/-/g, "+").replace(/_/g, "/"));
    } catch {
      return null;
    }
  }
  try {
    const parsed = JSON.parse(raw) as { expires_at?: number } | null;
    return typeof parsed?.expires_at === "number" ? parsed.expires_at : null;
  } catch {
    return null;
  }
}

export function hasLiveSessionCookie(): boolean {
  if (!hasSupabaseAuthCookie()) return false;
  const expiresAt = readSessionExpiry();
  if (expiresAt === null) return true; // unreadable is not proof of expiry
  return expiresAt > Math.floor(Date.now() / 1000) + SKEW_SECONDS;
}
