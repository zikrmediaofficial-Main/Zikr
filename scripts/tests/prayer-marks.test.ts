import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  PRAYER_KEYS,
  computeStreak,
  dayKey,
  mergeMarksStates,
  normalizeMarksState,
  recentDayKeys,
  shiftDay,
  togglePrayerMark,
  type PrayerMarksState,
} from "../../src/features/prayer/services/prayer-marks";

// ── streak arithmetic ───────────────────────────────────────────────────────────────────────
const threeDays: PrayerMarksState = {
  "2026-12-08": ["fajr"],
  "2026-12-09": ["fajr", "isha"],
  "2026-12-10": ["dhuhr"],
};
assert.equal(computeStreak(threeDays, "2026-12-10"), 3, "three consecutive marked days count as three");

// Opening the tracker in the morning, before today's first mark, must not read as a lost run.
const throughYesterday: PrayerMarksState = { "2026-12-08": ["fajr"], "2026-12-09": ["asr"] };
assert.equal(computeStreak(throughYesterday, "2026-12-10"), 2, "an unmarked today counts the run up to yesterday");

// A gap ends the run at the gap. It does not reset anything older than the gap either.
const withGap: PrayerMarksState = {
  "2026-12-01": ["fajr"],
  "2026-12-02": ["fajr"],
  "2026-12-03": ["fajr"],
  "2026-12-09": ["fajr"],
  "2026-12-10": ["fajr"],
};
assert.equal(computeStreak(withGap, "2026-12-10"), 2, "a missed day ends the run at that day");

assert.equal(computeStreak({}, "2026-12-10"), 0, "nothing marked is a zero run, not an error");

// Month boundary: 30 November -> 1 December must be consecutive.
assert.equal(shiftDay("2026-11-30", 1), "2026-12-01", "month rollover");
assert.equal(shiftDay("2027-01-01", -1), "2026-12-31", "year rollover");
const acrossMonth: PrayerMarksState = { "2026-11-29": ["fajr"], "2026-11-30": ["fajr"], "2026-12-01": ["fajr"] };
assert.equal(computeStreak(acrossMonth, "2026-12-01"), 3, "a run crosses a month boundary");

// Leap day: 2028 is a leap year, so 28 -> 29 February is one day.
assert.equal(shiftDay("2028-02-28", 1), "2028-02-29", "leap day");
const acrossLeap: PrayerMarksState = { "2028-02-28": ["fajr"], "2028-02-29": ["fajr"], "2028-03-01": ["fajr"] };
assert.equal(computeStreak(acrossLeap, "2028-03-01"), 3, "a run crosses a leap day");

// ── marks are a set, so a replay cannot double-count ───────────────────────────────────────
const once = togglePrayerMark({}, "2026-12-10", "fajr");
assert.deepEqual(once["2026-12-10"], ["fajr"]);
const twice = togglePrayerMark(once, "2026-12-10", "fajr");
assert.equal(twice["2026-12-10"], undefined, "a second tap unmarks instead of stacking");

const ordered = togglePrayerMark(togglePrayerMark({}, "2026-12-10", "isha"), "2026-12-10", "fajr");
assert.deepEqual(ordered["2026-12-10"], ["fajr", "isha"], "marks are stored in prayer order, not tap order");

const merged = mergeMarksStates({ "2026-12-10": ["fajr"] }, { "2026-12-10": ["fajr", "isha"] });
assert.deepEqual(merged["2026-12-10"], ["fajr", "isha"], "merging the same mark twice keeps one copy");
assert.equal(merged["2026-12-10"].length, 2, "a replay cannot inflate the day");

// ── storage that came back damaged degrades to empty instead of throwing ──────────────────
assert.deepEqual(normalizeMarksState(null), {});
assert.deepEqual(normalizeMarksState("nope"), {});
assert.deepEqual(normalizeMarksState({ "not-a-day": ["fajr"], "2026-12-10": ["fajr", "nope"] }), {
  "2026-12-10": ["fajr"],
});
assert.deepEqual(normalizeMarksState({ "2026-12-10": [] }), {}, "a day with no marks is not stored");

// ── day keys and the week strip ───────────────────────────────────────────────────────────
assert.equal(dayKey(new Date("2026-12-09T22:30:00Z"), "Africa/Cairo"), "2026-12-10", "the day is the user's own day");
assert.equal(dayKey(new Date("2026-12-09T22:30:00Z"), "UTC"), "2026-12-09");
assert.deepEqual(recentDayKeys("2026-12-10", 3), ["2026-12-10", "2026-12-09", "2026-12-08"]);

// ── copy and privacy contracts ────────────────────────────────────────────────────────────
const component = readFileSync("src/features/prayer/components/prayer-tracker.tsx", "utf8");
for (const banned of ["مقصر", "تقصير", "فوّتت", "فاتتك", "خسرت", "التزامك ضعيف", "You missed", "guilt", "shame"]) {
  assert.ok(
    !component.includes(banned),
    `the tracker copy must not use guilt language: ${banned}`,
  );
}
assert.ok(
  !/from "@\/lib\/supabase/.test(component) && !/from "@\/lib\/supabase/.test(
    readFileSync("src/features/prayer/hooks/use-prayer-marks.ts", "utf8"),
  ),
  "prayer marks stay on the device: no Supabase client in the tracker",
);
assert.ok(
  !component.includes("arabicDigits(0)") && PRAYER_KEYS.length === 5,
  "the tracker marks the five daily prayers",
);

console.log("Prayer marks and tracker contracts passed.");
