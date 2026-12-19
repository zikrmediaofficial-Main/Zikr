import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DEFAULT_AUDIO_SETTINGS, getAudioChoice, getNativeAudio, normalizeAudioSettings, registerAudioChoices } from "../../src/lib/audio/config";
import { CURATED_AUDIO_LIBRARY } from "../../src/lib/audio/curated-library";
import { ensureNativeNotificationChannels } from "../../src/features/notifications/services/native-notification-channels";
import { getNotificationPermission, requestNotificationPermission } from "../../src/features/notifications/services/notifications";
import { hasDismissedNotificationBanner, persistNotificationBannerDismissal } from "../../src/features/notifications/services/notification-banner-storage";

let persistedDismissal: string | null = null;
assert.equal(hasDismissedNotificationBanner(() => ({
  getItem: () => persistedDismissal,
  setItem: (_key: string, value: string) => { persistedDismissal = value; },
})), false);
persistNotificationBannerDismissal(() => ({
  getItem: () => persistedDismissal,
  setItem: (_key: string, value: string) => { persistedDismissal = value; },
}));
assert.equal(persistedDismissal, "1");
assert.equal(hasDismissedNotificationBanner(() => ({
  getItem: () => persistedDismissal,
  setItem: () => undefined,
})), true);
assert.equal(
  hasDismissedNotificationBanner(() => { throw new Error("session storage blocked"); }),
  false,
  "a blocked sessionStorage getter must not prevent the opt-in banner from rendering",
);
assert.doesNotThrow(
  () => persistNotificationBannerDismissal(() => { throw new Error("session storage blocked"); }),
  "a blocked sessionStorage getter must not prevent the banner from closing",
);

const iosPrayer = getNativeAudio("prayer", "ios");
const iosDhikr = getNativeAudio("dhikr", "ios");
const iosSalawat = getNativeAudio("salawat", "ios");

assert.equal(iosPrayer.sound, "adhan.wav");
assert.equal(iosDhikr.sound, undefined, "iOS must not substitute an adhan for a dhikr reminder");
assert.equal(iosSalawat.sound, "salawat.wav");
assert.ok(!iosPrayer.sound.endsWith(".mp3"));
assert.ok(!iosSalawat.sound.endsWith(".mp3"));

for (const sound of [iosPrayer.sound, iosDhikr.sound, iosSalawat.sound].filter((value): value is string => Boolean(value))) {
  assert.ok(
    existsSync(resolve(process.cwd(), "ios/App/App/Resources", sound)),
    `iOS notification sound must exist in the native app bundle: ${sound}`,
  );
}

const androidPrayer = getNativeAudio("prayer", "android");
const androidDhikr = getNativeAudio("dhikr", "android");
const androidSalawat = getNativeAudio("salawat", "android");
assert.equal(androidDhikr.sound, undefined, "Android must use the system default rather than an adhan for dhikr reminders");
for (const sound of [androidPrayer.sound, androidDhikr.sound, androidSalawat.sound].filter((value): value is string => Boolean(value))) {
  assert.ok(
    existsSync(resolve(process.cwd(), "android/app/src/main/res/raw", sound)),
    `Android notification sound must exist in res/raw: ${sound}`,
  );
}

const xcodeProject = readFileSync(
  resolve(process.cwd(), "ios/App/App.xcodeproj/project.pbxproj"),
  "utf8",
);
assert.match(xcodeProject, /adhan\.wav/);
assert.match(xcodeProject, /salawat\.wav/);

const androidChannels: Array<{
  id: string;
  name: string;
  description: string;
  importance: number;
  sound?: string;
  vibration: boolean;
  visibility: number;
}> = [];
await ensureNativeNotificationChannels(
  { createChannel: async options => { androidChannels.push(options); } },
  "android",
);
assert.equal(androidChannels.length, 3);
assert.ok(androidChannels.some(channel => channel.id.startsWith("zikr-audio-prayer-")));
assert.ok(androidChannels.some(channel => channel.id.startsWith("zikr-audio-dhikr-")));
assert.ok(androidChannels.some(channel => channel.id.startsWith("zikr-audio-salawat-")));

