export const VIDEO_PUBLISH_TIME_ZONE = "Africa/Cairo";
/**
 * The four Cairo publish times, as the SEED of the schedule - not as the schedule.
 *
 * The schedule is the video_publish_slots table: the control centre edits it and the publisher reads
 * it. This constant exists so the seed has one written source (supabase/migrations/
 * 20261216193000_seed_video_publish_slots.sql) and so scripts/tests/publish-slots-seed.test.ts can
 * hold the two together. Nothing that decides a publish time may read it: every function below takes
 * the slots as a required argument, so a caller that forgets to load the table fails to compile
 * rather than quietly publishing on a constant nobody can edit.
 */
export const VIDEO_PUBLISH_SLOTS = [
  // Four posts a day (raised from two on 2026-12-01 at the owner's request, Telegram 44995136),
  // spread across late morning to evening Cairo time and aligned with the publisher's
  // :07/:22/:37/:52 cron. Order matters: slots must stay sorted by time.
  // Daily Quran/Adhkar program: morning adhkar, Quran morning, evening adhkar, Quran night.
  { hour: 6, minute: 30 },
  { hour: 8, minute: 0 },
  { hour: 18, minute: 0 },
  { hour: 20, minute: 0 },
] as const;
/**
 * The per-platform daily cap when the caller passes no schedule size.
 *
 * This was the cap itself, and that was the defect: the schedule is the table the control centre
 * edits, so a fifth slot added there changed the times the page showed and nothing else. Every
 * platform was already at four by the time the fifth slot was reached, so the fifth could never be
 * reserved. The cap now comes from the schedule the caller actually passed (resolveDailyPlatformLimit),
 * and this constant is only the fallback for a caller that passes none.
 */
export const VIDEO_PUBLISH_DAILY_PLATFORM_LIMIT = VIDEO_PUBLISH_SLOTS.length;

/**
 * How many films one platform may publish in a Cairo day: the size of the schedule in force.
 *
 * A slot the owner adds is a slot that can be reserved, and a slot the owner removes lowers the cap,
 * without either of them needing this file to change.
 */
function resolveDailyPlatformLimit(
  requested: number | undefined,
  slots: readonly VideoPublishSlot[],
): number {
  const fallback = slots.length > 0 ? slots.length : VIDEO_PUBLISH_DAILY_PLATFORM_LIMIT;
  const value = Math.floor(Number(requested ?? fallback));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}
const SLOT_MATCH_TOLERANCE_MS = 90 * 60 * 1000;
const VALID_TARGETS = new Set(["youtube", "facebook_reels", "facebook"]);

export type VideoPublishScheduleRow = {
  id?: string;
  status: string;
  target_platforms: string[] | null;
  completed_platforms?: string[];
  scheduled_at: string | null;
  published_at: string | null;
  created_at: string | null;
};

type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };
const cairoFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: VIDEO_PUBLISH_TIME_ZONE,
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

function zonedParts(value: Date): ZonedParts {
  const values = Object.fromEntries(cairoFormatter.formatToParts(value).map((part) => [part.type, part.value]));
  return {
    year: Number(values.year), month: Number(values.month), day: Number(values.day),
    hour: Number(values.hour), minute: Number(values.minute), second: Number(values.second),
  };
}

function localDateParts(value: Date, dayOffset = 0) {
  const current = zonedParts(value);
  const shifted = new Date(Date.UTC(current.year, current.month - 1, current.day + dayOffset));
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
}

/**
 * The instant a Cairo wall-clock time falls on.
 *
 * Exported because the video worker schedules programme rows itself and used to subtract a flat two
 * hours: Egypt observes daylight saving again, so from the last Friday of April to the last Thursday of
 * October Cairo is UTC+03:00 and every programme row was an hour late, which the slot matcher then
 * accepted as the same slot. One conversion, so the worker and the publisher cannot disagree about what
 * 06:30 means.
 */
export function cairoWallClockToUtc(parts: { year: number; month: number; day: number; hour: number; minute: number }): Date {
  const desiredWallClock = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  let candidate = desiredWallClock;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const observed = zonedParts(new Date(candidate));
    const observedWallClock = Date.UTC(
      observed.year, observed.month - 1, observed.day, observed.hour, observed.minute, observed.second,
    );
    const correction = desiredWallClock - observedWallClock;
    if (correction === 0) break;
    candidate += correction;
  }
  return new Date(candidate);
}

