/**
 * The one settings document.
 *
 * Every setting a reader can change lives in this shape, whichever table owns
 * the field underneath. The settings hub edits it section by section, the
 * server maps each field to its owner (profiles, prayer_preferences,
 * background_reminder_preferences, prayer_locations, user_preferences), and the
 * device mirror writes it back into the local keys the rest of the site already
 * reads. One shape, one set of defaults, one place to add the next setting.
 */

export const PRAYER_IDS = ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const;
export type PrayerId = (typeof PRAYER_IDS)[number];

/** The provider (Aladhan) spells the same five prayers with a capital letter. */
export const PRAYER_PROVIDER_KEY: Record<PrayerId, string> = {
  fajr: "Fajr",
  dhuhr: "Dhuhr",
  asr: "Asr",
  maghrib: "Maghrib",
  isha: "Isha",
};

export const PRAYER_LABELS_AR: Record<PrayerId, string> = {
  fajr: "الفجر",
  dhuhr: "الظهر",
  asr: "العصر",
  maghrib: "المغرب",
  isha: "العشاء",
};

/**
 * Calculation methods the reader can choose. The id is the provider's own method
 * number, so the choice reaches the times request unchanged instead of being
 * translated twice. Default stays 4 (Umm al-Qura), which is what every reader
 * gets today: picking a different method is the reader's decision, never ours.
 */
export const CALCULATION_METHODS = [
  { key: "umm-al-qura", id: 4, labelAr: "أم القرى (مكة المكرمة)", labelEn: "Umm al-Qura" },
  { key: "egyptian", id: 5, labelAr: "الهيئة المصرية العامة للمساحة", labelEn: "Egyptian General Authority" },
  { key: "mwl", id: 3, labelAr: "رابطة العالم الإسلامي", labelEn: "Muslim World League" },
  { key: "isna", id: 2, labelAr: "الجمعية الإسلامية لأمريكا الشمالية", labelEn: "ISNA" },
  { key: "karachi", id: 1, labelAr: "جامعة العلوم الإسلامية بكراتشي", labelEn: "University of Karachi" },
  { key: "gulf", id: 8, labelAr: "دول الخليج", labelEn: "Gulf Region" },
  { key: "kuwait", id: 9, labelAr: "الكويت", labelEn: "Kuwait" },
  { key: "qatar", id: 10, labelAr: "قطر", labelEn: "Qatar" },
  { key: "singapore", id: 11, labelAr: "سنغافورة", labelEn: "Singapore" },
  { key: "turkey", id: 13, labelAr: "تركيا (ديانت)", labelEn: "Turkey (Diyanet)" },
  { key: "dubai", id: 16, labelAr: "دبي", labelEn: "Dubai" },
  { key: "moonsighting", id: 15, labelAr: "لجنة رؤية الهلال", labelEn: "Moonsighting Committee" },
] as const;

export type CalculationMethodKey = (typeof CALCULATION_METHODS)[number]["key"];

export const ASR_MADHABS = [
  { key: "shafi", school: 0, labelAr: "الجمهور (الشافعي ومالك وأحمد)" },
  { key: "hanafi", school: 1, labelAr: "الحنفي" },
] as const;

export type AsrMadhabKey = (typeof ASR_MADHABS)[number]["key"];

export const HIGH_LATITUDE_METHODS = [
  { key: "middle-of-night", labelAr: "منتصف الليل" },
  { key: "one-seventh", labelAr: "سُبع الليل" },
  { key: "angle-based", labelAr: "حسب الزاوية" },
] as const;

export type HighLatitudeKey = (typeof HIGH_LATITUDE_METHODS)[number]["key"];

export const MIDNIGHT_METHODS = [
  { key: "standard", labelAr: "العرفي (من المغرب للفجر)" },
  { key: "jafari", labelAr: "الجعفري (من الغروب للفجر)" },
] as const;

export type MidnightKey = (typeof MIDNIGHT_METHODS)[number]["key"];

