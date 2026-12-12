import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_SETTINGS,
  adoptDeviceValues,
  adoptableSections,
  normalizeSettingsDocument,
  type SettingsDocument,
} from "@/features/settings/services/settings-document";
import {
  mirrorSettingsToDevice,
  readDeviceSettings,
  readSettingsOwner,
} from "@/features/settings/services/device-mirror";

/**
 * The account wins, the device fills only what the account never wrote, and a
 * second account on the same browser inherits nothing.
 *
 * These are the rules the staging run is meant to prove against real database
 * policy. Until that runs, they are pinned here, where a regression in the merge
 * rules fails the suite instead of shipping.
 */

const accountWithEverything: SettingsDocument = normalizeSettingsDocument({
  ...DEFAULT_SETTINGS,
  account: { displayName: "أ", bio: "", locale: "ar", timezone: "Africa/Cairo" },
  location: {
    governorate: "alexandria",
    city: "الإسكندرية",
    country: "مصر",
    latitude: 31.1992,
    longitude: 29.8952,
    timezone: "Africa/Cairo",
  },
  prayer: {
    ...DEFAULT_SETTINGS.prayer,
    method: "egyptian",
    asr: "hanafi",
    adhanVolume: 40,
    prayers: {
      ...DEFAULT_SETTINGS.prayer.prayers,
      fajr: { enabled: true, leadMinutes: 20, sound: "site:adhan:beautiful" },
    },
  },
  reminders: {
    ...DEFAULT_SETTINGS.reminders,
    salawat: { enabled: true, intervalMinutes: 30 },
  },
  quran: { dailyTarget: 40, reciter: "ar.alafasy", readerScale: 1.25, night: true },
});

const staleDevice: SettingsDocument = normalizeSettingsDocument({
  ...DEFAULT_SETTINGS,
  location: {
    governorate: "cairo",
    city: "القاهرة",
    country: "مصر",
    latitude: 30.0444,
    longitude: 31.2357,
    timezone: "Africa/Cairo",
  },
  prayer: {
    ...DEFAULT_SETTINGS.prayer,
    method: "umm-al-qura",
    adhanVolume: 90,
  },
  reminders: {
    ...DEFAULT_SETTINGS.reminders,
    quran: { enabled: true, time: "05:00", message: "ورد" },
  },
  quran: { dailyTarget: 5, reciter: null, readerScale: 0.9, night: false },
  kids: {
    ...DEFAULT_SETTINGS.kids,
    ageBand: "3-5",
    allowed: { games: false, stories: true, memorization: true },
  },
});

// 1. A stale device value never replaces an account value.
const merged = adoptDeviceValues(accountWithEverything, staleDevice);
assert.equal(merged.location?.governorate, "alexandria", "the account location must survive a stale device location");
assert.equal(merged.prayer.method, "egyptian", "the account calculation method must survive");
assert.equal(merged.prayer.adhanVolume, 40);
assert.equal(merged.prayer.prayers.fajr.leadMinutes, 20);
assert.equal(merged.reminders.salawat.intervalMinutes, 30);
assert.equal(merged.quran.dailyTarget, 40);
assert.equal(merged.quran.readerScale, 1.25);
// The account never wrote kids, so the merge itself offers the device value;
// the section gate in rule 3 is what stops it being written when the account
// already has a settings row.
assert.equal(merged.kids.ageBand, "3-5");

// 2. An empty account is filled from the device, which is the whole point of the migration.
const emptyAccount = normalizeSettingsDocument({});
const filled = adoptDeviceValues(emptyAccount, staleDevice);
assert.equal(filled.location?.governorate, "cairo");
assert.equal(filled.prayer.adhanVolume, 90);
assert.equal(filled.reminders.quran.enabled, true);
assert.equal(filled.quran.readerScale, 0.9);
assert.equal(filled.kids.ageBand, "3-5");

