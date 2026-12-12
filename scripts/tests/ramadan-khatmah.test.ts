/**
 * The khatmah rules, without a browser.
 *
 * Run with: tsx scripts/tests/ramadan-khatmah.test.ts
 */
import assert from "node:assert/strict";
import test from "node:test";

import {
  KHATMAH_TOTAL_JUZ,
  MAX_CATCH_UP_PER_DAY,
  addDays,
  buildPlan,
  createKhatmah,
  daysBetween,
  markTodayComplete,
  normalizeKhatmahState,
  setJuzRead,
  summariseKhatmah,
} from "../../src/features/ramadan/services/khatmah";
import { lastTenNights, ramadanSeason, umalquraRamadanStart } from "../../src/features/ramadan/services/ramadan-season";
import { buildRamadanDayTimings, nextRamadanEvent } from "../../src/features/ramadan/services/day-timings";
import type { PrayerTimesResponse } from "../../src/features/prayer/services/prayer-times";

const START = "2027-02-18";

test("the plan spreads thirty juz over thirty days, one each", () => {
  const plan = buildPlan(START, 30, 30);
  assert.equal(plan.length, 30);
  assert.deepEqual(plan[0].juz, [1]);
  assert.deepEqual(plan[29].juz, [30]);
  assert.equal(plan.reduce((sum, day) => sum + day.juz.length, 0), KHATMAH_TOTAL_JUZ);
  assert.equal(plan[1].date, addDays(START, 1));
});

test("a 29-day month opens with two juz and still covers all thirty", () => {
  const plan = buildPlan(START, 29, 30);
  assert.equal(plan.length, 29);
  assert.deepEqual(plan[0].juz, [1, 2]);
  const flat = plan.flatMap((day) => day.juz);
  assert.equal(flat.length, 30);
  assert.deepEqual([...flat].sort((a, b) => a - b), Array.from({ length: 30 }, (_, index) => index + 1));
});

test("nothing is expected before the month starts", () => {
  const state = createKhatmah(START);
  const summary = summariseKhatmah(state, addDays(START, -3), 30);
  assert.equal(summary.phase, "before");
  assert.equal(summary.dayIndex, null);
  assert.equal(summary.expectedJuz, 0);
  assert.equal(summary.behind, 0);
  assert.deepEqual(summary.todayJuz, []);
});

test("the first day expects one juz and asks for juz one", () => {
  const state = createKhatmah(START);
  const summary = summariseKhatmah(state, START, 30);
  assert.equal(summary.phase, "during");
  assert.equal(summary.dayIndex, 1);
  assert.equal(summary.expectedJuz, 1);
  assert.deepEqual(summary.todayJuz, [1]);
  assert.equal(summary.nextJuz, 1);
});

test("a missed day turns into catch-up instead of disappearing", () => {
  // Read juz 1 on day one, then nothing for two days.
  let state = createKhatmah(START);
  state = setJuzRead(state, 1, true);
  const summary = summariseKhatmah(state, addDays(START, 2), 30);
  assert.equal(summary.dayIndex, 3);
  assert.equal(summary.expectedJuz, 3);
  assert.equal(summary.behind, 2);
  assert.deepEqual(summary.todayJuz, [3]);
  assert.deepEqual(summary.catchUpJuz, [2, 4]);
});

test("catch-up never grows past the daily cap", () => {
  let state = createKhatmah(START);
  state = setJuzRead(state, 1, true);
  const summary = summariseKhatmah(state, addDays(START, 9), 30);
  assert.equal(summary.behind, 9);
  assert.equal(summary.catchUpJuz.length, MAX_CATCH_UP_PER_DAY);
});

test("marking today complete reads the planned juz and the catch-up", () => {
  let state = createKhatmah(START);
  state = setJuzRead(state, 1, true);
  const today = addDays(START, 2);
  state = markTodayComplete(state, today, 30);
  const summary = summariseKhatmah(state, today, 30);
  assert.deepEqual(state.readJuz, [1, 2, 3, 4]);
  assert.equal(summary.behind, 0);
  assert.equal(summary.juzDone, 4);
});

test("the same juz cannot be counted twice", () => {
  let state = createKhatmah(START);
  state = setJuzRead(state, 5, true);
  state = setJuzRead(state, 5, true);
  assert.deepEqual(state.readJuz, [5]);
  state = setJuzRead(state, 5, false);
  assert.deepEqual(state.readJuz, []);
});

test("juz outside the mushaf are ignored rather than stored", () => {
  const state = createKhatmah(START);
  assert.deepEqual(setJuzRead(state, 0, true).readJuz, []);
  assert.deepEqual(setJuzRead(state, 31, true).readJuz, []);
});

test("a finished khatmah reads as finished", () => {
  let state = createKhatmah(START);
  for (let juz = 1; juz <= 30; juz += 1) state = setJuzRead(state, juz, true);
  const summary = summariseKhatmah(state, addDays(START, 5), 30);
  assert.equal(summary.finished, true);
  assert.equal(summary.percent, 100);
  assert.equal(summary.nextJuz, null);
  assert.equal(summary.behind, 0);
});

