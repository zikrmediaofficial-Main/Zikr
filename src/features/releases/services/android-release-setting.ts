import type { AndroidReleaseSetting } from "./github-android-release";

/**
 * The admin pin, resolved from a read that may not have happened.
 *
 * The download endpoints used to treat an unreadable `site_settings` row as fatal: the read threw,
 * the route caught it, and every visitor got 503 on the one path that exists to hand them the app.
 * That is what happened from 22 December, when the Supabase project started answering 402 to every
 * request - the download was down for a reason that has nothing to do with the file, which was
 * published on GitHub and reachable the whole time.
 *
 * So an unreadable row now resolves to the seeded default instead of throwing. The seeded value of
 * this row is {"mode":"auto","releaseTag":null} (20261002170000_android_release_control_seed), so
 * this falls back to the behaviour the row has unless an admin changed it - it does not invent a
 * policy.
 *
 * THE TRADE, stated rather than buried: if an admin HAS pinned an older release, an outage serves
 * the newest stable release instead of the pinned one. That is availability chosen over the pin.
 * The caller logs every fallback under the words "android_release pin unreadable, serving auto", so
 * the count is answerable from logs rather than guessed at, and the fallback is per read - the next
 * read that succeeds honours the pin again.
 */
export type ReleaseSettingRead = {
  value?: AndroidReleaseSetting | null;
  error?: { code?: string | null; message?: string | null } | null;
};

export type ResolvedReleaseSetting = {
  setting: AndroidReleaseSetting;
  /** True when the row could not be read, so the seeded default was used instead. */
  unreadable: boolean;
};

/** The seeded value of the row: no pin, newest stable release wins. */
export function autoReleaseSetting(): AndroidReleaseSetting {
  return { mode: "auto", releaseTag: null };
}

export function resolveAndroidReleaseSetting(
  read: ReleaseSettingRead,
): ResolvedReleaseSetting {
  if (read.error) return { setting: autoReleaseSetting(), unreadable: true };

  const value = read.value ?? null;
  if (value && (value.mode === "pinned" || value.mode === "github-supabase")) {
    return { setting: value, unreadable: false };
  }

  return { setting: autoReleaseSetting(), unreadable: false };
}
