/**
 * One read of /api/reminders/background per app start.
 *
 * Three places needed the same document: the salawat reminder, the dhikr reminder and the
 * timezone sync. Each mounted its own effect and each fetched on mount, so a page that showed
 * two reminder panels asked for the same row twice, and an Android reader who left the app open
 * produced sixty-four calls in two hours. The read is cached here instead, as a promise, so
 * concurrent mounts share one request and a second mount after it settles reads the value
 * without touching the network.
 *
 * Writes are not cached: a settings change still goes to the API, and the next app start reads
 * the saved row again. resetBackgroundReminderSettingsCache exists for tests and for a session
 * change, not for production callers.
 */
export type BackgroundReminderSettings = {
  timezone?: string | null;
  salawat_enabled?: boolean;
  salawat_interval_minutes?: number;
  quiet_hours_start?: string | null;
  quiet_hours_end?: string | null;
  dhikr_enabled?: boolean;
  dhikr_interval_minutes?: number;
};

let inFlight: Promise<BackgroundReminderSettings | null> | null = null;
let settled = false;
let value: BackgroundReminderSettings | null = null;

export function fetchBackgroundReminderSettings(): Promise<BackgroundReminderSettings | null> {
  if (settled) return Promise.resolve(value);
  if (inFlight) return inFlight;
  inFlight = fetch("/api/reminders/background", { cache: "no-store" })
    .then(async (response) => {
      if (!response.ok) return null;
      return (await response.json()) as BackgroundReminderSettings;
    })
    .catch(() => null)
    .then((data) => {
      value = data;
      settled = data !== null;
      inFlight = null;
      return data;
    });
  return inFlight;
}

export function resetBackgroundReminderSettingsCache(): void {
  inFlight = null;
  settled = false;
  value = null;
}
