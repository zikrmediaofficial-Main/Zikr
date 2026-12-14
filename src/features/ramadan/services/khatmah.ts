/**
 * The khatmah plan: thirty juz across the month, with the two things a real plan
 * needs and a checklist does not.
 *
 * Catch-up is computed, not stored. Every mark carries the juz it covers, so the
 * gap between what the calendar expects and what has been read is derived each
 * time the section opens. Miss three days and the plan knows; nothing has to be
 * reset, and no day can silently "pass".
 *
 * Everything here is pure except the two storage helpers at the bottom, so the
 * rules can be tested without a browser: scripts/tests/ramadan-khatmah.test.ts.
 */

export const KHATMAH_TOTAL_JUZ = 30;
/** Ramadan is 29 or 30 days; 30 is the planning default. */
export const RAMADAN_PLAN_DAYS = 30;
/** How many missed juz may be pushed into one day before the plan just says "behind". */
export const MAX_CATCH_UP_PER_DAY = 2;

const DAY_MS = 86_400_000;

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

export function addDays(isoDate: string, days: number): string {
  const base = Date.parse(`${isoDate}T00:00:00.000Z`);
  return new Date(base + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `fromIso` to `toIso`; negative when `toIso` is earlier. */
export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00.000Z`) - Date.parse(`${fromIso}T00:00:00.000Z`)) / DAY_MS);
}

/** The calendar date of an instant in the reader's own zone, not UTC. */
export function localIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export interface KhatmahState {
  version: 1;
  /** 1 Ramadan, the day the plan is anchored to. */
  startDate: string;
  totalJuz: number;
  /** Juz already read, ascending, unique, 1..totalJuz. */
  readJuz: number[];
  updatedAt: string;
}

export interface KhatmahDayPlan {
  /** 1-based day of the plan. */
  day: number;
  date: string;
  juz: number[];
}

export type KhatmahPhase = "before" | "during" | "after";

export interface KhatmahSummary {
  phase: KhatmahPhase;
  /** 1..totalDays while the plan is running, null outside it. */
  dayIndex: number | null;
  dayDate: string | null;
  juzDone: number;
  juzTotal: number;
  percent: number;
  /** Juz the plan says should be finished by the end of today. */
  expectedJuz: number;
  /** Juz owed from days that have passed. */
  behind: number;
  /** What today's own share is. */
  todayJuz: number[];
  /** Extra juz to read today to get back on the calendar, capped. */
  catchUpJuz: number[];
  nextJuz: number | null;
  finished: boolean;
}

export function createKhatmah(startDate: string, now: Date = new Date()): KhatmahState {
  return {
    version: 1,
    startDate,
    totalJuz: KHATMAH_TOTAL_JUZ,
    readJuz: [],
    updatedAt: now.toISOString(),
  };
}

/**
 * Read a stored state back without trusting it. A corrupt or half-written entry
 * returns null and the caller starts a fresh plan rather than rendering numbers
 * that mean nothing.
 */
export function normalizeKhatmahState(raw: unknown, fallbackStartDate: string): KhatmahState | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Partial<KhatmahState>;
  const startDate = isIsoDate(candidate.startDate) ? candidate.startDate : fallbackStartDate;
  if (!isIsoDate(startDate)) return null;
  const totalJuz =
    typeof candidate.totalJuz === "number" && Number.isInteger(candidate.totalJuz) && candidate.totalJuz > 0 && candidate.totalJuz <= KHATMAH_TOTAL_JUZ
      ? candidate.totalJuz
      : KHATMAH_TOTAL_JUZ;
  const read = Array.isArray(candidate.readJuz) ? candidate.readJuz : [];
  const readJuz = [...new Set(read.filter((value): value is number => Number.isInteger(value) && value >= 1 && value <= totalJuz))].sort(
    (a, b) => a - b,
  );
  return {
    version: 1,
    startDate,
    totalJuz,
    readJuz,
    updatedAt: typeof candidate.updatedAt === "string" ? candidate.updatedAt : new Date(0).toISOString(),
  };
}

/**
 * Spread the juz evenly over the days: day 1 takes the extra when the month is
 * short, so a 29-day Ramadan opens with two juz and ends level rather than
 * leaving three juz for the last night.
 */
export function buildPlan(
  startDate: string,
  totalDays: number = RAMADAN_PLAN_DAYS,
  totalJuz: number = KHATMAH_TOTAL_JUZ,
): KhatmahDayPlan[] {
  const days = Math.max(1, Math.trunc(totalDays));
  const juzCount = Math.max(1, Math.trunc(totalJuz));
  const plan: KhatmahDayPlan[] = Array.from({ length: days }, (_, index) => ({
    day: index + 1,
    date: addDays(startDate, index),
    juz: [],
  }));
  for (let juz = 1; juz <= juzCount; juz += 1) {
    const dayIndex = Math.min(days - 1, Math.floor(((juz - 1) * days) / juzCount));
    plan[dayIndex].juz.push(juz);
  }
  return plan;
}

export function planForDay(plan: KhatmahDayPlan[], day: number): KhatmahDayPlan | null {
  return plan.find((entry) => entry.day === day) ?? null;
}

export function summariseKhatmah(
  state: KhatmahState,
  todayIso: string,
  totalDays: number = RAMADAN_PLAN_DAYS,
): KhatmahSummary {
  const plan = buildPlan(state.startDate, totalDays, state.totalJuz);
  const offset = daysBetween(state.startDate, todayIso);
  const juzDone = state.readJuz.length;
  const juzTotal = state.totalJuz;
  const read = new Set(state.readJuz);

  let phase: KhatmahPhase;
  let dayIndex: number | null = null;
  if (offset < 0) phase = "before";
  else if (offset >= totalDays) phase = "after";
  else {
    phase = "during";
    dayIndex = offset + 1;
  }

  const expectedJuz =
    phase === "before" ? 0 : phase === "after" ? juzTotal : plan.slice(0, dayIndex ?? 0).reduce((sum, entry) => sum + entry.juz.length, 0);
  const behind = Math.max(0, expectedJuz - juzDone);
  const todayJuz = dayIndex === null ? [] : (planForDay(plan, dayIndex)?.juz ?? []);
  const todaySet = new Set(todayJuz);
  const catchUpJuz: number[] = [];
  if (behind > 0) {
    for (const entry of plan) {
      for (const juz of entry.juz) {
        if (catchUpJuz.length >= Math.min(behind, MAX_CATCH_UP_PER_DAY)) break;
        if (read.has(juz) || todaySet.has(juz)) continue;
        catchUpJuz.push(juz);
      }
      if (catchUpJuz.length >= Math.min(behind, MAX_CATCH_UP_PER_DAY)) break;
    }
  }
  const nextJuz = (() => {
    for (let juz = 1; juz <= juzTotal; juz += 1) {
      if (!read.has(juz)) return juz;
    }
    return null;
  })();

  return {
    phase,
    dayIndex,
    dayDate: dayIndex === null ? null : (planForDay(plan, dayIndex)?.date ?? null),
    juzDone,
    juzTotal,
    percent: juzTotal === 0 ? 0 : Math.round((juzDone / juzTotal) * 100),
    expectedJuz,
    behind,
    todayJuz,
    catchUpJuz,
    nextJuz,
    finished: juzDone >= juzTotal,
  };
}

export function setJuzRead(state: KhatmahState, juz: number, read: boolean, now: Date = new Date()): KhatmahState {
  if (!Number.isInteger(juz) || juz < 1 || juz > state.totalJuz) return state;
  const next = new Set(state.readJuz);
  if (read) next.add(juz);
  else next.delete(juz);
  return { ...state, readJuz: [...next].sort((a, b) => a - b), updatedAt: now.toISOString() };
}

/** Tick off everything the plan asks for today, catch-up included. */
export function markTodayComplete(state: KhatmahState, todayIso: string, totalDays: number = RAMADAN_PLAN_DAYS, now: Date = new Date()): KhatmahState {
  const summary = summariseKhatmah(state, todayIso, totalDays);
  const target = [...summary.todayJuz, ...summary.catchUpJuz];
  if (target.length === 0) return state;
  const next = new Set(state.readJuz);
  for (const juz of target) next.add(juz);
  return { ...state, readJuz: [...next].sort((a, b) => a - b), updatedAt: now.toISOString() };
}

export function khatmahStorageKey(startDate: string): string {
  return `zikr.ramadan.khatmah.v1:${startDate}`;
}

export function readStoredKhatmah(startDate: string, storage: Pick<Storage, "getItem"> | null | undefined): KhatmahState {
  if (!storage) return createKhatmah(startDate);
  try {
    const raw = storage.getItem(khatmahStorageKey(startDate));
    if (!raw) return createKhatmah(startDate);
    return normalizeKhatmahState(JSON.parse(raw), startDate) ?? createKhatmah(startDate);
  } catch {
    return createKhatmah(startDate);
  }
}

export function writeStoredKhatmah(state: KhatmahState, storage: Pick<Storage, "setItem"> | null | undefined): void {
  if (!storage) return;
  try {
    storage.setItem(khatmahStorageKey(state.startDate), JSON.stringify(state));
  } catch {
    // A full or blocked storage must not break the section; the plan still works in memory.
  }
}
