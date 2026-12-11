/**
 * What the month should remind the reader about, and when — as pure data.
 *
 * No bridge, no window, no Capacitor: this file only decides, so the rules can be
 * tested without a phone (scripts/tests/ramadan-notifications.test.ts). The
 * scheduling call lives in ramadan-notifications.ts.
 *
 * Two rules the plan keeps:
 *
 * - Nothing is scheduled for a time that has already passed. A reminder that fires
 *   late is worse than none, especially before imsak.
 * - Tomorrow's imsak and iftar are scheduled today, so a phone that is offline
 *   tomorrow still gets the two times that matter most.
 */

import { IFTAR_DUA, QADR_DUA } from "@/features/ramadan/services/ramadan-season";
import { formatClock, toArabicDigits, type RamadanDayTimings } from "@/features/ramadan/services/day-timings";

export const RAMADAN_NATIVE_ID_BASE = 7400;
/** Fixed slots: imsak today, iftar today, imsak tomorrow, iftar tomorrow, du'a, night. */
export const RAMADAN_NOTIFICATION_SLOTS = 6;
export const RAMADAN_NOTIFICATION_IDS: number[] = Array.from(
  { length: RAMADAN_NOTIFICATION_SLOTS },
  (_, index) => RAMADAN_NATIVE_ID_BASE + index,
);

/** The hour the last-ten-nights reminder fires, local to the governorate. */
export const NIGHT_REMINDER_TIME = "22:00";
/** The daily du'a lands this long after iftar, once the table has settled. */
export const DUA_MINUTES_AFTER_IFTAR = 45;

export type RamadanNotificationKind = "imsak" | "iftar" | "imsak-tomorrow" | "iftar-tomorrow" | "dua" | "night";

export interface RamadanNotificationEntry {
  id: number;
  kind: RamadanNotificationKind;
  titleAr: string;
  bodyAr: string;
  at: Date;
}

export interface RamadanNotificationInput {
  now: Date;
  timeZone: string;
  todayIso: string;
  tomorrowIso: string;
  /** 1..30 inside Ramadan, null outside it. */
  dayIndex: number | null;
  seasonDays: number;
  timingsToday: RamadanDayTimings | null;
  timingsTomorrow: RamadanDayTimings | null;
}

function zoneOffsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const values: Record<string, string> = {};
  for (const part of parts) values[part.type] = part.value;
  const asUtc = Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
    Number(values.hour) % 24,
    Number(values.minute),
    Number(values.second),
  );
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * A wall-clock time in the governorate turned into an instant. Two passes, so the
 * hour either side of a daylight-saving change still resolves to the right moment.
 */
export function zonedDateTime(dateIso: string, time: string, timeZone: string): Date | null {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  const clock = /^(\d{1,2}):(\d{2})/.exec(time.trim());
  if (!date || !clock) return null;
  const naive = Date.UTC(Number(date[1]), Number(date[2]) - 1, Number(date[3]), Number(clock[1]), Number(clock[2]));
  if (!Number.isFinite(naive)) return null;
  const firstOffset = zoneOffsetMs(new Date(naive), timeZone);
  let result = new Date(naive - firstOffset);
  const secondOffset = zoneOffsetMs(result, timeZone);
  if (secondOffset !== firstOffset) result = new Date(naive - secondOffset);
  return Number.isNaN(result.getTime()) ? null : result;
}

export function buildRamadanNotificationPlan(input: RamadanNotificationInput): RamadanNotificationEntry[] {
  const { now, timeZone, todayIso, tomorrowIso, dayIndex, seasonDays, timingsToday, timingsTomorrow } = input;
  if (dayIndex === null) return [];

  const entries: RamadanNotificationEntry[] = [];
  const push = (entry: Omit<RamadanNotificationEntry, "id">, slot: number) => {
    if (entry.at.getTime() <= now.getTime()) return;
    entries.push({ ...entry, id: RAMADAN_NATIVE_ID_BASE + slot });
  };

  if (timingsToday) {
    const imsak = zonedDateTime(todayIso, timingsToday.imsak, timeZone);
    if (imsak) {
      push(
        {
          kind: "imsak",
          titleAr: "آخر وقت للسحور",
          bodyAr: `الإمساك النهارده ${formatClock(timingsToday.imsak, false)}. الفجر ${formatClock(timingsToday.fajr, false)}.`,
          at: imsak,
        },
        0,
      );
    }
    const iftar = zonedDateTime(todayIso, timingsToday.maghrib, timeZone);
    if (iftar) {
      push(
        {
          kind: "iftar",
          titleAr: "الفطار",
          bodyAr: `المغرب ${formatClock(timingsToday.maghrib, false)}. ${IFTAR_DUA.ar}`,
          at: iftar,
        },
        1,
      );
      const lastTen = dayIndex >= 21;
      push(
        {
          kind: "dua",
          titleAr: lastTen ? "دعاء العشر الأواخر" : "دعاء بعد الفطار",
          bodyAr: lastTen ? `${QADR_DUA.ar} — ${QADR_DUA.sourceAr}` : `${IFTAR_DUA.ar} — ${IFTAR_DUA.sourceAr}`,
          at: new Date(iftar.getTime() + DUA_MINUTES_AFTER_IFTAR * 60_000),
        },
        4,
      );
    }
  }

  if (timingsTomorrow) {
    const imsakTomorrow = zonedDateTime(tomorrowIso, timingsTomorrow.imsak, timeZone);
    if (imsakTomorrow) {
      push(
        {
          kind: "imsak-tomorrow",
          titleAr: "آخر وقت للسحور بكرة",
          bodyAr: `الإمساك بكرة ${formatClock(timingsTomorrow.imsak, false)}.`,
          at: imsakTomorrow,
        },
        2,
      );
    }
    const iftarTomorrow = zonedDateTime(tomorrowIso, timingsTomorrow.maghrib, timeZone);
    if (iftarTomorrow) {
      push(
        {
          kind: "iftar-tomorrow",
          titleAr: "الفطار بكرة",
          bodyAr: `المغرب بكرة ${formatClock(timingsTomorrow.maghrib, false)}.`,
          at: iftarTomorrow,
        },
        3,
      );
    }
  }

  if (dayIndex >= 21 && dayIndex <= seasonDays) {
    const night = zonedDateTime(todayIso, NIGHT_REMINDER_TIME, timeZone);
    if (night) {
      const isTwentySeventh = dayIndex === 27;
      push(
        {
          kind: "night",
          titleAr: isTwentySeventh ? "ليلة السابع والعشرين" : `ليلة ${toArabicDigits(dayIndex)} من العشر الأواخر`,
          bodyAr: isTwentySeventh
            ? "أرجى الليالي في السنة. قم الليل، وقل: اللهم إنك عفو تحب العفو فاعف عني."
            : "من العشر الأواخر. التمس ليلة القدر في الوتر منها.",
          at: night,
        },
        5,
      );
    }
  }

  return entries.sort((a, b) => a.at.getTime() - b.at.getTime());
}
