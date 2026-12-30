/**
 * One table: which family publishes at which minute, on which day.
 *
 * WHY THIS FILE EXISTS
 *
 * The same four publish minutes were mapped to families in two places, and the two disagreed.
 * `publish-slot-scheduler.ts` took the slot's *position* in the list sorted by minute and indexed
 * `allTypeModes()` with it - 06:30 quran, 08:00 hadith, 18:00 dua, 20:00 adhkar. The worker took the
 * minute's position in its own `PROGRAM_PUBLISH_SLOTS` array, which lists 08:00 first - 08:00 quran,
 * 06:30 hadith, 20:00 dua, 18:00 adhkar. Every minute was two different families depending on which
 * side was asking, so no mix could be designed, only observed.
 *
 * The family is a property of the time of day and the weekday, and of nothing else. It is not a
 * property of a slot's index, because an index moves when a slot is added, removed or reordered, and
 * it is not a property of a dispatch, because a dispatch can be late.
 *
 * Every reader imports `familyForMinute` from here. `scripts/tests/video-day-grid.test.ts` asserts
 * that neither reader keeps a mapping of its own, because a shared table one side ignores is the
 * defect this file exists to remove.
 */

/** The six families the channel is made of. Kids is a family, not a flag on one. */
export const GRID_FAMILIES = ["quran", "hadith", "dua", "adhkar", "story", "kids", "layl"] as const;
export type GridFamily = (typeof GRID_FAMILIES)[number];

/** 0 = Sunday, matching `video_publish_slots.days_of_week` and `Date#getUTCDay`. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type GridSlot = {
  /** Cairo wall-clock minutes from midnight, the table's own convention. */
  minuteOfDay: number;
  days: readonly Weekday[];
  family: GridFamily;
};

const EVERY_DAY: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];
const SUN_TO_TUE: readonly Weekday[] = [0, 1, 2];
const WED_THU_SAT: readonly Weekday[] = [3, 4, 6];
const WED_THU: readonly Weekday[] = [3, 4];
const FRIDAY: readonly Weekday[] = [5];
const SATURDAY: readonly Weekday[] = [6];
const SUNDAY: readonly Weekday[] = [0];
const MON_TUE: readonly Weekday[] = [1, 2];
const WEDNESDAY: readonly Weekday[] = [3];
const THURSDAY: readonly Weekday[] = [4];

/**
 * The grid, as the owner approved it on 30 December 2026.
 *
 * Five publish times a day, and seven on Friday: 37 films a week. The 16:00 slot is his answer to the kids
 * question - «١ نفس القناه» - so kids publishes daily on the same channel rather than on a second one.
 * Friday keeps the five times every other day has, takes its own families at 18:00 and 20:00, and adds the
 * two times only it ever published at, 11:30 and 13:30. Those two were an array in the worker and nothing
 * else knew they existed; naming them here is what lets the autonomous run read the same table as the
 * dispatched run without the channel losing two films a week.
 *
 * On 30 December 2026 the owner gave «مع ليل» two slots a week, Sunday and Wednesday at 20:00, so
 * the eight rebuilt episodes are reached in four weeks instead of eight. Both minutes were already
 * spoken for - Sunday's 20:00 was dua and Wednesday's was story - and the pair that costs least is
 * the one taken: dua and story each fall from five to four, and hadith, the scarcest of the three at
 * four, is untouched.
 *
 * Weekly totals, computed from this table by `weeklyGridCounts()` and asserted in the test:
 * quran 9, adhkar 7, kids 7, dua 4, story 4, hadith 4, layl 2. Thirty-seven.
 */
export const VIDEO_DAY_GRID: readonly GridSlot[] = [
  { minuteOfDay: 390, days: EVERY_DAY, family: "adhkar" }, // 06:30
  { minuteOfDay: 480, days: EVERY_DAY, family: "quran" }, // 08:00
  { minuteOfDay: 690, days: FRIDAY, family: "hadith" }, // 11:30, Friday only
  { minuteOfDay: 810, days: FRIDAY, family: "dua" }, // 13:30, Friday only
  { minuteOfDay: 960, days: EVERY_DAY, family: "kids" }, // 16:00
  { minuteOfDay: 1080, days: SUN_TO_TUE, family: "hadith" }, // 18:00
  { minuteOfDay: 1080, days: WED_THU_SAT, family: "story" }, // 18:00
  { minuteOfDay: 1080, days: FRIDAY, family: "dua" }, // 18:00
  { minuteOfDay: 1200, days: SUNDAY, family: "layl" }, // 20:00 - the series' first slot
  { minuteOfDay: 1200, days: MON_TUE, family: "dua" }, // 20:00
  { minuteOfDay: 1200, days: WEDNESDAY, family: "layl" }, // 20:00 - the series' second slot
  { minuteOfDay: 1200, days: THURSDAY, family: "story" }, // 20:00
  { minuteOfDay: 1200, days: FRIDAY, family: "quran" }, // 20:00
  { minuteOfDay: 1200, days: SATURDAY, family: "quran" }, // 20:00
];

/**
 * The family that publishes at this minute on this weekday, or null.
 *
 * Null is an answer, not a failure: a minute the grid does not name is a slot the owner added that the
 * grid has not caught up with, and the caller says so rather than inventing a family. A wrong family
 * publishes the wrong content silently; a null is a line in the log.
 */