test("the month ending still reports what was read", () => {
  let state = createKhatmah(START);
  state = setJuzRead(state, 1, true);
  const summary = summariseKhatmah(state, addDays(START, 40), 30);
  assert.equal(summary.phase, "after");
  assert.equal(summary.dayIndex, null);
  assert.equal(summary.juzDone, 1);
  assert.equal(summary.expectedJuz, 30);
});

test("a corrupt stored state is refused, not half-read", () => {
  assert.equal(normalizeKhatmahState("nonsense", START), null);
  assert.equal(normalizeKhatmahState({ readJuz: "1,2" }, "not-a-date"), null);
  const recovered = normalizeKhatmahState({ readJuz: [3, 3, 99, -1, "7"], totalJuz: 30 }, START);
  assert.deepEqual(recovered?.readJuz, [3]);
  assert.equal(recovered?.startDate, START);
});

test("date maths crosses month boundaries", () => {
  assert.equal(addDays("2027-02-28", 1), "2027-03-01");
  assert.equal(daysBetween("2027-02-18", "2027-03-20"), 30);
  assert.equal(daysBetween("2027-03-20", "2027-02-18"), -30);
});

test("the Umm al-Qura fallback lands on 1 Ramadan and lasts 29 or 30 days", () => {
  const start = umalquraRamadanStart("2026-12-12");
  assert.match(start, /^\d{4}-\d{2}-\d{2}$/);
  const season = ramadanSeason("2026-12-12");
  assert.equal(season.startDate, start);
  assert.equal(season.source, "umalqura");
  assert.ok(season.days === 29 || season.days === 30, `unexpected month length ${season.days}`);
  // The catalogue wins when it has a date.
  const fromCatalogue = ramadanSeason("2026-12-12", "2027-02-18");
  assert.equal(fromCatalogue.source, "catalogue");
  assert.equal(fromCatalogue.startDate, "2027-02-18");
});

test("the last ten nights are the 21st to the 30th, odd ones marked", () => {
  const nights = lastTenNights(START, 30);
  assert.equal(nights.length, 10);
  assert.equal(nights[0].night, 21);
  assert.equal(nights[0].odd, true);
  assert.equal(nights.find((night) => night.night === 27)?.mostLikely, true);
  assert.equal(nights.filter((night) => night.odd).length, 5);
  assert.equal(nights[0].date, addDays(START, 20));
});

function prayerPayload(imsak: string, fajr: string, maghrib: string, date = "18-02-2027"): PrayerTimesResponse {
  return {
    code: 200,
    status: "OK",
    data: {
      timings: { Fajr: fajr, Sunrise: "06:10", Dhuhr: "12:05", Asr: "15:05", Sunset: maghrib, Maghrib: maghrib, Isha: "18:35", Imsak: imsak, Midnight: "00:05" },
      date: {
        readable: date,
        timestamp: "0",
        gregorian: { date, format: "DD-MM-YYYY", day: "18", weekday: { en: "Thursday", ar: "الخميس" }, month: { number: 2, en: "February", ar: "فبراير" }, year: "2027" },
        hijri: { date: "01-09-1448", format: "DD-MM-YYYY", day: "01", weekday: { en: "Thursday", ar: "الخميس" }, month: { number: 9, en: "Ramadan", ar: "رمضان" }, year: "1448", designation: { abbreviated: "AH", expanded: "Anno Hegirae" } },
      },
      meta: { latitude: 30.04, longitude: 31.23, timezone: "Africa/Cairo", method: { id: 4, name: "Umm Al-Qura", params: {} }, latitudeAdjustmentMethod: "ANGLE_BASED", midnightMethod: "STANDARD", school: "Shafi", offset: {} },
    },
  };
}

test("the countdown targets imsak before dawn and iftar after it", () => {
  const today = buildRamadanDayTimings(prayerPayload("04:59", "05:09", "17:56"));
  const tomorrow = buildRamadanDayTimings(prayerPayload("04:58", "05:08", "17:57"));
  assert.ok(today);
  assert.ok(tomorrow);

  const beforeDawn = nextRamadanEvent(new Date("2027-02-18T02:00:00Z"), today, tomorrow); // 04:00 Cairo
  assert.equal(beforeDawn?.key, "suhoor");
  assert.equal(beforeDawn?.minutesLeft, 59);

  const midday = nextRamadanEvent(new Date("2027-02-18T10:00:00Z"), today, tomorrow); // 12:00 Cairo
  assert.equal(midday?.key, "iftar");
  assert.equal(midday?.minutesLeft, 356);

  const evening = nextRamadanEvent(new Date("2027-02-18T17:00:00Z"), today, tomorrow); // 19:00 Cairo
  assert.equal(evening?.key, "suhoor");
  assert.equal(evening?.tomorrow, true);
});

test("after iftar with no tomorrow payload the countdown refuses to guess", () => {
  const today = buildRamadanDayTimings(prayerPayload("04:59", "05:09", "17:56"));
  const evening = nextRamadanEvent(new Date("2027-02-18T17:00:00Z"), today, null);
  assert.equal(evening, null);
});

test("a payload without timings is not turned into a day", () => {
  assert.equal(buildRamadanDayTimings(null), null);
  assert.equal(buildRamadanDayTimings({ code: 500, status: "err", data: {} } as unknown as PrayerTimesResponse), null);
});
