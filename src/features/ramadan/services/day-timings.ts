import {
  getMinutesOfDayInTimeZone,
  parsePrayerTimeMinutes,
  type PrayerTimesResponse,
} from "@/features/prayer/services/prayer-times";

/**
 * The four times a fasting day actually turns on, read out of one prayer-times
 * payload.
 *
 * Imsak is the provider's own imsak, which is the last moment to stop eating;
 * Maghrib is iftar. Nothing here recomputes astronomy: the numbers the section
 * shows are the numbers the prayer-times provider returned, so the Ramadan page
 * and /prayer-times cannot disagree about when the fast ends.
 */
export interface RamadanDayTimings {
  /** The Gregorian date these times belong to, as the provider reports it. */
  date: string;
  imsak: string;
  fajr: string;
  sunrise: string;
  maghrib: string;
  /** Last moment to stop eating: the imsak time. */
  lastSuhoor: string;
  timeZone: string;
}

export type RamadanEventKey = "suhoor" | "iftar";

export interface RamadanCountdown {
  key: RamadanEventKey;
  labelAr: string;
  labelEn: string;
  /** Minutes from local midnight, in the governorate's zone. */
  atMinutes: number;
  minutesLeft: number;
  /** The clock time the countdown lands on, as the provider formatted it. */
  time: string;
  /** True when the target belongs to tomorrow (suhoor after iftar). */
  tomorrow: boolean;
}

export function buildRamadanDayTimings(data: PrayerTimesResponse | null | undefined): RamadanDayTimings | null {
  const timings = data?.data?.timings;
  const timeZone = data?.data?.meta?.timezone;
  if (!timings || !timeZone) return null;
  if (!timings.Imsak || !timings.Fajr || !timings.Maghrib) return null;
  const gregorian = data.data.date?.gregorian?.date;
  return {
    date: gregorian ?? "",
    imsak: timings.Imsak,
    fajr: timings.Fajr,
    sunrise: timings.Sunrise,
    maghrib: timings.Maghrib,
    lastSuhoor: timings.Imsak,
    timeZone,
  };
}

/**
 * What the reader is counting down to right now.
 *
 * Before imsak the fast is still open, so the target is imsak. Between imsak and
 * maghrib it is iftar. After maghrib the next deadline is tomorrow's imsak, which
 * needs tomorrow's timings: without them this returns null and the section says
 * it is waiting rather than guessing a suhoor time off today's number.
 */
export function nextRamadanEvent(
  now: Date,
  today: RamadanDayTimings | null,
  tomorrow: RamadanDayTimings | null = null,
): RamadanCountdown | null {
  if (!today) return null;
  const nowMinutes = getMinutesOfDayInTimeZone(now, today.timeZone);
  const imsak = parsePrayerTimeMinutes(today.imsak);
  const maghrib = parsePrayerTimeMinutes(today.maghrib);
  if (imsak === null || maghrib === null) return null;

  if (nowMinutes < imsak) {
    return {
      key: "suhoor",
      labelAr: "آخر وقت للسحور",
      labelEn: "Last suhoor",
      atMinutes: imsak,
      minutesLeft: imsak - nowMinutes,
      time: today.imsak,
      tomorrow: false,
    };
  }
  if (nowMinutes < maghrib) {
    return {
      key: "iftar",
      labelAr: "الفطار",
      labelEn: "Iftar",
      atMinutes: maghrib,
      minutesLeft: maghrib - nowMinutes,
      time: today.maghrib,
      tomorrow: false,
    };
  }
  const nextImsak = tomorrow ? parsePrayerTimeMinutes(tomorrow.imsak) : null;
  if (nextImsak === null || !tomorrow) return null;
  return {
    key: "suhoor",
    labelAr: "آخر وقت للسحور",
    labelEn: "Last suhoor",
    atMinutes: nextImsak,
    minutesLeft: 24 * 60 - nowMinutes + nextImsak,
    time: tomorrow.imsak,
    tomorrow: true,
  };
}

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** Counters and clock times read in Arabic-Indic digits; references stay Latin. */
export function toArabicDigits(value: number | string): string {
  return String(value).replace(/[0-9]/g, (digit) => ARABIC_DIGITS[Number(digit)]);
}

export function formatCountdown(minutesLeft: number, isEnglish: boolean): string {
  const safe = Math.max(0, Math.round(minutesLeft));
  const hours = Math.floor(safe / 60);
  const minutes = safe % 60;
  if (isEnglish) return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
  return hours > 0 ? `${toArabicDigits(hours)} س ${toArabicDigits(minutes)} د` : `${toArabicDigits(minutes)} د`;
}

/** A clock string from the provider, rendered in the reader's chosen digit style. */
export function formatClock(time: string, isEnglish: boolean): string {
  const minutes = parsePrayerTimeMinutes(time);
  if (minutes === null) return time;
  const hours24 = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (isEnglish) {
    const suffix = hours24 >= 12 ? "PM" : "AM";
    const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
    return `${hours12}:${String(mins).padStart(2, "0")} ${suffix}`;
  }
  return `${toArabicDigits(hours24)}:${toArabicDigits(String(mins).padStart(2, "0"))}`;
}
