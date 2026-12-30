import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { stripComments } from "../lib/source-code.mjs";
import {
  GRID_FAMILIES,
  VIDEO_DAY_GRID,
  fallbackFamilyOrder,
  familyForMinute,
  familyForMode,
  familyMixForWeek,
  gridForWeekday,
  gridMinutesForWeekday,
  gridModesForWeekday,
  modeForFamily,
  weeklyGridCounts,
} from "../../src/features/videos/services/video-day-grid";

// One table, every reader.
//
// The scheduler and the worker each held their own minute-to-family mapping and the two disagreed: the
// scheduler indexed the modes by a slot's position in the list sorted by minute (06:30 quran, 08:00 hadith),
// the worker by a slot's position in its own array that listed 08:00 first (08:00 quran, 06:30 hadith). So
// every minute was two families depending on which side asked, and no mix could be designed.
//
// These are three kinds of assertion. The pure ones say what the grid answers. The source ones say that every
// reader asks it. The last one is a walk over the whole codebase, because the defect is a shape of code -
// a mode array indexed by position - and the only assertion that closes that class is one that fails when
// the shape comes back anywhere.

// ---- what the grid says ------------------------------------------------------------------------

assert.equal(VIDEO_DAY_GRID.length, 14, "fourteen rows: the daily times, Friday's two, and the weekday-specific families, with 20:00 now split four ways because Sunday and Wednesday make «مع ليل»");

const counts = weeklyGridCounts();
assert.deepEqual(counts, { quran: 9, hadith: 4, dua: 4, adhkar: 7, story: 4, kids: 7, layl: 2 }, "the week's mix");
const total = GRID_FAMILIES.reduce((sum, family) => sum + counts[family], 0);
assert.equal(total, 37, "five publish times a day plus Friday's two, and the mix has to add up to them");

for (let weekday = 0; weekday < 7; weekday += 1) {
  const day = gridForWeekday(weekday);
  const friday = weekday === 5;
  assert.equal(day.length, friday ? 7 : 5, `weekday ${weekday} must have ${friday ? 7 : 5} publish times`);
  assert.deepEqual(
    day.map((slot) => slot.minuteOfDay),
    friday ? [390, 480, 690, 810, 960, 1080, 1200] : [390, 480, 960, 1080, 1200],
    `weekday ${weekday} publishes at the grid's times, in order`,
  );
  assert.deepEqual(gridMinutesForWeekday(weekday), day.map((slot) => slot.minuteOfDay), "the minutes line up with the day");
  assert.deepEqual(
    gridModesForWeekday(weekday),
    day.map((slot) => modeForFamily(slot.family)),
    "the modes line up with the minutes: one list, one order",
  );
}

// The answers that used to differ between the two readers. Every one of these is a minute that was two
// different families on 30 December 2026.
assert.equal(familyForMinute(390, 1), "adhkar", "06:30 is adhkar");
assert.equal(familyForMinute(480, 1), "quran", "08:00 is quran");
assert.equal(familyForMinute(960, 1), "kids", "16:00 is the kids slot");
assert.equal(familyForMinute(1080, 1), "hadith", "18:00 on Monday is hadith");
assert.equal(familyForMinute(1080, 3), "story", "18:00 on Wednesday is story");
assert.equal(familyForMinute(1080, 5), "dua", "18:00 on Friday is dua");
assert.equal(familyForMinute(1200, 1), "dua", "20:00 on Monday is dua");
assert.equal(familyForMinute(1200, 3), "layl", "20:00 on Wednesday is «مع ليل»");
assert.equal(familyForMinute(1200, 0), "layl", "20:00 on Sunday is «مع ليل»");
assert.equal(familyForMinute(1200, 1), "dua", "20:00 on Monday is still dua");
assert.equal(familyForMinute(1200, 4), "story", "20:00 on Thursday is still story");
assert.equal(familyForMinute(1200, 5), "quran", "20:00 on Friday is quran");
assert.equal(familyForMinute(1200, 6), "quran", "20:00 on Saturday is quran");
assert.equal(familyForMinute(1000, 1), null, "a minute the grid does not name is answered with null, not a guess");
assert.equal(familyForMinute(390, 9), "adhkar", "a weekday outside 0-6 wraps rather than throwing");

