import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { stripComments, stripSqlComments } from "../lib/source-code.mjs";

/**
 * The settings hub contract.
 *
 * Every setting the site had before the hub existed still has a writer, the hub
 * saves to the account rather than only to the browser, the old /settings route
 * still renders something real, and the new table is owner-only.
 */

const hub = stripComments(readFileSync("src/features/settings/components/settings-hub.tsx", "utf8"));
const document = stripComments(readFileSync("src/features/settings/services/settings-document.ts", "utf8"));
const mirror = stripComments(readFileSync("src/features/settings/services/device-mirror.ts", "utf8"));
const service = stripComments(readFileSync("src/features/settings/services/user-settings.ts", "utf8"));
const route = stripComments(readFileSync("src/app/api/user/settings/route.ts", "utf8"));
const settingsPage = stripComments(readFileSync("src/app/(ar)/settings/page.tsx", "utf8"));
const profilePage = stripComments(readFileSync("src/app/(ar)/profile/page.tsx", "utf8"));
const migration = stripSqlComments(readFileSync("supabase/migrations/20261212150000_user_preferences_settings_hub.sql", "utf8"));
const prayerSettings = stripComments(readFileSync("src/features/prayer/services/prayer-settings.ts", "utf8"));
const governorates = stripComments(readFileSync("src/features/prayer/data/governorates.ts", "utf8"));

// The hub is inside the profile page, and /settings still renders it.
assert.match(profilePage, /<SettingsHub/);
assert.match(settingsPage, /<SettingsHub/);
assert.match(settingsPage, /getNavSessionUser/, "the settings route needs only a lightweight reader identity");
assert.doesNotMatch(settingsPage, /features\/profile\/services\/profile|features\/quran\/services\/quran-server/, "the page must not load unused profile reads or the full Quran server graph");
assert.match(hub, /offline-content\/v1\/quran_reciters\.json/, "the reciter dropdown should use the public static catalogue");
assert.match(hub, /cache: "force-cache"/, "the public reciter asset should use the browser cache");
assert.match(hub, /\/api\/user\/settings/);
assert.match(hub, /حفظ هذا القسم/, "each section must save on its own");

// Saving goes to the account.
assert.match(route, /export async function PUT/);
assert.match(service, /from\("profiles"\)/);
assert.match(service, /from\("prayer_preferences"\)/);
assert.match(service, /from\("background_reminder_preferences"\)/);
assert.match(service, /save_default_prayer_location/, "the governorate writes the one saved location");

// No setting that used to persist on the device lost its writer.
for (const key of [
  "zikr_azan_settings",
  "zikr_prayer_settings_v2",
  "zikr_salawat_settings",
  "zikr_dhikr_settings",
  "zikr_quran_reminder_v1",
  "zikr_quran_wird",
  "zikr_zakat_reminder",
  "zikr-parent-settings",
  "zikr_audio_settings",
  "zikr:mushaf:prefs",
  "zikr-companion-listen-and-read-v1",
  "zikr_prayer_location_v2",
]) {
  assert.ok(mirror.includes(key), "device key lost from the mirror: " + key);
}

// The dead server columns now have controls.
for (const field of [
  "method",
  "asr",
  "highLatitude",
  "midnight",
  "adhanVolume",
  "leadMinutes",
]) {
  assert.ok(document.includes(field), "settings document is missing " + field);
}
assert.ok(hub.includes("CALCULATION_METHODS"), "calculation method needs a control");
assert.match(prayerSettings, /methodId/);
assert.match(stripComments(readFileSync("src/features/prayer/hooks/use-prayer-alert.ts", "utf8")), /prayerSettings\.methodId/);

// The governorate picker is the one location choice.
assert.match(governorates, /GOVERNORATES/);
assert.equal((governorates.match(/\{ id: "/g) ?? []).length, 27, "all 27 governorates, no duplicates");
assert.ok(hub.includes("findGovernorate"));

// The account row is owner-only and keeps anon out.
assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.user_preferences/);
assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
assert.match(migration, /REVOKE ALL PRIVILEGES ON TABLE public\.user_preferences FROM anon/);
assert.match(migration, /user_preferences_select_own/);

// One-time adoption of device values, never overwriting an account value.
assert.match(service, /adoptDeviceValues/);
assert.match(service, /device_migrated_at/);
assert.match(stripComments(readFileSync("src/features/settings/components/settings-sync.tsx", "utf8")), /deviceMigratedAt/);

// The wird target has one number: the profile column follows the wird row.
assert.match(stripComments(readFileSync("src/features/wird/services/progress.ts", "utf8")), /daily_wird_target: normalizedState\.dailyTarget/);

// The language toggle writes the account too.
assert.match(stripComments(readFileSync("src/components/layout/language-provider.tsx", "utf8")), /section: "account", value: \{ locale \}/);

// The onboarding sequence writes to the same account store, asks for the
// notification permission only when a reminder is switched on, and never locks
// the hub behind itself.
const onboarding = stripComments(readFileSync("src/features/settings/components/settings-onboarding.tsx", "utf8"));
assert.match(onboarding, /\/api\/user\/settings/);
assert.match(onboarding, /requestNotificationPermission\(\)/);
assert.match(onboarding, /تخطَّ/, "every step must be skippable");
assert.match(stripComments(readFileSync("src/app/(ar)/onboarding/page.tsx", "utf8")), /SettingsOnboarding/);
assert.match(stripComments(readFileSync("src/features/auth/actions.ts", "utf8")), /'\/onboarding'/);

assert.ok(existsSync("src/app/(ar)/profile/page.tsx"));
console.log("Settings hub contract passed.");
