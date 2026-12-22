/**
 * The publish times a type sets, as the scheduler's own slot plans.
 *
 * A type's times live in `studio_publish_slots` (type_slug, weekday, time_local) and its lead lives in
 * `studio_type_settings.generation_lead_minutes`. This module turns those two reads into the same
 * `PublishSlotPlan` the global `video_publish_slots` table produces, so one decision function answers for
 * both and the screen and the scheduler cannot disagree about the arithmetic.
 *
 * Nothing here touches the database and nothing here decides anything on its own: a type with no rows
 * produces no plans, which is exactly the state that keeps today's four program slots running.
 */
import type { PublishSlotPlan } from "./publish-slot-schedule";

export type StudioSlotRow = {
  type_slug: string;
  /** 0 = Sunday, the column's own convention. */
  weekday: number | null;
  /** HH:MM or HH:MM:SS, as the time column stores it. */
  time_local: string | null;
  active?: boolean | null;
};

export type StudioTypeLeadRow = {
  type_slug: string;
  generation_lead_minutes: number | null;
  active?: boolean | null;
};

/** A stable id for a typed slot: it is what the dispatch bookkeeping keys on. */
export function studioSlotKey(typeSlug: string, weekday: number, timeLocal: string): string {
  return `studio:${typeSlug}:${weekday}:${timeLocal.slice(0, 5)}`;
}

/**
 * "HH:MM" as a minute of the day. Anything else is null rather than zero: a malformed time must not
 * silently become midnight and put a film out at the wrong hour.
 */
export function minuteOfLocalTime(value: string | null | undefined): number | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
}

/**
 * One plan per active typed slot, with the type's own lead when it sets one.
 *
 * The lead is attached only when the type is active and its number is a usable minute count; otherwise
 * the plan carries no lead and the scheduler falls back to the derived one. A type that is switched off
 * contributes nothing at all, because a switched-off type publishing on a schedule is the opposite of
 * what the switch says.
 */
export function studioSlotPlans(input: {
  slots: readonly StudioSlotRow[];
  leads: readonly StudioTypeLeadRow[];
}): PublishSlotPlan[] {
  const leadByType = new Map<string, number>();
  for (const row of input.leads) {
    if (row.active === false) continue;
    const minutes = row.generation_lead_minutes;
    if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes < 0) continue;
    leadByType.set(row.type_slug, Math.round(minutes));
  }

  const plans: PublishSlotPlan[] = [];
  for (const row of input.slots) {
    if (row.active === false) continue;
    if (!row.type_slug) continue;
    const minuteOfDay = minuteOfLocalTime(row.time_local);
    if (minuteOfDay === null) continue;
    if (typeof row.weekday !== "number" || row.weekday < 0 || row.weekday > 6) continue;
    const leadMinutes = leadByType.get(row.type_slug);
    plans.push({
      slotId: studioSlotKey(row.type_slug, row.weekday, String(row.time_local)),
      minuteOfDay,
      daysOfWeek: [row.weekday],
      enabled: true,
      ...(leadMinutes === undefined ? {} : { leadMinutes }),
    });
  }
  return plans;
}

/**
 * The type each position in an all-types batch makes, matching ALL_TYPE_VIDEO_MODES.
 *
 * Six modes, five of which are a studio type. Mode 5 is the kids audience, which is not a type row, so
 * a time set on it has nothing to attach to and that position keeps the programme time.
 */
export const PROGRAMME_MODE_TYPES: Readonly<Record<number, string | null>> = {
  0: "quran",
  1: "hadith",
  2: "dua",
  3: "adhkar",
  4: "story",
  5: null,
};

/**
 * A type's publish minutes for one weekday, in order.
 *
 * A type that has rows but none on this weekday gets an entry with an empty list, not a missing entry:
 * "this type has times and none of them apply today" is the case that must be visible, and a missing key
 * cannot be told apart from "this type never set a time".
 */
export function typedMinutesForWeekday(
  slots: readonly StudioSlotRow[],
  weekday: number,
): Map<string, number[]> {
  const byType = new Map<string, number[]>();
  for (const row of slots) {
    if (row.active === false) continue;
    if (!row.type_slug) continue;
    const bucket = byType.get(row.type_slug) ?? [];
    byType.set(row.type_slug, bucket);
    if (row.weekday !== weekday) continue;
    const minute = minuteOfLocalTime(row.time_local);
    if (minute === null) continue;
    bucket.push(minute);
  }
  for (const [slug, minutes] of byType) byType.set(slug, [...minutes].sort((a, b) => a - b));
  return byType;
}

export type ProgrammeSlotResolution = {
  minuteOfDay: number;
  typeSlug: string | null;
  /** Where the minute came from. */
  source: "type" | "programme";
  /** True when the type has times set but none of them applies to this film. */
  fellBack: boolean;
};

/**
 * The publish minute for one position in the day's batch.
 *
 * A type with its own time publishes at it. A type with none keeps the programme's minute for that
 * position, exactly as before the setting existed. A type whose times do not reach this film - the wrong
 * weekday, or more films than times - keeps the programme's minute too, and says so through `fellBack`,
 * because a type that quietly goes dark because someone typed a time is worse than one that runs at the
 * old time for a day.
 */
