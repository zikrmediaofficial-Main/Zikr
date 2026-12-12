"use client";

import { LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, LOCALE_STORAGE_KEY } from "@/lib/i18n";
import { DEFAULT_SETTINGS, normalizeSettingsDocument, type SettingsDocument } from "./settings-document";

/**
 * The device side of the settings document.
 *
 * The rest of the site reads plain localStorage keys that predate the hub
 * (zikr_azan_settings, zikr_salawat_settings, zikr:mushaf:prefs, ...). Rather than
 * rewrite every hook, the hub keeps writing those exact keys, so a setting saved
 * on the account lands where the reader's device already looks for it, and the
 * keys stay readable for signed-out visitors.
 */

export const DEVICE_KEYS = {
  azan: "zikr_azan_settings",
  prayerSettings: "zikr_prayer_settings_v2",
  salawat: "zikr_salawat_settings",
  dhikr: "zikr_dhikr_settings",
  quranReminder: "zikr_quran_reminder_v1",
  quranWird: "zikr_quran_wird",
  zakat: "zikr_zakat_reminder",
  parent: "zikr-parent-settings",
  audio: "zikr_audio_settings",
  readerPrefs: "zikr:mushaf:prefs",
  companion: "zikr-companion-listen-and-read-v1",
  owner: "zikr_settings_owner_v1",
} as const;

function readJson(key: string): Record<string, unknown> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or a full quota must never break the settings page.
  }
}

function toPrayerRecord(
  source: Record<string, unknown>,
  fallback: (id: string) => { enabled: boolean; leadMinutes: number; sound: string },
) {
  return Object.fromEntries(
    ["fajr", "dhuhr", "asr", "maghrib", "isha"].map((id) => {
      const entry = source[id];
      const record = entry && typeof entry === "object" && !Array.isArray(entry)
        ? (entry as Record<string, unknown>)
        : {};
      const base = fallback(id);
      return [
        id,
        {
          enabled: typeof record.enabled === "boolean" ? record.enabled : base.enabled,
          leadMinutes: Number.isInteger(record.leadMinutes) ? Number(record.leadMinutes) : base.leadMinutes,
          sound: typeof record.sound === "string" ? record.sound : base.sound,
        },
      ];
    }),
  );
}

/** Read the settings this device currently holds, in the hub's own shape. */
export function readDeviceSettings(userId: string | null): SettingsDocument {
  // A device that another account wrote belongs to that account: its values are
  // never offered to this one. Without this, the first paint of a second account
  // reads the first account's location and reminders before the sync effect has
  // had a chance to mirror the account's own values over them.
  const owner = readSettingsOwner();
  if (userId && owner && owner !== userId) return normalizeSettingsDocument(DEFAULT_SETTINGS);

  const azan = readJson(DEVICE_KEYS.azan);
  const prayerSettings = readJson(DEVICE_KEYS.prayerSettings);
  const salawat = readJson(DEVICE_KEYS.salawat);
  const dhikr = readJson(DEVICE_KEYS.dhikr);
  const quranReminder = readJson(DEVICE_KEYS.quranReminder);
  const wird = readJson(userId ? `${DEVICE_KEYS.quranWird}:${userId}` : DEVICE_KEYS.quranWird);
  const zakat = readJson(DEVICE_KEYS.zakat);
  const parent = readJson(DEVICE_KEYS.parent);
  const audio = readJson(DEVICE_KEYS.audio);
  const readerPrefs = readJson(DEVICE_KEYS.readerPrefs);
  const location = readJson("zikr_prayer_location_v2");

  const enabledPrayers = (azan.enabledPrayers ?? {}) as Record<string, unknown>;
  const capital: Record<string, string> = {
    fajr: "Fajr",
    dhuhr: "Dhuhr",
    asr: "Asr",
    maghrib: "Maghrib",
    isha: "Isha",
  };

  return normalizeSettingsDocument({
    prayer: {
      method: prayerSettings.method,
      asr: prayerSettings.asr,
      highLatitude: prayerSettings.highLatitude,
      midnight: prayerSettings.midnight,
      adhanVolume: prayerSettings.adhanVolume,
      adhanEnabled: prayerSettings.adhanEnabled,
      prayers: toPrayerRecord(
        (prayerSettings.prayers ?? {}) as Record<string, unknown>,
        (id) => ({
          enabled: typeof enabledPrayers[capital[id]] === "boolean" ? Boolean(enabledPrayers[capital[id]]) : true,
          leadMinutes: 0,
          sound: "",
        }),
      ),
    },
    reminders: {
      dhikr: { enabled: dhikr.enabled, intervalMinutes: dhikr.intervalMinutes },
      salawat: { enabled: salawat.enabled, intervalMinutes: salawat.intervalMinutes },
      quran: {
        enabled: quranReminder.quran_enabled,
        time: quranReminder.quran_time,
        message: quranReminder.quran_message,
      },
      quietHours: {
        enabled: Boolean(
          (salawat.quietHours as Record<string, unknown> | undefined)?.enabled,
        ),
        from: (salawat.quietHours as Record<string, unknown> | undefined)?.from,
        to: (salawat.quietHours as Record<string, unknown> | undefined)?.to,
      },
    },
    quran: {
      dailyTarget: wird.dailyTarget,
      readerScale: readerPrefs.scale,
      night: readerPrefs.night,
    },
    zakat: {
      enabled: zakat.enabled,
      calendar: zakat.calendar,
      dueDate: zakat.dueDate,
      remindDaysBefore: zakat.remindDaysBefore,
    },
    kids: {
      ageBand: parent.selectedAge,
      dailyMinutes: parent.dailyMinutes,
      breakMinutes: parent.breakReminderMinutes,
      allowed: parent.allowed,
    },
    audio: { prayer: audio.prayer, dhikr: audio.dhikr, salawat: audio.salawat },
    companion: {
      listenAndRead:
        typeof window !== "undefined" &&
        window.localStorage.getItem(DEVICE_KEYS.companion) === "on",
    },
    location:
      location.city && Number.isFinite(Number(location.latitude))
        ? {
            governorate: typeof location.governorate === "string" ? location.governorate : null,
            city: String(location.city),
            country: typeof location.country === "string" ? location.country : null,
            latitude: Number(location.latitude),
            longitude: Number(location.longitude),
            timezone: typeof location.timezone === "string" ? location.timezone : "Africa/Cairo",
          }
        : null,
  });
}