// 3. Section gating: once the account has written a section, the device cannot touch it.
const freshSources = { prayer: false, reminders: false, location: false, store: false };
assert.deepEqual(adoptableSections(freshSources, true), [
  "location",
  "prayer",
  "reminders",
  "quran",
  "zakat",
  "kids",
  "audio",
  "companion",
]);
assert.deepEqual(adoptableSections({ prayer: true, reminders: true, location: true, store: true }, true), []);
assert.deepEqual(adoptableSections({ prayer: true, reminders: true, location: true, store: true }, false), []);
assert.deepEqual(adoptableSections({ prayer: false, reminders: true, location: true, store: true }, false), [
  "prayer",
]);

// 4. A second account on the same browser never adopts the first account's keys.
const sync = readFileSync("src/features/settings/components/settings-sync.tsx", "utf8");
assert.match(sync, /readSettingsOwner\(\)/);
assert.match(sync, /previousOwner === null \|\| previousOwner === userId/);
assert.match(sync, /rememberSettingsOwner\(userId\)/);
assert.match(sync, /deviceMigratedAt === null && sameDeviceOwner/);

// 5. The device keys are per-account where the site already scopes them, and the
//    owner marker is what stops cross-account adoption for the rest.
const mirror = readFileSync("src/features/settings/services/device-mirror.ts", "utf8");
assert.match(mirror, /zikr_settings_owner_v1/);
assert.match(mirror, /`\$\{DEVICE_KEYS\.quranWird\}:\$\{userId\}`/);

// 6. Prayer marks stay device-only: the mirror must never write that key.
assert.doesNotMatch(mirror, /zikr\.prayer-marks/);
assert.doesNotMatch(mirror, /prayer-marks\.v1/);

// 7. Behaviour, not source: run the real mirror and the real device read on a
//    fake browser, because the leak this pins was invisible to source assertions.
const browser = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = {
  dispatchEvent: () => true,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  localStorage: {
    getItem: (key: string) => (browser.has(key) ? browser.get(key)! : null),
    setItem: (key: string, value: string) => void browser.set(key, String(value)),
    removeItem: (key: string) => void browser.delete(key),
    clear: () => browser.clear(),
  },
};
(globalThis as unknown as { document: unknown }).document = { cookie: "" };

const LOCATION_KEY = "zikr_prayer_location_v2";
const accountA = normalizeSettingsDocument({
  ...DEFAULT_SETTINGS,
  location: {
    governorate: "alexandria",
    city: "الإسكندرية",
    country: "مصر",
    latitude: 31.1992,
    longitude: 29.8952,
    timezone: "Africa/Cairo",
  },
  quran: { ...DEFAULT_SETTINGS.quran, readerScale: 1.25 },
});

// A signs in on this browser and his account reaches it.
mirrorSettingsToDevice(accountA, "user-a");
assert.equal(readSettingsOwner(), "user-a");
assert.equal(readDeviceSettings("user-a").location?.governorate, "alexandria");

// B signs in on the same browser. B's account holds no location at all, and B
// must not be handed A's: neither through the hub's own read nor through the
// plain key the prayer panel reads.
assert.equal(readDeviceSettings("user-b").location, null);
assert.equal(readDeviceSettings("user-b").quran.readerScale, DEFAULT_SETTINGS.quran.readerScale);
mirrorSettingsToDevice(normalizeSettingsDocument(DEFAULT_SETTINGS), "user-b");
assert.equal(browser.get(LOCATION_KEY), undefined);

// A signs back in: his account values return, and his device-only rows are his.
mirrorSettingsToDevice(accountA, "user-a");
assert.equal(readDeviceSettings("user-a").location?.governorate, "alexandria");
assert.equal(readDeviceSettings("user-a").quran.readerScale, 1.25);

// A signed-out visitor keeps whatever the device itself holds: the mirror only
// clears the key when a signed-in account has no location of its own.
assert.equal(browser.get(LOCATION_KEY) !== undefined, true);

console.log("Settings account-versus-device rules passed.");
