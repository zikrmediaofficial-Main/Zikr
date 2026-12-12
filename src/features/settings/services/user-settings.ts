import "server-only";

import { createClient } from "@/lib/supabase/server";
import { normalizeIanaTimeZone } from "@/lib/timezone";
import {
  PRAYER_IDS,
  PRAYER_PROVIDER_KEY,
  adoptDeviceValues,
  adoptableSections,
  normalizeSettingsDocument,
  type PrayerId,
  type SettingsDocument,
  type SettingsSection,
  type SettingsSources,
} from "./settings-document";

export type { SettingsSection, SettingsSources } from "./settings-document";

/**
 * Reads and writes the settings document, field by field, into the table that
 * already owns each field. Nothing here creates a second copy of a value that
 * has a home: profiles owns the account fields, prayer_preferences owns the
 * calculation choices, background_reminder_preferences owns the reminders, and
 * prayer_locations owns the one location. user_preferences holds only what had
 * no column before this hub existed.
 */

export type SaveSettingsResult =
  | { ok: true; settings: SettingsDocument }
  | { ok: false; error: "Unauthorized" | "Invalid" | "Failed"; message?: string };

type StoreShape = {
  prayer?: { sounds?: Partial<Record<PrayerId, string>> };
  quran?: { readerScale?: number; night?: boolean };
  zakat?: SettingsDocument["zakat"];
  kids?: SettingsDocument["kids"];
  audio?: SettingsDocument["audio"];
  companion?: SettingsDocument["companion"];
  location?: { governorate?: string | null };
};

async function currentSession() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return { supabase, user };
}

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "42P01" || /does not exist/i.test(error.message ?? "");
}