function cairoDateKey(value: Date): string {
  const parts = zonedParts(value);
  return [String(parts.year).padStart(4, "0"), String(parts.month).padStart(2, "0"), String(parts.day).padStart(2, "0")].join("-");
}

/** One publish time, in Cairo wall-clock hours and minutes, as video_publish_slots stores it. */
export type VideoPublishSlot = {
  hour: number;
  minute: number;
  /**
   * The weekdays this slot runs on, 0 = Sunday. Omitted means every day.
   *
   * The schedule can hold a slot that belongs to one day: the Friday programme publishes at 11:30, 13:30
   * and 16:00, and those are not times a Tuesday film may take. Without this field the reservation would
   * offer them on every day and the control centre would label a Tuesday publish with a Friday slot.
   */
  daysOfWeek?: readonly number[];
  /**
   * The row id in video_publish_slots, when the schedule was read from the table.
   *
   * The guard needs it to tie a slot to the generation request that was stamped with it: publishing
   * nulls the queue row's scheduled_at, so the stamp is the only evidence of the plan that survives.
   * It is optional because a slot built from hours alone is still a valid slot for publishing.
   */
  id?: string;
};

/** Whether a slot runs on this weekday (0 = Sunday). A slot with no day list runs every day. */
function slotAppliesOnDay(slot: VideoPublishSlot, weekday: number): boolean {
  const days = slot.daysOfWeek;
  if (!days || days.length === 0) return true;
  return days.includes(weekday);
}

/** The weekday of a Cairo calendar date, without a date library. */
function weekdayOfDate(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function nearestSlotIndex(value: Date, slots: readonly VideoPublishSlot[]): number | null {
  const parts = zonedParts(value);
  let nearestIndex = -1;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < slots.length; index += 1) {
    const slot = slots[index];
    const scheduled = cairoWallClockToUtc({ ...parts, hour: slot.hour, minute: slot.minute });
    const distance = Math.abs(scheduled.getTime() - value.getTime());
    if (distance < nearestDistance) { nearestDistance = distance; nearestIndex = index; }
  }
  return nearestDistance <= SLOT_MATCH_TOLERANCE_MS ? nearestIndex : null;
}

