/**
 * The governorate table, offline.
 *
 * Calling all 27 cities against the prayer-times provider once proved the table was
 * right on the day it was written; this holds the shape it has to keep. No network.
 *
 * Run with: tsx scripts/tests/ramadan-governorates.test.ts
 */
import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_GOVERNORATE_ID,
  RAMADAN_GOVERNORATES,
  RAMADAN_REGION_LABELS,
  findGovernorate,
  requireGovernorate,
  type RamadanRegion,
} from "../../src/features/ramadan/data/governorates";
import { buildRamadanDayTimings } from "../../src/features/ramadan/services/day-timings";
import { parsePrayerTimeMinutes } from "../../src/features/prayer/services/prayer-times";
import type { PrayerTimesResponse } from "@/features/prayer/services/prayer-times";

const REGIONS: RamadanRegion[] = ["greater-cairo", "alexandria", "delta", "canal", "upper-egypt", "frontier"];

test("all 27 governorates are present, each with a city to ask for", () => {
  assert.equal(RAMADAN_GOVERNORATES.length, 27);
  for (const governorate of RAMADAN_GOVERNORATES) {
    assert.ok(governorate.id.trim().length > 0, `${governorate.nameEn}: empty id`);
    assert.ok(governorate.nameAr.trim().length > 0, `${governorate.id}: empty Arabic name`);
    assert.ok(governorate.nameEn.trim().length > 0, `${governorate.id}: empty English name`);
    assert.ok(governorate.prayerCity.trim().length > 0, `${governorate.id}: no prayer city`);
    assert.ok(REGIONS.includes(governorate.region), `${governorate.id}: unknown region ${governorate.region}`);
    assert.ok(
      governorate.stationId === null || governorate.stationId.trim().length > 0,
      `${governorate.id}: station id is neither null nor a name`,
    );
  }
});

test("no governorate id and no prayer city appears twice", () => {
  const ids = new Set<string>();
  const cities = new Set<string>();
  for (const governorate of RAMADAN_GOVERNORATES) {
    assert.ok(!ids.has(governorate.id), `duplicate id ${governorate.id}`);
    ids.add(governorate.id);
    assert.ok(!cities.has(governorate.prayerCity), `two governorates ask for ${governorate.prayerCity}`);
    cities.add(governorate.prayerCity);
  }
});

test("every region in the table has both of its labels", () => {
  for (const governorate of RAMADAN_GOVERNORATES) {
    const label = RAMADAN_REGION_LABELS[governorate.region];
    assert.ok(label, `no label for ${governorate.region}`);
    assert.ok(label.ar.trim().length > 0 && label.en.trim().length > 0, `half a label for ${governorate.region}`);
  }
});

test("the default governorate exists, and an unknown one fails instead of rendering nothing", () => {
  assert.ok(findGovernorate(DEFAULT_GOVERNORATE_ID), "the default governorate is not in the table");
  assert.equal(findGovernorate("nowhere"), null);
  assert.throws(() => requireGovernorate("nowhere"), /no governorate/);
  assert.throws(() => requireGovernorate(null), /no governorate/);
  assert.throws(() => requireGovernorate(""), /no governorate/);
  assert.equal(requireGovernorate("cairo").nameAr, "القاهرة");
});

test("the provider's times parse, and a payload missing one of them is refused", () => {
  const payload = {
    code: 200,
    status: "OK",
    data: {
      timings: { Imsak: "04:59", Fajr: "05:09", Sunrise: "06:34", Maghrib: "17:56" },
      meta: { timezone: "Africa/Cairo" },
      date: { gregorian: { date: "20-02-2027" } },
    },
  } as unknown as PrayerTimesResponse;

  const timings = buildRamadanDayTimings(payload);
  assert.ok(timings, "a complete payload was refused");

  for (const key of ["imsak", "fajr", "maghrib"] as const) {
    const minutes = parsePrayerTimeMinutes(timings[key]);
    assert.ok(minutes !== null, `${key} did not parse`);
    assert.ok(minutes >= 0 && minutes < 24 * 60, `${key} parsed outside a day: ${minutes}`);
  }

  const imsak = parsePrayerTimeMinutes(timings.imsak) as number;
  const fajr = parsePrayerTimeMinutes(timings.fajr) as number;
  const maghrib = parsePrayerTimeMinutes(timings.maghrib) as number;
  assert.ok(imsak <= fajr, "imsak is after fajr");
  assert.ok(fajr < maghrib, "fajr is not before maghrib");

  const withoutMaghrib = {
    code: 200,
    status: "OK",
    data: {
      timings: { Imsak: "04:59", Fajr: "05:09" },
      meta: { timezone: "Africa/Cairo" },
      date: { gregorian: { date: "20-02-2027" } },
    },
  } as unknown as PrayerTimesResponse;
  assert.equal(buildRamadanDayTimings(withoutMaghrib), null, "a payload without maghrib was accepted");
});