export async function getCurrentSettingsWithSources(): Promise<{
  settings: SettingsDocument;
  sources: SettingsSources;
} | null> {
  const session = await currentSession();
  if (!session) return null;
  const { supabase, user } = session;

  const [profileRes, prayerRes, reminderRes, locationRes, storeRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("display_name, bio, locale, timezone, preferred_reciter_code, daily_wird_target")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("prayer_preferences")
      .select(
        "calculation_method, asr_method, high_latitude_method, midnight_method, adhan_enabled, adhan_volume, prayer_reminders",
      )
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("background_reminder_preferences")
      .select(
        "dhikr_enabled, dhikr_interval_minutes, salawat_enabled, salawat_interval_minutes, quran_enabled, quran_time, quran_message, quiet_hours_start, quiet_hours_end, timezone",
      )
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("prayer_locations")
      .select("city, country, latitude, longitude, timezone, is_default")
      .eq("user_id", user.id)
      .order("is_default", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("user_preferences")
      .select("settings, device_migrated_at, updated_at")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  const store = isMissingTable(storeRes.error)
    ? {}
    : ((storeRes.data?.settings ?? {}) as StoreShape);
  const profile = profileRes.data ?? null;
  const prayer = prayerRes.data ?? null;
  const reminder = reminderRes.data ?? null;
  const location = locationRes.data ?? null;

  const prayerReminders = (prayer?.prayer_reminders ?? {}) as Record<string, unknown>;
  const sounds = store.prayer?.sounds ?? {};

  const document = normalizeSettingsDocument({
    account: {
      displayName: profile?.display_name ?? "",
      bio: profile?.bio ?? "",
      locale: profile?.locale ?? "ar",
      timezone: normalizeIanaTimeZone(profile?.timezone) ?? "Africa/Cairo",
    },
    location: location
      ? {
          governorate: store.location?.governorate ?? null,
          city: location.city,
          country: location.country,
          latitude: Number(location.latitude),
          longitude: Number(location.longitude),
          timezone: location.timezone ?? "Africa/Cairo",
        }
      : null,
    prayer: {
      method: prayer?.calculation_method ?? undefined,
      asr: prayer?.asr_method ?? undefined,
      highLatitude: prayer?.high_latitude_method ?? undefined,
      midnight: prayer?.midnight_method ?? undefined,
      adhanEnabled: prayer?.adhan_enabled ?? undefined,
      adhanVolume: prayer?.adhan_volume ?? undefined,
      prayers: Object.fromEntries(
        PRAYER_IDS.map((id) => {
          const offset = prayerReminders[PRAYER_PROVIDER_KEY[id]];
          const enabled = offset === null ? false : offset === undefined ? true : Number.isInteger(Number(offset));
          return [
            id,
            {
              enabled,
              leadMinutes: enabled && Number.isInteger(Number(offset)) ? Math.abs(Number(offset)) : 0,
              sound: sounds[id] ?? "",
            },
          ];
        }),
      ),
    },
    reminders: {
      dhikr: {
        enabled: reminder?.dhikr_enabled ?? undefined,
        intervalMinutes: reminder?.dhikr_interval_minutes ?? undefined,
      },
      salawat: {
        enabled: reminder?.salawat_enabled ?? undefined,
        intervalMinutes: reminder?.salawat_interval_minutes ?? undefined,
      },
      quran: {
        enabled: reminder?.quran_enabled ?? undefined,
        time: reminder?.quran_time?.slice(0, 5) ?? undefined,
        message: reminder?.quran_message ?? undefined,
      },
      quietHours: {
        enabled: Boolean(reminder?.quiet_hours_start && reminder?.quiet_hours_end),
        from: reminder?.quiet_hours_start?.slice(0, 5) ?? undefined,
        to: reminder?.quiet_hours_end?.slice(0, 5) ?? undefined,
      },
      timezone:
        normalizeIanaTimeZone(reminder?.timezone) ??
        normalizeIanaTimeZone(profile?.timezone) ??
        "Africa/Cairo",
    },
    quran: {
      dailyTarget: profile?.daily_wird_target ?? undefined,
      reciter: profile?.preferred_reciter_code ?? null,
      readerScale: store.quran?.readerScale,
      night: store.quran?.night,
    },
    zakat: store.zakat,
    kids: store.kids,
    audio: store.audio,
    companion: store.companion,
    meta: {
      deviceMigratedAt: storeRes.data?.device_migrated_at ?? null,
      updatedAt: storeRes.data?.updated_at ?? null,
    },
  });

  return {
    settings: document,
    sources: {
      prayer: Boolean(prayer),
      reminders: Boolean(reminder),
      location: Boolean(location),
      store: Boolean(storeRes.data),
    },
  };
}

export async function getCurrentSettings(): Promise<SettingsDocument | null> {
  const result = await getCurrentSettingsWithSources();
  return result ? result.settings : null;
}

async function updateStore(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  patch: StoreShape,
  options: { markMigrated?: boolean } = {},
): Promise<{ ok: boolean; error?: string }> {
  const { data: existing, error: readError } = await supabase
    .from("user_preferences")
    .select("settings")
    .eq("user_id", userId)
    .maybeSingle();
  if (readError && !isMissingTable(readError)) {
    return { ok: false, error: readError.message };
  }
  const current = (existing?.settings ?? {}) as StoreShape;
  const merged: StoreShape = {
    ...current,
    ...patch,
    prayer: patch.prayer ? { ...current.prayer, ...patch.prayer } : current.prayer,
    quran: patch.quran ? { ...current.quran, ...patch.quran } : current.quran,
    location: patch.location ? { ...current.location, ...patch.location } : current.location,
  };
  const { error } = await supabase.from("user_preferences").upsert(
    {
      user_id: userId,
      settings: merged,
      schema_version: 1,
      updated_at: new Date().toISOString(),
      ...(options.markMigrated ? { device_migrated_at: new Date().toISOString() } : {}),
    },
    { onConflict: "user_id" },
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

async function writeSection(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  section: SettingsSection,
  document: SettingsDocument,
): Promise<{ ok: boolean; error?: string }> {
  if (section === "account") {
    const { error } = await supabase.from("profiles").upsert(
      {
        id: userId,
        display_name: document.account.displayName || null,
        bio: document.account.bio || null,
        locale: document.account.locale,
        timezone: document.account.timezone,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );
    return error ? { ok: false, error: error.message } : { ok: true };
  }

  if (section === "location") {
    const location = document.location;
    if (!location) return { ok: false, error: "Pick a governorate first." };
    const { error } = await supabase.rpc("save_default_prayer_location", {
      p_city: location.city,
      p_country: location.country,
      p_latitude: location.latitude,
      p_longitude: location.longitude,
      p_timezone: location.timezone,
    });
    if (error) return { ok: false, error: error.message };
    return updateStore(supabase, userId, { location: { governorate: location.governorate } });
  }

  if (section === "prayer") {
    const prayerReminders = Object.fromEntries(
      PRAYER_IDS.map((id) => {
        const entry = document.prayer.prayers[id];
        return [PRAYER_PROVIDER_KEY[id], entry.enabled ? entry.leadMinutes : null];
      }),
    );
    const { error } = await supabase.from("prayer_preferences").upsert(
      {
        user_id: userId,
        calculation_method: document.prayer.method,
        asr_method: document.prayer.asr,
        high_latitude_method: document.prayer.highLatitude,
        midnight_method: document.prayer.midnight,
        adhan_enabled: document.prayer.adhanEnabled,
        adhan_volume: document.prayer.adhanVolume,
        notifications_enabled: true,
        prayer_reminders: prayerReminders,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (error) return { ok: false, error: error.message };
    return updateStore(supabase, userId, {
      prayer: {
        sounds: Object.fromEntries(
          PRAYER_IDS.map((id) => [id, document.prayer.prayers[id].sound]),
        ) as Record<PrayerId, string>,
      },
    });
  }

  if (section === "reminders") {
    const quiet = document.reminders.quietHours;
    const { error } = await supabase.from("background_reminder_preferences").upsert(
      {
        user_id: userId,
        dhikr_enabled: document.reminders.dhikr.enabled,
        dhikr_interval_minutes: document.reminders.dhikr.intervalMinutes || 60,
        salawat_enabled: document.reminders.salawat.enabled,
        salawat_interval_minutes: document.reminders.salawat.intervalMinutes || 60,
        quran_enabled: document.reminders.quran.enabled,
        quran_time: document.reminders.quran.time,
        quran_message: document.reminders.quran.message,
        quiet_hours_start: quiet.enabled ? quiet.from : null,
        quiet_hours_end: quiet.enabled ? quiet.to : null,
        timezone: document.reminders.timezone,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    return error ? { ok: false, error: error.message } : { ok: true };
  }

  if (section === "quran") {
    const { error } = await supabase.from("profiles").upsert(
      {
        id: userId,
        daily_wird_target: document.quran.dailyTarget,
        preferred_reciter_code: document.quran.reciter,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );
    if (error) return { ok: false, error: error.message };
    return updateStore(supabase, userId, {
      quran: { readerScale: document.quran.readerScale, night: document.quran.night },
    });
  }

  if (section === "zakat") {
    return updateStore(supabase, userId, { zakat: document.zakat });
  }

  if (section === "kids") {
    return updateStore(supabase, userId, { kids: document.kids });
  }

  if (section === "audio") {
    return updateStore(supabase, userId, { audio: document.audio });
  }

  return updateStore(supabase, userId, { companion: document.companion });
}

export async function saveSettingsSection(
  section: SettingsSection,
  value: unknown,
): Promise<SaveSettingsResult> {
  if (!section) return { ok: false, error: "Invalid", message: "Missing settings section." };
  const session = await currentSession();
  if (!session) return { ok: false, error: "Unauthorized" };

  const current = await getCurrentSettings();
  if (!current) return { ok: false, error: "Unauthorized" };

  const merged = normalizeSettingsDocument({
    ...current,
    [section]:
      section === "location"
        ? value
        : { ...(current[section] as Record<string, unknown>), ...(value as Record<string, unknown>) },
  });

  const result = await writeSection(session.supabase, session.user.id, section, merged);
  if (!result.ok) {
    console.error("[settings] save failed:", section, result.error);
    return { ok: false, error: "Failed", message: result.error };
  }

  const fresh = await getCurrentSettings();
  if (!fresh) return { ok: false, error: "Failed" };
  return { ok: true, settings: fresh };
}

/**
 * One-time adoption of the values a reader set on this device before the hub
 * existed. The account keeps every value it already holds; the device only fills
 * what was never saved on the account.
 */
export async function migrateDeviceSettings(
  deviceDocument: unknown,
): Promise<SaveSettingsResult> {
  const session = await currentSession();
  if (!session) return { ok: false, error: "Unauthorized" };

  const current = await getCurrentSettingsWithSources();
  if (!current) return { ok: false, error: "Unauthorized" };
  if (current.settings.meta.deviceMigratedAt) {
    return { ok: true, settings: current.settings };
  }

  const device = normalizeSettingsDocument(deviceDocument);
  const merged = adoptDeviceValues(current.settings, device);
  const sources = current.sources;

  // Never let a device value overwrite something the account already holds.
  // A section is adoptable only when the account has never written it, which is
  // stricter than "equals the default": a reader who deliberately picked the
  // default method still has a prayer_preferences row, and their choice stands.
  const adoptable = adoptableSections(sources, Boolean(merged.location));

  for (const section of adoptable) {
    const result = await writeSection(session.supabase, session.user.id, section, merged);
    if (!result.ok) {
      console.error("[settings] device migration failed:", section, result.error);
    }
  }

  await updateStore(session.supabase, session.user.id, {}, { markMigrated: true });

  const fresh = await getCurrentSettings();
  if (!fresh) return { ok: false, error: "Failed" };
  return { ok: true, settings: fresh };
}