export const REMINDER_INTERVALS = [0, 15, 30, 60, 120] as const;
export const LEAD_MINUTE_OPTIONS = [0, 5, 10, 15, 20, 30] as const;
export const ZAKAT_REMIND_DAYS = [1, 3, 7, 14, 30] as const;
export const KIDS_AGE_BANDS = ["3-5", "6-8", "9-12", "13-15"] as const;
export const KIDS_BREAK_OPTIONS = [0, 15, 20, 30] as const;

export type SettingsDocument = {
  account: {
    displayName: string;
    bio: string;
    locale: "ar" | "en";
    timezone: string;
  };
  location: {
    governorate: string | null;
    city: string;
    country: string | null;
    latitude: number;
    longitude: number;
    timezone: string;
  } | null;
  prayer: {
    method: CalculationMethodKey;
    asr: AsrMadhabKey;
    highLatitude: HighLatitudeKey;
    midnight: MidnightKey;
    adhanEnabled: boolean;
    adhanVolume: number;
    prayers: Record<PrayerId, { enabled: boolean; leadMinutes: number; sound: string }>;
  };
  reminders: {
    dhikr: { enabled: boolean; intervalMinutes: number };
    salawat: { enabled: boolean; intervalMinutes: number };
    quran: { enabled: boolean; time: string; message: string };
    quietHours: { enabled: boolean; from: string; to: string };
    timezone: string;
  };
  quran: {
    dailyTarget: number;
    reciter: string | null;
    readerScale: number;
    night: boolean;
  };
  zakat: {
    enabled: boolean;
    calendar: "hijri" | "gregorian";
    dueDate: string;
    remindDaysBefore: number;
  };
  kids: {
    ageBand: string;
    dailyMinutes: number;
    breakMinutes: number;
    allowed: { games: boolean; stories: boolean; memorization: boolean };
  };
  audio: { prayer: string; dhikr: string; salawat: string };
  companion: { listenAndRead: boolean };
  meta: {
    schemaVersion: number;
    deviceMigratedAt: string | null;
    updatedAt: string | null;
  };
};

export const SETTINGS_SCHEMA_VERSION = 1;

export type SettingsSection =
  | "account"
  | "location"
  | "prayer"
  | "reminders"
  | "quran"
  | "zakat"
  | "kids"
  | "audio"
  | "companion";

export type SettingsSources = {
  /** The account already holds a prayer_preferences row. */
  prayer: boolean;
  /** The account already holds a background_reminder_preferences row. */
  reminders: boolean;
  /** The account already holds a saved prayer location. */
  location: boolean;
  /** The account already holds a user_preferences row. */
  store: boolean;
};

/**
 * Which sections a device may hand to an account.
 *
 * A section is adoptable only when the account has never written it. That is
 * stricter than comparing values to defaults on purpose: a reader who chose the
 * default method still has a prayer_preferences row, and their choice must not
 * be replaced by whatever a browser happened to remember.
 */
export function adoptableSections(
  sources: SettingsSources,
  hasDeviceLocation: boolean,
): SettingsSection[] {
  const sections: SettingsSection[] = [];
  if (!sources.location && hasDeviceLocation) sections.push("location");
  if (!sources.prayer) sections.push("prayer");
  if (!sources.reminders) sections.push("reminders");
  if (!sources.store) sections.push("quran", "zakat", "kids", "audio", "companion");
  return sections;
}

export const DEFAULT_QURAN_REMINDER_MESSAGE =
  "اهدأ قليلًا… وافتح وردك اليومي. آية واحدة قد تغيّر يومك.";

