/**
 * The Ramadan reminder rules, without a phone.
 *
 * Run with: tsx scripts/tests/ramadan-notifications.test.ts
 */
import assert from "node:assert/strict";
import test from "node:test";

import {
  RAMADAN_NATIVE_ID_BASE,
  buildRamadanNotificationPlan,
  zonedDateTime,
} from "../../src/features/ramadan/services/ramadan-notification-plan";
import type { RamadanDayTimings } from "../../src/features/ramadan/services/day-timings";
import { ramadanNotificationOutcome } from "../../src/features/ramadan/services/ramadan-notifications";

const TIME_ZONE = "Africa/Cairo";
const TODAY = "2027-02-20";
const TOMORROW = "2027-02-21";

const today: RamadanDayTimings = {
  date: TODAY,
  imsak: "04:59",
  fajr: "05:09",
  sunrise: "06:34",
  maghrib: "17:56",
  lastSuhoor: "04:59",
  timeZone: TIME_ZONE,
};
const tomorrow: RamadanDayTimings = {
  ...today,
  date: TOMORROW,
  imsak: "04:58",
  fajr: "05:08",
  maghrib: "17:57",
};

function plan(nowIso: string, dayIndex: number | null, seasonDays = 29) {
  return buildRamadanNotificationPlan({
    now: new Date(nowIso),
    timeZone: TIME_ZONE,
    todayIso: TODAY,
    tomorrowIso: TOMORROW,
    dayIndex,
    seasonDays,
    timingsToday: today,
    timingsTomorrow: tomorrow,
  });
}

test("a wall-clock time in Cairo resolves to the right instant", () => {
  // Cairo is UTC+2 in February: 05:09 local is 03:09 UTC.
  assert.equal(zonedDateTime(TODAY, "05:09", TIME_ZONE)?.toISOString(), "2027-02-20T03:09:00.000Z");
  assert.equal(zonedDateTime(TODAY, "17:56", TIME_ZONE)?.toISOString(), "2027-02-20T15:56:00.000Z");
  assert.equal(zonedDateTime("not-a-date", "05:09", TIME_ZONE), null);
  assert.equal(zonedDateTime(TODAY, "nonsense", TIME_ZONE), null);
});

test("before dawn the plan carries imsak, iftar, the du'a and tomorrow's two times", () => {
  const entries = plan("2027-02-20T00:30:00Z", 3); // 02:30 Cairo
  const kinds = entries.map((entry) => entry.kind);
  assert.deepEqual(kinds, ["imsak", "iftar", "dua", "imsak-tomorrow", "iftar-tomorrow"]);
  assert.equal(entries[0].at.toISOString(), "2027-02-20T02:59:00.000Z");
  assert.equal(entries[1].at.toISOString(), "2027-02-20T15:56:00.000Z");
});

test("nothing that has already passed is scheduled", () => {
  const entries = plan("2027-02-20T17:30:00Z", 3); // 19:30 Cairo, after iftar and after the dua
  const kinds = entries.map((entry) => entry.kind);
  assert.equal(kinds.includes("imsak"), false);
  assert.equal(kinds.includes("iftar"), false);
  assert.equal(kinds.includes("dua"), false);
  assert.deepEqual(kinds, ["imsak-tomorrow", "iftar-tomorrow"]);
});

test("the du'a lands after iftar, not on it", () => {
  const entries = plan("2027-02-20T00:30:00Z", 3);
  const iftar = entries.find((entry) => entry.kind === "iftar");
  const dua = entries.find((entry) => entry.kind === "dua");
  assert.ok(iftar && dua);
  assert.equal(dua.at.getTime() - iftar.at.getTime(), 45 * 60_000);
  assert.match(dua.bodyAr, /ذهب الظمأ/);
});

test("the last ten nights get a night reminder, and the 27th says so", () => {
  const day23 = plan("2027-02-20T09:00:00Z", 23);
  const night = day23.find((entry) => entry.kind === "night");
  assert.ok(night);
  assert.equal(night.at.toISOString(), "2027-02-20T20:00:00.000Z"); // 22:00 Cairo
  assert.match(night.titleAr, /٢٣/);

  const day27 = plan("2027-02-20T09:00:00Z", 27);
  assert.match(day27.find((entry) => entry.kind === "night")?.titleAr ?? "", /السابع والعشرين/);
  assert.match(day27.find((entry) => entry.kind === "dua")?.bodyAr ?? "", /اللهم إنك عفو/);
});

test("outside Ramadan there is nothing to schedule", () => {
  assert.deepEqual(plan("2027-02-20T00:30:00Z", null), []);
});

test("a late-night open still schedules the night reminder, but not the iftar", () => {
  const entries = plan("2027-02-20T18:30:00Z", 25); // 20:30 Cairo
  const kinds = entries.map((entry) => entry.kind);
  assert.deepEqual(kinds, ["night", "imsak-tomorrow", "iftar-tomorrow"]);
});

test("every entry has its own slot inside the reserved id range", () => {
  const entries = plan("2027-02-20T00:30:00Z", 23);
  const ids = entries.map((entry) => entry.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) {
    assert.ok(id >= RAMADAN_NATIVE_ID_BASE && id < RAMADAN_NATIVE_ID_BASE + 6, `id ${id} outside the reserved slots`);
  }
});

test("missing timings are not turned into reminders", () => {
  const entries = buildRamadanNotificationPlan({
    now: new Date("2027-02-20T00:30:00Z"),
    timeZone: TIME_ZONE,
    todayIso: TODAY,
    tomorrowIso: TOMORROW,
    dayIndex: 3,
    seasonDays: 29,
    timingsToday: null,
    timingsTomorrow: null,
  });
  assert.deepEqual(entries, []);
});

// What the reader is told after the device answers. The rule: "on" only when every
// reminder the plan asked for is set, a partial result names both numbers, and zero
// is a failure rather than a quiet success.
test("a full schedule is the only thing that reads as on", () => {
  assert.deepEqual(ramadanNotificationOutcome(30, 30), { status: "on", scheduled: 30, planned: 30 });
});

test("three of thirty is partial and says both numbers", () => {
  assert.deepEqual(ramadanNotificationOutcome(3, 30), { status: "partial", scheduled: 3, planned: 30 });
});

test("zero scheduled is a failure, not an on with nothing behind it", () => {
  assert.deepEqual(ramadanNotificationOutcome(0, 30), { status: "failed", scheduled: 0, planned: 30 });
});

test("an empty plan is idle, never on", () => {
  assert.deepEqual(ramadanNotificationOutcome(0, 0), { status: "idle" });
  assert.deepEqual(ramadanNotificationOutcome(5, 0), { status: "idle" });
});

test("a count above the plan cannot claim more than the plan", () => {
  assert.deepEqual(ramadanNotificationOutcome(40, 30), { status: "on", scheduled: 30, planned: 30 });
});

test("a nonsense count is treated as zero set", () => {
  assert.deepEqual(ramadanNotificationOutcome(Number.NaN, 30), { status: "failed", scheduled: 0, planned: 30 });
  assert.deepEqual(ramadanNotificationOutcome(-2, 30), { status: "failed", scheduled: 0, planned: 30 });
});