/**
 * Write the account's document into the keys the site already reads, then let
 * every live component know, so a change made on another phone shows up here
 * without a reload.
 */
/**
 * Which account last wrote these device keys.
 *
 * The device keys are shared by every account that signs in on this browser, so
 * without this the first load of a second account would offer it the first
 * account's location and reminders. With it, a different account never adopts
 * them: its own account values are mirrored over the keys instead.
 */
export function readSettingsOwner(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(DEVICE_KEYS.owner);
  } catch {
    return null;
  }
}

export function rememberSettingsOwner(userId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEVICE_KEYS.owner, userId);
  } catch {
    // Storage blocked: the account still holds everything that matters.
  }
}

export function mirrorSettingsToDevice(settings: SettingsDocument, userId: string | null): void {
  if (typeof window === "undefined") return;
  const azan = readJson(DEVICE_KEYS.azan);
  const location = readJson("zikr_prayer_location_v2");

  writeJson(DEVICE_KEYS.azan, {
    ...azan,
    enabledPrayers: Object.fromEntries(
      Object.entries(settings.prayer.prayers).map(([id, entry]) => [
        id.charAt(0).toUpperCase() + id.slice(1),
        entry.enabled,
      ]),
    ),
  });

  writeJson(DEVICE_KEYS.prayerSettings, {
    method: settings.prayer.method,
    asr: settings.prayer.asr,
    highLatitude: settings.prayer.highLatitude,
    midnight: settings.prayer.midnight,
    adhanEnabled: settings.prayer.adhanEnabled,
    adhanVolume: settings.prayer.adhanVolume,
    prayers: settings.prayer.prayers,
  });

  writeJson(DEVICE_KEYS.salawat, {
    enabled: settings.reminders.salawat.enabled,
    intervalMinutes: settings.reminders.salawat.intervalMinutes,
    quietHours: settings.reminders.quietHours,
  });

  writeJson(DEVICE_KEYS.dhikr, {
    enabled: settings.reminders.dhikr.enabled,
    intervalMinutes: settings.reminders.dhikr.intervalMinutes,
    quietHours: settings.reminders.quietHours,
  });

  writeJson(DEVICE_KEYS.quranReminder, {
    quran_enabled: settings.reminders.quran.enabled,
    quran_time: settings.reminders.quran.time,
    quran_message: settings.reminders.quran.message,
  });

  if (userId) {
    const key = `${DEVICE_KEYS.quranWird}:${userId}`;
    writeJson(key, { ...readJson(key), dailyTarget: settings.quran.dailyTarget });
  }

  writeJson(DEVICE_KEYS.zakat, {
    ...readJson(DEVICE_KEYS.zakat),
    enabled: settings.zakat.enabled,
    calendar: settings.zakat.calendar,
    dueDate: settings.zakat.dueDate,
    remindDaysBefore: settings.zakat.remindDaysBefore,
  });

  writeJson(DEVICE_KEYS.parent, {
    ...readJson(DEVICE_KEYS.parent),
    selectedAge: settings.kids.ageBand,
    dailyMinutes: settings.kids.dailyMinutes,
    breakReminderMinutes: settings.kids.breakMinutes,
    allowed: settings.kids.allowed,
  });

  writeJson(DEVICE_KEYS.audio, {
    prayer: settings.audio.prayer,
    dhikr: settings.audio.dhikr,
    salawat: settings.audio.salawat,
  });

  writeJson(DEVICE_KEYS.readerPrefs, {
    scale: settings.quran.readerScale,
    night: settings.quran.night,
  });

  try {
    window.localStorage.setItem(DEVICE_KEYS.companion, settings.companion.listenAndRead ? "on" : "off");
  } catch {
    // Best effort, as above.
  }

  if (settings.location) {
    writeJson("zikr_prayer_location_v2", {
      ...location,
      governorate: settings.location.governorate,
      city: settings.location.city,
      country: settings.location.country,
      latitude: settings.location.latitude,
      longitude: settings.location.longitude,
      timezone: settings.location.timezone,
    });
  } else if (userId) {
    // The account is the truth and it holds no saved location, so a key another
    // account left on this browser must not stand in for one. Every other key
    // above is written unconditionally and so is already replaced; this one is
    // conditional, and a stale copy here is what the prayer panel reads.
    try {
      window.localStorage.removeItem("zikr_prayer_location_v2");
    } catch {
      // Best effort, as above.
    }
  }

  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, settings.account.locale);
    document.cookie = `${LOCALE_COOKIE}=${settings.account.locale}; Path=/; Max-Age=${LOCALE_COOKIE_MAX_AGE}; SameSite=Lax`;
  } catch {
    // The language toggle keeps its own write path when storage is blocked.
  }

  if (userId) rememberSettingsOwner(userId);

  window.dispatchEvent(new Event("zikr:prayer-settings-updated"));
  window.dispatchEvent(new Event("zikr:salawat-settings-updated"));
  window.dispatchEvent(new Event("zikr:audio-settings-changed"));
  window.dispatchEvent(new Event("zikr:prayer-location-saved"));
}