export const DEFAULT_SETTINGS: SettingsDocument = {
  account: { displayName: "", bio: "", locale: "ar", timezone: "Africa/Cairo" },
  location: null,
  prayer: {
    method: "umm-al-qura",
    asr: "shafi",
    highLatitude: "middle-of-night",
    midnight: "standard",
    adhanEnabled: true,
    adhanVolume: 70,
    prayers: {
      fajr: { enabled: true, leadMinutes: 0, sound: "" },
      dhuhr: { enabled: true, leadMinutes: 0, sound: "" },
      asr: { enabled: true, leadMinutes: 0, sound: "" },
      maghrib: { enabled: true, leadMinutes: 0, sound: "" },
      isha: { enabled: true, leadMinutes: 0, sound: "" },
    },
  },
  reminders: {
    dhikr: { enabled: false, intervalMinutes: 60 },
    salawat: { enabled: false, intervalMinutes: 60 },
    quran: { enabled: false, time: "20:00", message: DEFAULT_QURAN_REMINDER_MESSAGE },
    quietHours: { enabled: false, from: "22:00", to: "06:00" },
    timezone: "Africa/Cairo",
  },
  quran: { dailyTarget: 20, reciter: null, readerScale: 1, night: false },
  zakat: { enabled: false, calendar: "hijri", dueDate: "", remindDaysBefore: 7 },
  kids: {
    ageBand: "6-8",
    dailyMinutes: 20,
    breakMinutes: 0,
    allowed: { games: true, stories: true, memorization: true },
  },
  audio: { prayer: "", dhikr: "", salawat: "" },
  companion: { listenAndRead: false },
  meta: { schemaVersion: SETTINGS_SCHEMA_VERSION, deviceMigratedAt: null, updatedAt: null },
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function boundedInt(value: unknown, fallback: number, min: number, max: number): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  const rounded = Math.round(number);
  return Math.min(max, Math.max(min, rounded));
}

function clockTime(value: unknown, fallback: string): string {
  return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : fallback;
}

function text(value: unknown, fallback: string, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : fallback;
}

function oneOf<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return typeof value === "string" && (options as readonly string[]).includes(value) ? (value as T) : fallback;
}

export function methodIdFor(key: CalculationMethodKey): number {
  return CALCULATION_METHODS.find((method) => method.key === key)?.id ?? 4;
}

export function methodKeyForId(id: number | null | undefined): CalculationMethodKey {
  return CALCULATION_METHODS.find((method) => method.id === id)?.key ?? "umm-al-qura";
}

export function methodKeyForStored(value: unknown): CalculationMethodKey {
  if (typeof value === "number") return methodKeyForId(value);
  if (typeof value === "string") {
    const byKey = CALCULATION_METHODS.find((method) => method.key === value);
    if (byKey) return byKey.key;
    const asNumber = Number(value);
    if (Number.isFinite(asNumber)) return methodKeyForId(asNumber);
  }
  return "umm-al-qura";
}

export function schoolForAsr(key: AsrMadhabKey): 0 | 1 {
  return ASR_MADHABS.find((madhab) => madhab.key === key)?.school ?? 0;
}

export function asrKeyForSchool(school: number | null | undefined): AsrMadhabKey {
  return ASR_MADHABS.find((madhab) => madhab.school === Number(school))?.key ?? "shafi";
}

