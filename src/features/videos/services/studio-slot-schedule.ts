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
