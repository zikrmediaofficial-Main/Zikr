"use client";

import {
  DEFAULT_SETTINGS,
  methodIdFor,
  methodKeyForStored,
  schoolForAsr,
  type AsrMadhabKey,
  type CalculationMethodKey,
  type PrayerId,
} from "@/features/settings/services/settings-document";

/**
 * What the prayer surfaces read: the calculation method, the Asr madhab and the
 * per-prayer lead time, as saved in the settings hub. Kept in the same device key
 * the hub mirrors, so the times request and the alert schedule agree with the
 * choice the reader sees on the settings page.
 */

export const PRAYER_SETTINGS_KEY = "zikr_prayer_settings_v2";

export type PrayerSettings = {
  method: CalculationMethodKey;
  methodId: number;
  asr: AsrMadhabKey;
  school: 0 | 1;
  leadMinutes: Record<PrayerId, number>;
};

export function readPrayerSettings(): PrayerSettings {
  const fallback: PrayerSettings = {
    method: DEFAULT_SETTINGS.prayer.method,
    methodId: methodIdFor(DEFAULT_SETTINGS.prayer.method),
    asr: DEFAULT_SETTINGS.prayer.asr,
    school: schoolForAsr(DEFAULT_SETTINGS.prayer.asr),
    leadMinutes: { fajr: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 },
  };
  if (typeof window === "undefined") return fallback;

  try {
    const raw = window.localStorage.getItem(PRAYER_SETTINGS_KEY);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return fallback;
    const record = parsed as Record<string, unknown>;
    const method = methodKeyForStored(record.method);
    const asr = record.asr === "hanafi" ? "hanafi" : "shafi";
    const prayers = (record.prayers ?? {}) as Record<string, unknown>;
    const leadMinutes = Object.fromEntries(
      (["fajr", "dhuhr", "asr", "maghrib", "isha"] as PrayerId[]).map((id) => {
        const entry = prayers[id];
        const value =
          entry && typeof entry === "object" && !Array.isArray(entry)
            ? Number((entry as Record<string, unknown>).leadMinutes)
            : 0;
        return [id, Number.isInteger(value) && value >= 0 && value <= 60 ? value : 0];
      }),
    ) as Record<PrayerId, number>;
    return { method, methodId: methodIdFor(method), asr, school: schoolForAsr(asr), leadMinutes };
  } catch {
    return fallback;
  }
}