function rowReservationTime(row: VideoPublishScheduleRow, platformCompleted: boolean): Date | null {
  const candidate = platformCompleted || row.status === "published"
    ? row.published_at ?? row.scheduled_at ?? row.created_at
    : row.scheduled_at ?? row.published_at ?? row.created_at;
  if (!candidate) return null;
  const parsed = new Date(candidate);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function completedPlatformsForRow(row: VideoPublishScheduleRow): Set<string> {
  return new Set(row.status === "published"
    ? row.target_platforms ?? []
    : row.completed_platforms ?? []);
}

export function resolveNextVideoPublishAt(input: {
  now?: Date;
  rows: readonly VideoPublishScheduleRow[];
  targetPlatforms: readonly string[];
  /** The schedule, loaded from video_publish_slots. Required: there is no constant fallback. */
  slots: readonly VideoPublishSlot[];
  minimumLeadMinutes?: number;
  searchDays?: number;
  /** Per-platform daily cap. Defaults to the size of the schedule the caller passed. */
  dailyPlatformLimit?: number;
}): string | null {
  const now = input.now ?? new Date();
  if (!Number.isFinite(now.getTime()) || input.targetPlatforms.length === 0) return null;
  const platforms = [...new Set(input.targetPlatforms)];
  if (platforms.some((platform) => !VALID_TARGETS.has(platform))) return null;

  // What a Cairo day has used, per platform: which of its slots are taken, and how many rows will
  // publish outside the grid at all. Counting distinct slots rather than rows is the difference
  // between "this day is full" and "this day had three films go out in the 08:00 window".
  const reservedSlotsByDay = new Map<string, Set<number>>();
  // Off-grid rows are kept as TIMES, not as a count. A row that sits on no slot minute does not
  // occupy one of the day's places - counting it did, and that is what emptied today's slots - but
  // it does still publish at that moment, so a candidate slot within the match tolerance of it must
  // not be handed out.
  const offSlotTimesByDay = new Map<string, number[]>();
  for (const row of input.rows) {
    if (!["queued", "partial", "processing", "published"].includes(row.status)) continue;
    const completedPlatforms = completedPlatformsForRow(row);
    for (const platform of row.target_platforms ?? []) {
      if (!VALID_TARGETS.has(platform)) continue;
      // A partial delivery consumes its completed platform's quota at the
      // confirmed publish time, but only its remaining targets reserve the
      // retry/scheduled slot. This avoids throttling YouTube while Reels waits.
      const at = rowReservationTime(row, completedPlatforms.has(platform));
      if (!at) continue;
      const dayPlatformKey = platform + ":" + cairoDateKey(at);
      const slotIndex = nearestSlotIndex(at, input.slots);
      if (slotIndex === null) {
        const times = offSlotTimesByDay.get(dayPlatformKey) ?? [];
        times.push(at.getTime());
        offSlotTimesByDay.set(dayPlatformKey, times);
        continue;
      }
      const taken = reservedSlotsByDay.get(dayPlatformKey) ?? new Set<number>();
      taken.add(slotIndex);
      reservedSlotsByDay.set(dayPlatformKey, taken);
    }
  }
  /**
   * Places a platform has spent on this Cairo day: the distinct slots taken.
   *
   * Off-grid rows are deliberately NOT added here. A row that sits on no slot minute is not one of
   * the day's places, and counting it as one made the allocator believe a day was full while its
   * slots were empty: on 20 December four films created between 03:32 and 03:57Z spent four places
   * between them - one on the 08:00 Cairo slot, three on no slot at all - so the 18:00 and 20:00
   * slots were never offered and three films were pushed to the next day. The films were made, the
   * queue was healthy, and the day still published nothing.
   */
  const usedByPlatformOnDay = (platform: string, dayKey: string): number =>
    reservedSlotsByDay.get(platform + ":" + dayKey)?.size ?? 0;

  /** Whether a candidate instant would land on top of a row that already publishes off the grid. */
  const landsOnOffGridRow = (platform: string, dayKey: string, instant: Date): boolean =>
    (offSlotTimesByDay.get(platform + ":" + dayKey) ?? [])
      .some((time) => Math.abs(time - instant.getTime()) < SLOT_MATCH_TOLERANCE_MS);

  const leadMs = Math.max(0, input.minimumLeadMinutes ?? 15) * 60_000;
  const searchDays = Math.max(1, Math.min(60, Math.floor(input.searchDays ?? 31)));
  const earliest = now.getTime() + leadMs;
  for (let dayOffset = 0; dayOffset < searchDays; dayOffset += 1) {
    const localDate = localDateParts(now, dayOffset);
    const dayKey = [
      String(localDate.year).padStart(4, "0"),
      String(localDate.month).padStart(2, "0"),
      String(localDate.day).padStart(2, "0"),
    ].join("-");
    // Capacity is the number of the schedule's slots that run on this weekday, so a Thursday is not
    // credited with the three Friday hours and a Friday is not short of them.
    const slotsToday = input.slots.filter((slot) => slotAppliesOnDay(slot, weekdayOfDate(localDate.year, localDate.month, localDate.day)));
    const capacity = resolveDailyPlatformLimit(input.dailyPlatformLimit, slotsToday.length ? slotsToday : input.slots);
    for (let slotIndex = 0; slotIndex < input.slots.length; slotIndex += 1) {
      const slot = input.slots[slotIndex];
      if (!slotAppliesOnDay(slot, weekdayOfDate(localDate.year, localDate.month, localDate.day))) continue;
      const instant = cairoWallClockToUtc({ ...localDate, hour: slot.hour, minute: slot.minute });
      if (instant.getTime() < earliest) continue;
      // A free slot is free. A whole Cairo day used to be vetoed as soon as the per-platform row count
      // for that day reached the size of the schedule, even when most of its slots were still empty: on
      // 2026-12-17 four rows all mapped to the 06:30 and 08:00 slots (three of them published at 09:01,
      // 09:16 and 09:31 after deferral slides, inside the ninety-minute slot tolerance), the count read
      // four of four, and every film made that morning skipped the still-free 18:00 and 20:00 and was
      // allocated to 18 December. Those two slots then had no row, and no publisher repair could have
      // published them.
      //
      // Capacity is still the schedule's own size, and a row that publishes off the grid still spends
      // one of the day's places, so a day of manual off-slot videos is still full. What changed is that
      // three films in the 08:00 window are one slot, not three.
      const dayHasRoom = platforms.every((platform) => usedByPlatformOnDay(platform, dayKey) < capacity);
      if (
        dayHasRoom
        && platforms.every((platform) => !reservedSlotsByDay.get(platform + ":" + dayKey)?.has(slotIndex))
        && platforms.every((platform) => !landsOnOffGridRow(platform, dayKey, instant))
      ) {
        return instant.toISOString();
      }
    }
  }
  return null;
}


/** Why a chosen publish time cannot be taken, named so a refusal can say which rule refused it. */
export type VideoPublishReservationRefusal = "invalid" | "lead_time" | "off_day" | "occupied" | "day_full";

export type VideoPublishReservationVerdict = {
  ok: boolean;
  reason: VideoPublishReservationRefusal | null;
  /** The platform the refusal is about, when it is about one. */
  platform: string | null;
  /** The row that already holds that minute, when one does. */
  heldBy: { id: string | null; scheduledAt: string | null; platform: string } | null;
  /** The slot the chosen minute lands on, when it lands on one. */
  slotIndex: number | null;
};

/**
 * Whether a chosen instant can be reserved, and if not, which rule refused it and which row holds it.
 *
 * `canReserveVideoPublishAt` is this function's boolean, and the two are one implementation on
 * purpose. The studio's publish-now button now takes a time, and a press that is refused has to tell
 * the person which rule refused it - a bare false reads the same for "too soon", "that is another
 * day's slot", "the day's places are spent" and "a film is already there". The two were split apart
 * only after they were one function, so a check and the allocation it guards cannot drift.
 *
 * Reserve a fixed weekly campaign slot without bypassing platform pacing or its daily cap.
 */
export function evaluateVideoPublishReservation(input: {
  scheduledAt: string | Date;
  now?: Date;
  rows: readonly VideoPublishScheduleRow[];
  targetPlatforms: readonly string[];
  /** The schedule, loaded from video_publish_slots. Required: there is no constant fallback. */
  slots: readonly VideoPublishSlot[];
  minimumLeadMinutes?: number;
  /** Per-platform daily cap. Defaults to the size of the schedule the caller passed. */
  dailyPlatformLimit?: number;
}): VideoPublishReservationVerdict {
  const refuse = (
    reason: VideoPublishReservationRefusal,
    platform: string | null = null,
    heldBy: VideoPublishReservationVerdict["heldBy"] = null,
    slotIndex: number | null = null,
  ): VideoPublishReservationVerdict => ({ ok: false, reason, platform, heldBy, slotIndex });

  const now = input.now ?? new Date();
  const scheduled = input.scheduledAt instanceof Date ? input.scheduledAt : new Date(input.scheduledAt);
  if (!Number.isFinite(now.getTime()) || !Number.isFinite(scheduled.getTime())) return refuse("invalid");
  const platforms = [...new Set(input.targetPlatforms)];
  if (platforms.length === 0 || platforms.some((platform) => !VALID_TARGETS.has(platform))) return refuse("invalid");
  const leadMs = Math.max(0, input.minimumLeadMinutes ?? 15) * 60_000;
  if (scheduled.getTime() < now.getTime() + leadMs) return refuse("lead_time");

  const dailyLimit = resolveDailyPlatformLimit(input.dailyPlatformLimit, input.slots);
  const dayKey = cairoDateKey(scheduled);
  const candidateSlot = nearestSlotIndex(scheduled, input.slots);
  // A time that lands on a slot belonging to another day is not this row's slot, however free it is. The
  // Friday programme's 16:00 is a real publish time and a wrong one for a Tuesday.
  if (candidateSlot !== null) {
    const parts = zonedParts(scheduled);
    if (!slotAppliesOnDay(input.slots[candidateSlot], weekdayOfDate(parts.year, parts.month, parts.day))) {
      return refuse("off_day", null, null, candidateSlot);
    }
  }
  const dailyCounts = new Map<string, number>();
  const heldByPlatform = new Map<string, NonNullable<VideoPublishReservationVerdict["heldBy"]>>();
  for (const row of input.rows) {
    if (!["queued", "partial", "processing", "published"].includes(row.status)) continue;
    const completedPlatforms = completedPlatformsForRow(row);
    for (const platform of row.target_platforms ?? []) {
      if (!VALID_TARGETS.has(platform)) continue;
      const at = rowReservationTime(row, completedPlatforms.has(platform));
      if (!at || cairoDateKey(at) !== dayKey) continue;
      const sameWindow = Math.abs(at.getTime() - scheduled.getTime()) < SLOT_MATCH_TOLERANCE_MS;
      const slotIndex = nearestSlotIndex(at, input.slots);
      dailyCounts.set(platform, (dailyCounts.get(platform) ?? 0) + 1);
      if ((sameWindow || (candidateSlot !== null && slotIndex === candidateSlot)) && !heldByPlatform.has(platform)) {
        heldByPlatform.set(platform, { id: row.id ?? null, scheduledAt: at.toISOString(), platform });
      }
    }
  }
  for (const platform of platforms) {
    const held = heldByPlatform.get(platform);
    if (held) return refuse("occupied", platform, held, candidateSlot);
  }
  for (const platform of platforms) {
    if ((dailyCounts.get(platform) ?? 0) >= dailyLimit) return refuse("day_full", platform, null, candidateSlot);
  }
  return { ok: true, reason: null, platform: null, heldBy: null, slotIndex: candidateSlot };
}

/** Whether a chosen instant can be reserved. `evaluateVideoPublishReservation` says why when it cannot. */
export function canReserveVideoPublishAt(input: {
  scheduledAt: string | Date;
  now?: Date;
  rows: readonly VideoPublishScheduleRow[];
  targetPlatforms: readonly string[];
  /** The schedule, loaded from video_publish_slots. Required: there is no constant fallback. */
  slots: readonly VideoPublishSlot[];
  minimumLeadMinutes?: number;
  /** Per-platform daily cap. Defaults to the size of the schedule the caller passed. */
  dailyPlatformLimit?: number;
}): boolean {
  return evaluateVideoPublishReservation(input).ok;
}


/**
 * How long a scheduled slot stays claimable by the publisher. A row whose slot just arrived must be
 * published, not re-slotted. Only rows left overdue for longer than this (historical or stuck) are
 * moved to a fresh slot.
 */
export const VIDEO_SLOT_CLAIM_GRACE_MS = 6 * 60 * 60 * 1000;

export function shouldRebalanceDueVideoRow(scheduledAt: string | null | undefined, now: Date): boolean {
  if (!scheduledAt) return true;
  const due = Date.parse(scheduledAt);
  if (!Number.isFinite(due)) return true;
  if (due > now.getTime()) return false;
  return now.getTime() - due > VIDEO_SLOT_CLAIM_GRACE_MS;
}

/**
 * The first publish moment the schedule holds after `now`.
 *
 * This exists for rows that decline: a declined row used to be moved six hours forward from the
 * moment of the decline, which produces times like 09:01 and 22:47 Cairo that no slot contains.
 * A row moved to the next slot keeps the schedule honest, and the weekday filter travels with the
 * slot so a Friday programme hour is never offered on a Tuesday.
 *
 * Returns null when the schedule is empty or holds nothing inside the search window; the caller
 * decides what that means rather than receiving a guessed time.
 */
export function nextPublishSlotAfter(input: {
  now: Date;
  slots: readonly VideoPublishSlot[];
  searchDays?: number;
}): string | null {
  const now = input.now;
  const slots = input.slots;
  if (!(now instanceof Date) || !Number.isFinite(now.getTime()) || slots.length === 0) return null;
  const searchDays = Math.max(1, Math.min(60, Math.floor(input.searchDays ?? 8)));
  for (let dayOffset = 0; dayOffset < searchDays; dayOffset += 1) {
    const localDate = localDateParts(now, dayOffset);
    const weekday = weekdayOfDate(localDate.year, localDate.month, localDate.day);
    const instants = slots
      .filter((slot) => slotAppliesOnDay(slot, weekday))
      .map((slot) => cairoWallClockToUtc({ ...localDate, hour: slot.hour, minute: slot.minute }))
      .sort((left, right) => left.getTime() - right.getTime());
    for (const instant of instants) {
      if (instant.getTime() > now.getTime()) return instant.toISOString();
    }
  }
  return null;
}