/** Normalize any partial, stored or hand-edited document into a complete one. */
export function normalizeSettingsDocument(value: unknown): SettingsDocument {
  const source = asRecord(value);
  const account = asRecord(source.account);
  const location = asRecord(source.location);
  const prayer = asRecord(source.prayer);
  const reminders = asRecord(source.reminders);
  const dhikr = asRecord(reminders.dhikr);
  const salawat = asRecord(reminders.salawat);
  const quranReminder = asRecord(reminders.quran);
  const quietHours = asRecord(reminders.quietHours);
  const quran = asRecord(source.quran);
  const zakat = asRecord(source.zakat);
  const kids = asRecord(source.kids);
  const allowed = asRecord(kids.allowed);
  const audio = asRecord(source.audio);
  const companion = asRecord(source.companion);
  const meta = asRecord(source.meta);
  const prayers = asRecord(prayer.prayers);

  const latitude = Number(location.latitude);
  const longitude = Number(location.longitude);
  const hasLocation =
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180 &&
    typeof location.city === "string" &&
    location.city.trim().length > 0;

  const normalizedPrayers = Object.fromEntries(
    PRAYER_IDS.map((id) => {
      const entry = asRecord(prayers[id]);
      return [
        id,
        {
          enabled: bool(entry.enabled, true),
          leadMinutes: boundedInt(entry.leadMinutes, 0, 0, 60),
          sound: text(entry.sound, "", 120),
        },
      ];
    }),
  ) as Record<PrayerId, { enabled: boolean; leadMinutes: number; sound: string }>;

  return {
    account: {
      displayName: text(account.displayName, "", 80),
      bio: text(account.bio, "", 500),
      locale: oneOf(account.locale, ["ar", "en"] as const, "ar"),
      timezone: text(account.timezone, "Africa/Cairo", 80) || "Africa/Cairo",
    },
    location: hasLocation
      ? {
          governorate: typeof location.governorate === "string" && location.governorate.trim()
            ? location.governorate.trim()
            : null,
          city: String(location.city).trim().slice(0, 120),
          country: typeof location.country === "string" && location.country.trim()
            ? location.country.trim().slice(0, 120)
            : null,
          latitude,
          longitude,
          timezone: text(location.timezone, "Africa/Cairo", 100) || "Africa/Cairo",
        }
      : null,
    prayer: {
      method: methodKeyForStored(prayer.method),
      asr: oneOf(prayer.asr, ["shafi", "hanafi"] as const, "shafi"),
      highLatitude: oneOf(
        prayer.highLatitude,
        ["middle-of-night", "one-seventh", "angle-based"] as const,
        "middle-of-night",
      ),
      midnight: oneOf(prayer.midnight, ["standard", "jafari"] as const, "standard"),
      adhanEnabled: bool(prayer.adhanEnabled, true),
      adhanVolume: boundedInt(prayer.adhanVolume, 70, 0, 100),
      prayers: normalizedPrayers,
    },
    reminders: {
      dhikr: {
        enabled: bool(dhikr.enabled, false),
        intervalMinutes: boundedInt(dhikr.intervalMinutes, 60, 0, 120),
      },
      salawat: {
        enabled: bool(salawat.enabled, false),
        intervalMinutes: boundedInt(salawat.intervalMinutes, 60, 0, 120),
      },
      quran: {
        enabled: bool(quranReminder.enabled, false),
        time: clockTime(quranReminder.time, "20:00"),
        message: text(quranReminder.message, DEFAULT_QURAN_REMINDER_MESSAGE, 240) || DEFAULT_QURAN_REMINDER_MESSAGE,
      },
      quietHours: {
        enabled: bool(quietHours.enabled, false),
        from: clockTime(quietHours.from, "22:00"),
        to: clockTime(quietHours.to, "06:00"),
      },
      timezone: text(reminders.timezone, "Africa/Cairo", 80) || "Africa/Cairo",
    },
    quran: {
      dailyTarget: boundedInt(quran.dailyTarget, 20, 1, 6236),
      reciter: typeof quran.reciter === "string" && quran.reciter.trim() ? quran.reciter.trim() : null,
      readerScale: Math.min(1.5, Math.max(0.85, Number(quran.readerScale) || 1)),
      night: bool(quran.night, false),
    },
    zakat: {
      enabled: bool(zakat.enabled, false),
      calendar: oneOf(zakat.calendar, ["hijri", "gregorian"] as const, "hijri"),
      dueDate: typeof zakat.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(zakat.dueDate) ? zakat.dueDate : "",
      remindDaysBefore: boundedInt(zakat.remindDaysBefore, 7, 1, 30),
    },
    kids: {
      ageBand: oneOf(kids.ageBand, KIDS_AGE_BANDS, "6-8"),
      dailyMinutes: boundedInt(kids.dailyMinutes, 20, 5, 45),
      breakMinutes: boundedInt(kids.breakMinutes, 0, 0, 30),
      allowed: {
        games: bool(allowed.games, true),
        stories: bool(allowed.stories, true),
        memorization: bool(allowed.memorization, true),
      },
    },
    audio: {
      prayer: text(audio.prayer, "", 120),
      dhikr: text(audio.dhikr, "", 120),
      salawat: text(audio.salawat, "", 120),
    },
    companion: { listenAndRead: bool(companion.listenAndRead, false) },
    meta: {
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      deviceMigratedAt:
        typeof meta.deviceMigratedAt === "string" && meta.deviceMigratedAt.trim()
          ? meta.deviceMigratedAt
          : null,
      updatedAt: typeof meta.updatedAt === "string" && meta.updatedAt.trim() ? meta.updatedAt : null,
    },
  };
}

/**
 * Fill the fields the account has never set with the values this device holds.
 *
 * Only untouched fields move: a field the reader already saved on the account
 * keeps its account value even if this device disagrees, because the account is
 * what follows him to the next phone.
 */
