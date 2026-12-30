import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import {
  GRID_FAMILIES,
  VIDEO_DAY_GRID,
  fallbackFamilyOrder,
  familyForMinute,
  familyForMode,
  familyMixForWeek,
  gridForWeekday,
  modeForFamily,
  weeklyGridCounts,
} from "../../src/features/videos/services/video-day-grid";

// One table, two readers.
//
// The scheduler and the worker each held their own minute-to-family mapping and the two disagreed: the
// scheduler indexed the modes by a slot's position in the list sorted by minute (06:30 quran, 08:00 hadith),
// the worker by a slot's position in its own array that listed 08:00 first (08:00 quran, 06:30 hadith). So
// every minute was two families depending on which side asked, and no mix could be designed.
//
// These are two kinds of assertion, and both are needed. The pure ones say what the grid answers. The source
// ones say that both readers ask it, because a shared table that one side ignores is the same defect with a
// nicer file name.

// ---- what the grid says ------------------------------------------------------------------------

assert.equal(VIDEO_DAY_GRID.length, 10, "ten rows: three daily, seven that vary by weekday");

const counts = weeklyGridCounts();
assert.deepEqual(counts, { quran: 9, hadith: 3, dua: 4, adhkar: 7, story: 5, kids: 7 }, "the week's mix");
const total = GRID_FAMILIES.reduce((sum, family) => sum + counts[family], 0);
assert.equal(total, 35, "five publish times a day, seven days, and the mix has to add up to them");

for (let weekday = 0; weekday < 7; weekday += 1) {
  const day = gridForWeekday(weekday);
  assert.equal(day.length, 5, `weekday ${weekday} must have five publish times`);
  assert.deepEqual(
    day.map((slot) => slot.minuteOfDay),
    [390, 480, 960, 1080, 1200],
    `weekday ${weekday} publishes at 06:30, 08:00, 16:00, 18:00 and 20:00`,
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
assert.equal(familyForMinute(1200, 3), "story", "20:00 on Wednesday is story");
assert.equal(familyForMinute(1200, 5), "quran", "20:00 on Friday is quran");
assert.equal(familyForMinute(1200, 6), "quran", "20:00 on Saturday is quran");
assert.equal(familyForMinute(1000, 1), null, "a minute the grid does not name is answered with null, not a guess");
assert.equal(familyForMinute(390, 9), "adhkar", "a weekday outside 0-6 wraps rather than throwing");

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
assert.equal(fromHadith.at(-1), "quran", "Quran is the last resort, not the default");
assert.equal(fallbackFamilyOrder("quran").length, 5, "a quran slot may fall back to the other five");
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
assert.equal(mix.length, 6, "every family is a row, so a gap is visible");

// ---- both readers read it ----------------------------------------------------------------------
const scheduler = stripComments(readFileSync("scripts/jobs/publish-slot-scheduler.ts", "utf8"));
const worker = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));
const fallback = stripComments(readFileSync("src/features/videos/services/slot-type-fallback.ts", "utf8"));

assert.ok(
  scheduler.includes('from "../../src/features/videos/services/video-day-grid"'),
  "the scheduler must import the grid",
);
assert.ok(
  scheduler.includes("familyForMinute(slot.minute_of_day"),
  "the scheduler must ask the grid by the slot's own minute",
);
assert.ok(
  !scheduler.includes("programmeModeType(modes["),
  "the scheduler must not index a mode list by a slot's position: that is the mapping the grid replaced",
);

assert.ok(
  worker.includes('from "../../src/features/videos/services/video-day-grid"'),
  "the worker must import the grid",
);
assert.ok(
  worker.includes("familyForMinute(dispatchedSlot.minuteOfDay"),
  "the worker must ask the grid by the dispatched slot's minute",
);
assert.ok(
  !worker.includes("modes: fridayProgramEnabled ? ([0, 1, 2, 2] as const)"),
  "the worker must not pass its own mode array as the mapping",
);

assert.ok(
  fallback.includes("familyForMinute(input.minuteOfDay"),
  "the fallback module's minute question must be the grid's",
);
assert.ok(
  !fallback.includes("programmeMinutes.indexOf"),
  "the fallback module must not map a minute through a positional list",
);
assert.ok(
  fallback.includes("fallbackFamilyOrder"),
  "the fallback chain must come from the grid, not a list of two modes",
);