const invalidSlotSettings = normalizeAudioSettings({
  prayer: "salawat-wav",
  dhikr: "adhan-01",
  salawat: "adhan-02",
});
assert.deepEqual(
  invalidSlotSettings,
  DEFAULT_AUDIO_SETTINGS,
  "audio settings must not accept a known choice from a different notification slot",
);
assert.equal(
  normalizeAudioSettings({ prayer: "site:id:offline-library-choice" }).prayer,
  "site:id:offline-library-choice",
  "unknown remote library IDs must survive offline normalization until the catalog is reachable",
);
assert.equal(
  getAudioChoice("salawat-wav", "prayer").key,
  "adhan-01",
  "slot-aware lookup must fall back to the correct bundled audio instead of playing another slot's sound",
);
assert.equal(
  getAudioChoice("missing-dhikr-choice", "dhikr").slot,
  "dhikr",
  "missing dhikr choices must fall back to another dhikr recording, never an adhan",
);
assert.match(
  getAudioChoice("missing-dhikr-choice", "dhikr").key,
  /^site:dhikr:/,
  "the dhikr fallback must come from the curated human dhikr catalogue",
);

const staleRemoteChoice = {
  key: "site:id:stale-audio-choice",
  label: "Stale recording",
  webUrl: "https://media.example.invalid/stale.mp3",
  nativeFile: null,
  slot: "dhikr" as const,
};
const currentRemoteChoice = {
  key: "site:id:current-audio-choice",
  label: "Current recording",
  webUrl: "https://media.example.invalid/current.mp3",
  nativeFile: null,
  slot: "dhikr" as const,
};
registerAudioChoices([staleRemoteChoice, currentRemoteChoice]);
assert.equal(getAudioChoice(staleRemoteChoice.key, "dhikr").webUrl, staleRemoteChoice.webUrl);
registerAudioChoices([currentRemoteChoice]);
assert.equal(
  getAudioChoice(staleRemoteChoice.key, "dhikr").webUrl,
  getAudioChoice("unknown-remote-choice", "dhikr").webUrl,
  "a successful catalog refresh must remove unpublished remote choices so stale URLs fall back safely",
);
assert.equal(
  getAudioChoice(currentRemoteChoice.key, "dhikr").webUrl,
  currentRemoteChoice.webUrl,
  "the current remote catalog snapshot must remain available after stale entries are removed",
);
registerAudioChoices([]);

assert.deepEqual(
  new Set(androidChannels.map(channel => channel.id)),
  new Set([
    getNativeAudio("prayer", "android").channelId,
    getNativeAudio("dhikr", "android").channelId,
    getNativeAudio("salawat", "android").channelId,
  ]),
);
assert.ok(androidChannels.some(channel =>
  channel.id === getNativeAudio("dhikr", "android").channelId,
));
const dhikrChannel = androidChannels.find(channel => channel.id === androidDhikr.channelId);
assert.ok(dhikrChannel);
assert.equal(dhikrChannel.sound, undefined, "the dhikr notification channel must not be configured with an adhan file");

let iosChannelCount = 0;
await ensureNativeNotificationChannels(
  { createChannel: async () => { iosChannelCount += 1; } },
  "ios",
);
assert.equal(iosChannelCount, 0);