// Friday's two times published films before the grid named them, from an array inside the worker. They are
// rows now, and they are Friday's alone: another day at 11:30 is not a slot, it is an unanswerable minute.
assert.equal(familyForMinute(690, 5), "hadith", "Friday 11:30 makes hadith, the family the week is shortest of");
assert.equal(familyForMinute(810, 5), "dua", "Friday 13:30 makes dua, right after the prayer");
for (const weekday of [0, 1, 2, 3, 4, 6]) {
  assert.equal(familyForMinute(690, weekday), null, `11:30 is not a slot on weekday ${weekday}`);
  assert.equal(familyForMinute(810, weekday), null, `13:30 is not a slot on weekday ${weekday}`);
}

// Story and kids must be reachable from a slot at all. Before the 16:00 slot, kids was mode 5 with no
// minute, so no slot could ever dispatch it: the family existed and the schedule could not reach it.
for (const family of GRID_FAMILIES) {
  const reachable = VIDEO_DAY_GRID.some((slot) => slot.family === family);
  assert.ok(reachable, `${family} must be reachable from a slot`);
}
assert.ok(
  VIDEO_DAY_GRID.some((slot) => slot.family === "kids" && slot.days.length === 7),
  "kids publishes every day, not once a week",
);

// Mode numbers still line up with the studio types the worker switches on.
for (const family of GRID_FAMILIES) {
  assert.equal(familyForMode(modeForFamily(family)), family, `${family} survives a round trip through its mode`);
}

// A fallback is not Quran by default: the order starts next door to the slot's own family and reaches
// Quran last.
const fromHadith = fallbackFamilyOrder("hadith");
assert.deepEqual(fromHadith, ["dua", "adhkar", "story", "kids", "quran"], "a hadith slot tries its neighbours first");
assert.ok(!fallbackFamilyOrder("story").includes("layl"), "a serial episode is never a substitute for a slot");
assert.equal(fromHadith.at(-1), "quran", "Quran is the last resort, not the default");
assert.equal(fallbackFamilyOrder("quran").length, 5, "a quran slot may fall back to the other five that are substitutable");
assert.ok(!fallbackFamilyOrder("story").includes("story"), "a family never falls back to itself");

// ---- the mix, measured against the grid --------------------------------------------------------
const weekStart = "2026-12-23T00:00:00.000Z";
const mix = familyMixForWeek(
  [
    { category: "quran", status: "completed", createdAt: "2026-12-24T08:00:00.000Z" },
    { category: "quran", status: "completed", createdAt: "2026-12-25T08:00:00.000Z" },
    { category: "quran", status: "failed", createdAt: "2026-12-25T09:00:00.000Z" },
    { category: "quran", status: "completed", createdAt: "2026-12-01T08:00:00.000Z" },
    { category: "kids", status: "completed", createdAt: "2026-12-24T16:00:00.000Z" },
    { category: "other", status: "completed", createdAt: "2026-12-24T20:00:00.000Z" },
  ],
  weekStart,
);
const byFamily = Object.fromEntries(mix.map((row) => [row.family, row]));
assert.equal(byFamily.quran.published, 2, "completed inside the week only: not the failed row, not the older one");
assert.equal(byFamily.quran.grid, 9, "against the nine the grid owes");
assert.equal(byFamily.kids.published, 1);
assert.equal(byFamily.story.published, 0, "a family that published nothing shows as zero, not as missing");
assert.equal(mix.length, 7, "every family is a row, so a gap is visible");