export function familyForMinute(minuteOfDay: number, weekday: number): GridFamily | null {
  const minute = Math.round(Number(minuteOfDay));
  if (!Number.isFinite(minute)) return null;
  const day = ((Math.round(Number(weekday)) % 7) + 7) % 7;
  for (const slot of VIDEO_DAY_GRID) {
    if (slot.minuteOfDay !== minute) continue;
    if (!slot.days.includes(day as Weekday)) continue;
    return slot.family;
  }
  return null;
}

/** The grid's own answer for one weekday, in publish order. */
export function gridForWeekday(weekday: number): Array<{ minuteOfDay: number; family: GridFamily }> {
  const day = ((Math.round(Number(weekday)) % 7) + 7) % 7;
  return VIDEO_DAY_GRID
    .filter((slot) => slot.days.includes(day as Weekday))
    .map((slot) => ({ minuteOfDay: slot.minuteOfDay, family: slot.family }))
    .sort((left, right) => left.minuteOfDay - right.minuteOfDay);
}

/**
 * The families one weekday publishes, in publish order, as the mode numbers the worker and the studio
 * tables already speak. A day's plan, not a list of positions: the caller reads the day it is seeding.
 */
export function gridModesForWeekday(weekday: number): number[] {
  return gridForWeekday(weekday).map((slot) => modeForFamily(slot.family));
}

/** The minutes one weekday publishes at, in order. The same list the modes above line up with. */
export function gridMinutesForWeekday(weekday: number): number[] {
  return gridForWeekday(weekday).map((slot) => slot.minuteOfDay);
}

/** How many films of each family a full week owes. The number the mix is measured against. */
export function weeklyGridCounts(): Record<GridFamily, number> {
  const counts = Object.fromEntries(GRID_FAMILIES.map((family) => [family, 0])) as Record<GridFamily, number>;
  for (let weekday = 0; weekday < 7; weekday += 1) {
    for (const slot of gridForWeekday(weekday)) counts[slot.family] += 1;
  }
  return counts;
}

/**
 * The mode number the worker and the studio tables already speak, for a family.
 *
 * The mapping is the one `PROGRAMME_MODE_TYPES` has always used; it lives here so the grid can name a
 * family and the worker can still switch on a number. Kids is mode 5, which has no `studio_types` row -
 * a type row is what the types screen edits, and kids is an audience rather than an editor's type.
 */
export function modeForFamily(family: GridFamily): number {
  switch (family) {
    case "quran": return 0;
    case "hadith": return 1;
    case "dua": return 2;
    case "adhkar": return 3;
    case "story": return 4;
    case "kids": return 5;
    // «مع ليل» is a serial, not a render mode: a layl slot is handed to the episode seeder before a
    // mode is read, so this number exists only so the grid can name the family it holds.
    case "layl": return 6;
  }
}

/** The family a mode number makes, or null for a mode outside the grid. */
export function familyForMode(mode: number): GridFamily | null {
  const found = GRID_FAMILIES.find((family) => modeForFamily(family) === mode);
  return found ?? null;
}

/**
 * The families a slot may fall back to, in the order they are tried. Every family, not two.
 *
 * The order starts at the family after the slot's own and wraps, so the last family tried is the one just
 * before it in the grid. That is deliberate: the old chain was `[0, 3]`, which made Quran the automatic
 * answer for every shortage, and a channel whose answer to every gap is more Quran is not a mix. Starting
 * next door spreads the substitutes across the families the week is actually short of.
 */
export function fallbackFamilyOrder(intended: GridFamily | null): GridFamily[] {
  // A serial episode is not a substitute for anything. «مع ليل» advances one episode at a time in
  // order, so a slot that cannot fill must never be filled with episode three out of turn - it is
  // left empty and named instead.
  const substitutable: GridFamily[] = GRID_FAMILIES.filter((family) => family !== "layl");
  if (intended === null || !substitutable.includes(intended)) return substitutable;
  const index = substitutable.indexOf(intended);
  return [...substitutable.slice(index + 1), ...substitutable.slice(0, index)];
}

export type FamilyMixRow = {
  family: GridFamily;
  /** How many films the grid owes for a full week. */
  grid: number;
  /** How many of that family actually published in the week being measured. */
  published: number;
};

/**
 * The week's published count per family, against the grid.
 *
 * The rows are the generation requests the caller already holds; nothing here reads a database. A row
 * counts when its category names the family and its status is `completed`, which is the state a film
 * reaches after QA and before the publisher picks it up. The caller decides the week; this decides the
 * arithmetic, so the screen and the report cannot disagree about what "on the grid" means.
 */
export function familyMixForWeek(
  rows: ReadonlyArray<{ category?: string | null; status?: string | null; createdAt?: string | null }>,
  weekStartIso: string,
): FamilyMixRow[] {
  const start = Date.parse(weekStartIso);
  const counts = Object.fromEntries(GRID_FAMILIES.map((family) => [family, 0])) as Record<GridFamily, number>;
  for (const row of rows) {
    const category = String(row.category ?? "").trim().toLowerCase();
    if (!(GRID_FAMILIES as readonly string[]).includes(category)) continue;
    if (String(row.status ?? "").trim().toLowerCase() !== "completed") continue;
    const created = Date.parse(String(row.createdAt ?? ""));
    if (!Number.isFinite(start) || !Number.isFinite(created) || created < start) continue;
    counts[category as GridFamily] += 1;
  }
  const grid = weeklyGridCounts();
  return GRID_FAMILIES.map((family) => ({ family, grid: grid[family], published: counts[family] }));
}