const audioConfigSource = readFileSync(resolve(process.cwd(), "src/lib/audio/config.ts"), "utf8");
const audioLibrarySource = readFileSync(resolve(process.cwd(), "src/components/audio/audio-library.tsx"), "utf8");
const siteAudioServiceSource = readFileSync(resolve(process.cwd(), "src/features/audio/services/site-audio.ts"), "utf8");
// Ten of each kind was the shape while every entry had audio. On 2026-12-20 the four entries
// whose Cloudinary audio already 404'd were removed rather than left playing nothing:
// salawat:ba-salawat-variant, dhikr:tasbih-spotless-variant, dhikr:tasbih-zinou-variant and
// dhikr:astaghfirullah-variant. The counts are pinned at what the library holds, so a further
// silent deletion still fails this test; they go back to ten when those recordings exist.
assert.equal(CURATED_AUDIO_LIBRARY.filter(asset => asset.kind === "adhan").length, 10);
assert.equal(CURATED_AUDIO_LIBRARY.filter(asset => asset.kind === "salawat").length, 9);
assert.equal(CURATED_AUDIO_LIBRARY.filter(asset => asset.kind === "dhikr").length, 7);
assert.match(siteAudioServiceSource, /const missingKindFallbacks = getCuratedFallbackLibrary\(\)\.filter/);
// The invariant is that the library combines the database rows with the curated fallbacks for the
// kinds those rows do not cover - not the exact shape of the return statement. On 19 December the
// statement gained a source field (so the route can report which catalogue answered) and this
// assertion failed on the wrapping while the combination it guards was untouched.
assert.match(
  siteAudioServiceSource,
  /\[\s*\.\.\.databaseAssets,\s*\.\.\.missingKindFallbacks\s*\]/,
  "the audio library must combine the database rows with the curated fallbacks",
);
assert.match(audioLibrarySource, /import \{ CURATED_AUDIO_LIBRARY \} from "@\/lib\/audio\/curated-library"/,
  "the browser audio library must import the reviewed public catalogue for a first-render fallback");
assert.match(audioLibrarySource, /useState<AudioAsset\[]>\(\(\) => getCuratedFallbackLibrary\(\)\)/,
  "public audio cards must render immediately instead of waiting for a successful API request");
assert.match(audioLibrarySource, /const nextLibrary = payload\.library\?\.length[\s\S]*?getCuratedFallbackLibrary\(\)/,
  "an empty successful API response must not leave all audio categories blank");