// ---- every reader reads it ---------------------------------------------------------------------
const scheduler = stripComments(readFileSync("scripts/jobs/publish-slot-scheduler.ts", "utf8"));
const worker = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));
const fallback = stripComments(readFileSync("src/features/videos/services/slot-type-fallback.ts", "utf8"));
const panel = stripComments(readFileSync("src/features/admin/video-types/load-type-panel.ts", "utf8"));
const swapRoute = stripComments(readFileSync("src/app/api/admin/video/programme-day/route.ts", "utf8"));

assert.ok(scheduler.includes('from "../../src/features/videos/services/video-day-grid"'), "the scheduler must import the grid");
assert.ok(scheduler.includes("familyForMinute(slot.minute_of_day"), "the scheduler must ask the grid by the slot's own minute");
assert.ok(!scheduler.includes("programmeModeType(modes["), "the scheduler must not index a mode list by a slot's position");

assert.ok(worker.includes('from "../../src/features/videos/services/video-day-grid"'), "the worker must import the grid");
assert.ok(worker.includes("familyForMinute(dispatchedSlot.minuteOfDay"), "the dispatched path must ask the grid by the slot's minute");
// The autonomous run: the same table, read as a day rather than by position.
assert.ok(worker.includes("gridForWeekday(cairoWeekdayFor(now))"), "the autonomous run must take the day from the grid");
assert.ok(worker.includes("modeForFamily(gridDay[i].family)"), "the type at a position must be the grid's family at that position");
assert.ok(worker.includes("gridModesForWeekday(cairoWeekdayFor(now))"), "the owner's swapped day must be built on the grid's day");

assert.ok(fallback.includes("familyForMinute(input.minuteOfDay"), "the fallback module's minute question must be the grid's");
assert.ok(!fallback.includes("programmeMinutes.indexOf"), "the fallback module must not map a minute through a positional list");
assert.ok(fallback.includes("fallbackFamilyOrder"), "the fallback chain must come from the grid, not a list of two modes");

assert.ok(panel.includes("gridModesForWeekday(input.weekday)"), "the types screen must show the day the worker makes");
assert.ok(panel.includes("gridMinutesForWeekday(input.weekday)"), "and its minutes, from the same table");
assert.ok(swapRoute.includes("gridModesForWeekday(cairoWeekdayOf(day))"), "a day's swap must be applied to the grid's day");

// ---- the shape that caused this, anywhere in the codebase ---------------------------------------
// A mode array indexed by position is the defect, not a particular line: it is how a position became a
// family in the first place. Each pattern below was a real line on 30 December 2026.
const POSITIONAL_MODE_PATTERNS = [
  "ALL_TYPE_VIDEO_MODES[",
  "PROGRAM_PUBLISH_SLOTS[",
  "FRIDAY_PROGRAM_PUBLISH_SLOTS[",
  "programmeModeType(modes[",
  "modes[index]",
  "[0, 1, 2, 2][",
];

function walk(directory: string, found: string[] = []): string[] {
  for (const entry of readdirSync(directory)) {
    if (entry === "node_modules" || entry.startsWith(".")) continue;
    const path = join(directory, entry);
    const stats = statSync(path);
    if (stats.isDirectory()) walk(path, found);
    else if (/\.(ts|tsx)$/.test(entry)) found.push(path);
  }
  return found;
}

const offenders: string[] = [];
for (const path of [...walk("scripts"), ...walk("src")]) {
  // This file holds the patterns as data; it is the one place they are supposed to appear.
  if (path.endsWith("scripts/tests/video-day-grid.test.ts")) continue;
  const source = stripComments(readFileSync(path, "utf8"));
  for (const pattern of POSITIONAL_MODE_PATTERNS) {
    if (source.includes(pattern)) offenders.push(`${path}: ${pattern}`);
  }
}
assert.deepEqual(offenders, [], `no code may index a mode array by position; found:\n${offenders.join("\n")}`);