export function resolveProgrammeSlotTime(input: {
  index: number;
  mode: number;
  programmeMinutes: readonly number[];
  typedMinutesByType: ReadonlyMap<string, readonly number[]>;
  /** How many films of each type this run has already taken a time for. */
  takenByType?: ReadonlyMap<string, number>;
}): ProgrammeSlotResolution {
  const fallback = input.programmeMinutes[input.index] ?? input.programmeMinutes[0] ?? 0;
  const typeSlug = PROGRAMME_MODE_TYPES[input.mode] ?? null;
  const minutes = typeSlug ? input.typedMinutesByType.get(typeSlug) : undefined;

  if (!typeSlug || minutes === undefined) {
    return { minuteOfDay: fallback, typeSlug, source: "programme", fellBack: false };
  }
  const taken = input.takenByType?.get(typeSlug) ?? 0;
  const minute = minutes[taken];
  if (minute === undefined) {
    return { minuteOfDay: fallback, typeSlug, source: "programme", fellBack: true };
  }
  return { minuteOfDay: minute, typeSlug, source: "type", fellBack: false };
}

const MODE_BY_TYPE = new Map<string, number>(
  Object.entries(PROGRAMME_MODE_TYPES)
    .filter(([, slug]) => typeof slug === "string")
    .map(([mode, slug]) => [String(slug), Number(mode)] as const),
);

/** The studio type a mode makes, or null when the mode is not a type row. */
export function programmeModeType(mode: number): string | null {
  return PROGRAMME_MODE_TYPES[mode] ?? null;
}

/** The modes the day makes when nobody has swapped anything: the first `slotsInDay` of the batch. */
export function defaultDayModes(modes: readonly number[], slotsInDay: number): number[] {
  return modes.slice(0, Math.max(0, slotsInDay));
}

/**
 * The modes the day makes, honouring a day's own list of types.
 *
 * The list is what the owner chose on the panel - he picks which of the day's types gives way when he
 * wants a type that the programme does not reach. A slug nobody recognises, or a list of the wrong
 * length, leaves that day on the default: a stored list that no longer matches the modes must not empty
 * the day, it must fall back to the day it had before.
 */
export function dayModes(input: {
  modes: readonly number[];
  slotsInDay: number;
  dayTypes: readonly string[] | null | undefined;
}): number[] {
  const fallback = defaultDayModes(input.modes, input.slotsInDay);
  const types = input.dayTypes;
  if (!types || types.length !== fallback.length) return fallback;
  const resolved: number[] = [];
  for (const slug of types) {
    const mode = MODE_BY_TYPE.get(slug);
    if (mode === undefined) return fallback;
    resolved.push(mode);
  }
  return resolved;
}

/**
 * The day's list after the owner swaps one type out for another.
 *
 * Returns the list to store, or null when the swap does not describe this day: a type that is not in the
 * day cannot give way, and a type already in it is already in it. The count never changes - one out, one
 * in - so a swap can never make the day longer than the schedule can express.
 */
export function swappedDayTypes(input: {
  modes: readonly number[];
  slotsInDay: number;
  dayTypes: readonly string[] | null | undefined;
  outSlug: string;
  inSlug: string;
}): string[] | null {
  const current = dayModes(input);
  const currentSlugs = current.map((mode) => programmeModeType(mode) ?? "");
  const outIndex = currentSlugs.indexOf(input.outSlug);
  if (outIndex < 0) return null;
  if (currentSlugs.includes(input.inSlug)) return null;
  if (!MODE_BY_TYPE.has(input.inSlug)) return null;
  const next = [...currentSlugs];
  next[outIndex] = input.inSlug;
  return next;
}

/**
 * The modes an all-types batch makes, in publish order.
 *
 * One definition, because the scheduler has to know which type a position makes in order to use that type's
 * publish time and lead, and a second copy of this list is a second thing to forget when the programme changes.
 */
export function allTypeModes(seriesProgramme: boolean): number[] {
  return seriesProgramme ? [0, 3, 0, 3] : [0, 1, 2, 3, 4, 5];
}

/**
 * How many films of each type were already asked for today.
 *
 * Counted from the rows the worker already reads for the daily quota, so a per-type target costs no extra
 * request. A failed or cancelled request is not a film and does not count against a type's target: it never
 * became one, and letting it spend the type's day is how a target turns into a silent stop.
 *
 * KNOWN SEAM, written here so it is found before it bites: this counts `video_generation_requests.category`,
 * which is the category the worker writes, not the type slug. They agree for quran, hadith, dua, adhkar and
 * story. The kids mode writes a kids category and has no studio_types row, so a daily target set on kids
 * would look like it worked and would not bind. Nothing can set one today because the panel offers no kids
 * row; if kids ever gets a type row, this function is the thing to fix, not the screen.
 */
export function countRequestsByType(
  rows: readonly { category?: string | null; status?: string | null }[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const type = typeof row.category === "string" ? row.category.trim() : "";
    if (!type) continue;
    if (row.status === "failed" || row.status === "cancelled") continue;
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return counts;
}