assert.match(audioLibrarySource, /\.catch\(\(\) => \{[\s\S]*?registerAudioChoices\(fallback\.map\(toChoice\)\)/,
  "an unavailable API must register and display the bundled audio choices");
assert.ok(audioConfigSource.includes("if (audioResponse.ok) registerAudioChoices(remote)"),
  "a failed site-audio response must not clear the last known-good remote audio snapshot");
assert.ok(audioLibrarySource.includes("asset.attribution"), "the public audio library must display the creator attribution supplied by the catalog");
assert.ok(audioLibrarySource.includes("if (!response.ok) throw new Error") &&
  audioLibrarySource.indexOf("if (!response.ok) throw new Error") < audioLibrarySource.indexOf("registerAudioChoices(nextLibrary.map(toChoice))"),
  "the audio library must replace its snapshot only after a successful catalog response");

const bridgeSource = readFileSync(
  resolve(process.cwd(), "src/components/layout/native-capacitor-bridge.tsx"),
  "utf8",
);
const notificationBannerSource = readFileSync(
  resolve(process.cwd(), "src/components/layout/notification-permission-banner.tsx"),
  "utf8",
);
const profileSettingsSource = readFileSync(
  resolve(process.cwd(), "src/features/profile/components/profile-local-settings.tsx"),
  "utf8",
);
const prayerSource = readFileSync(
  resolve(process.cwd(), "src/features/prayer/hooks/use-prayer-alert.ts"),
  "utf8",
);
const salawatSource = readFileSync(
  resolve(process.cwd(), "src/features/reminders/hooks/use-salawat-reminder.ts"),
  "utf8",
);
assert.match(bridgeSource, /zikr:audio-settings-changed/);
const facadeMethodStart = bridgeSource.indexOf("    async scheduleLocalNotification(notification)");
const facadeMethodEnd = bridgeSource.indexOf(
  "    async requestNotificationPermission()",
  facadeMethodStart,
);
const bridgeEffectStart = bridgeSource.indexOf("export function NativeCapacitorBridge()");
const facadeMethod = bridgeSource.slice(facadeMethodStart, facadeMethodEnd);
const bridgeEffect = bridgeSource.slice(bridgeEffectStart);

assert.ok(facadeMethodStart >= 0 && facadeMethodEnd > facadeMethodStart);
assert.doesNotMatch(
  facadeMethod,
  /let disposed|audioSettingsRefreshQueue|handleAudioSettingsChanged/,
  "audio refresh lifecycle must not be scoped to a one-shot notification method",
);
assert.match(
  bridgeEffect,
  /const localNotifications = plugins\.LocalNotifications;\s*let disposed = false;/,
  "the effect must own the disposal flag and notification plugin",
);
assert.match(
  bridgeEffect,
  /const handleAudioSettingsChanged = \(\) => \{\s*void refreshNativeAudioSettings\(\);\s*\};/,
);
assert.match(
  bridgeEffect,
  /window\.addEventListener\(\s*"zikr:audio-settings-changed",\s*handleAudioSettingsChanged,\s*\)/,
);
assert.match(
  bridgeEffect,
  /window\.removeEventListener\(\s*"zikr:audio-settings-changed",\s*handleAudioSettingsChanged,\s*\)/,
);
assert.match(bridgeEffect, /return \(\) => \{\s*disposed = true;/);
assert.match(bridgeSource, /zikr:native-audio-channels-ready/);
assert.match(prayerSource, /zikr:native-audio-channels-ready/);
assert.match(salawatSource, /zikr:native-audio-channels-ready/);
assert.match(prayerSource, /getNotificationPermission/);
assert.match(prayerSource, /zikr:native-ready/);
assert.match(prayerSource, /zikr:native-notification-permission/);
assert.doesNotMatch(prayerSource, /setNotificationPermission\(Notification\.permission/);

const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
try {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      zikrNative: {
        checkNotificationPermission: async () => ({ display: "granted" }),
        requestNotificationPermission: async () => ({ display: "denied" }),
      },
    },
  });
  assert.equal(await getNotificationPermission(), "granted",
    "native permission checks must read the LocalNotifications display state");
  assert.equal(await requestNotificationPermission(), "denied",
    "native permission requests must return the plugin's actual display state");

  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      zikrNative: {
        checkNotificationPermission: async () => undefined,
        requestNotificationPermission: async () => undefined,
      },
    },
  });
  assert.equal(await getNotificationPermission(), "unsupported",
    "an unavailable native permission result must not be treated as granted");
  assert.equal(await requestNotificationPermission(), "unsupported",
    "a missing native permission result must never create a false grant");

  Object.defineProperty(globalThis, "window", { configurable: true, value: {} });
  assert.equal(await getNotificationPermission(), "unsupported",
    "the permission service must fail closed when neither native nor web notifications exist");
  assert.equal(await requestNotificationPermission(), "unsupported");
} finally {
  if (originalWindowDescriptor) {
    Object.defineProperty(globalThis, "window", originalWindowDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, "window");
  }
}

assert.match(
  bridgeSource,
  /async checkNotificationPermission\(\) \{\s*return plugins\.LocalNotifications\?\.checkPermissions\?\.\(\);\s*\}/,
  "the native bridge must expose LocalNotifications.checkPermissions",
);
assert.match(profileSettingsSource, /new CustomEvent\("zikr:show-notification-banner", \{ detail: \{ force: true \} \}\)/,
  "the explicit settings action must be able to reopen a previously dismissed banner");
assert.match(notificationBannerSource, /zikr:show-notification-banner/);
assert.match(notificationBannerSource, /getNotificationPermission/);
assert.match(notificationBannerSource, /hasDismissedNotificationBanner/);
assert.match(notificationBannerSource, /persistNotificationBannerDismissal/);
assert.match(notificationBannerSource, /detail\?\.force === true/);
assert.match(notificationBannerSource, /if \(dismissed && !force\) return;/);
assert.doesNotMatch(notificationBannerSource, /if \(dismissed\) return;/,
  "a prior dismissal must not prevent the explicit settings event listener from registering");
assert.doesNotMatch(notificationBannerSource, /sessionStorage\.getItem|sessionStorage\.setItem/,
  "the banner must route storage access through the failure-safe adapter");
assert.match(notificationBannerSource, /requestNotificationPermission/);
assert.doesNotMatch(notificationBannerSource, /Notification\.requestPermission/,
  "the permission banner must not bypass the native-aware permission service");

console.log("Native notification audio asset and channel-refresh contract passed.");