export function adoptDeviceValues(
  current: SettingsDocument,
  device: SettingsDocument,
): SettingsDocument {
  const merged = normalizeSettingsDocument(current);
  const next = normalizeSettingsDocument(device);

  if (!merged.location && next.location) merged.location = next.location;
  if (!merged.account.displayName && next.account.displayName) {
    merged.account.displayName = next.account.displayName;
  }
  if (merged.account.locale === DEFAULT_SETTINGS.account.locale && next.account.locale !== DEFAULT_SETTINGS.account.locale) {
    merged.account.locale = next.account.locale;
  }
  if (merged.prayer.method === DEFAULT_SETTINGS.prayer.method && next.prayer.method !== DEFAULT_SETTINGS.prayer.method) {
    merged.prayer.method = next.prayer.method;
  }
  if (merged.prayer.asr === DEFAULT_SETTINGS.prayer.asr && next.prayer.asr !== DEFAULT_SETTINGS.prayer.asr) {
    merged.prayer.asr = next.prayer.asr;
  }
  if (
    merged.prayer.adhanVolume === DEFAULT_SETTINGS.prayer.adhanVolume &&
    next.prayer.adhanVolume !== DEFAULT_SETTINGS.prayer.adhanVolume
  ) {
    merged.prayer.adhanVolume = next.prayer.adhanVolume;
  }
  if (merged.prayer.adhanEnabled && !next.prayer.adhanEnabled) {
    merged.prayer.adhanEnabled = false;
  }
  for (const id of PRAYER_IDS) {
    if (merged.prayer.prayers[id].sound === "" && next.prayer.prayers[id].sound !== "") {
      merged.prayer.prayers[id].sound = next.prayer.prayers[id].sound;
    }
    if (merged.prayer.prayers[id].leadMinutes === 0 && next.prayer.prayers[id].leadMinutes > 0) {
      merged.prayer.prayers[id].leadMinutes = next.prayer.prayers[id].leadMinutes;
    }
    if (merged.prayer.prayers[id].enabled === true && next.prayer.prayers[id].enabled === false) {
      merged.prayer.prayers[id].enabled = false;
    }
  }
  if (merged.reminders.dhikr.enabled === false && next.reminders.dhikr.enabled) {
    merged.reminders.dhikr = next.reminders.dhikr;
  }
  if (merged.reminders.salawat.enabled === false && next.reminders.salawat.enabled) {
    merged.reminders.salawat = next.reminders.salawat;
  }
  if (merged.reminders.quran.enabled === false && next.reminders.quran.enabled) {
    merged.reminders.quran = next.reminders.quran;
  }
  if (merged.reminders.quietHours.enabled === false && next.reminders.quietHours.enabled) {
    merged.reminders.quietHours = next.reminders.quietHours;
  }
  if (merged.quran.dailyTarget === DEFAULT_SETTINGS.quran.dailyTarget && next.quran.dailyTarget !== DEFAULT_SETTINGS.quran.dailyTarget) {
    merged.quran.dailyTarget = next.quran.dailyTarget;
  }
  if (merged.quran.readerScale === 1 && next.quran.readerScale !== 1) merged.quran.readerScale = next.quran.readerScale;
  if (!merged.quran.night && next.quran.night) merged.quran.night = true;
  if (!merged.zakat.enabled && next.zakat.enabled) merged.zakat = next.zakat;
  if (!merged.kids.allowed.games || !merged.kids.allowed.stories || !merged.kids.allowed.memorization) {
    // Already customized on the account; keep it.
  } else if (next.kids.ageBand !== DEFAULT_SETTINGS.kids.ageBand || !next.kids.allowed.games || !next.kids.allowed.stories || !next.kids.allowed.memorization || next.kids.dailyMinutes !== DEFAULT_SETTINGS.kids.dailyMinutes) {
    merged.kids = next.kids;
  }
  for (const slot of ["prayer", "dhikr", "salawat"] as const) {
    if (!merged.audio[slot] && next.audio[slot]) merged.audio[slot] = next.audio[slot];
  }
  if (!merged.companion.listenAndRead && next.companion.listenAndRead) {
    merged.companion.listenAndRead = true;
  }
  return merged;
}
