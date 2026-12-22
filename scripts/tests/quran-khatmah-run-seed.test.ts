/**
 * The seeded run plan must be the grouping rule, not a list that happens to look like it.
 *
 * The migration carries 106 rows because a migration is SQL and the rule is TypeScript. That is a second copy
 * of the same decision, and a second copy without a test is a copy that drifts - the failure this week has
 * been the same shape four times: a number declared in one place and enforced in another, with nothing
 * comparing them. So this reads the migration's own VALUES list and compares it, row for row, with what the
 * function produces from the bundled manifest. Add a recording, or change the floor, and this fails until the
 * migration is regenerated.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { stripSqlComments } from "../lib/source-code.mjs";
import { BUNDLED_QURAN_AUDIO } from "../../src/features/videos/services/bundled-quran-audio";
import { planKhatmahSurahRuns } from "../../src/features/videos/services/quran-khatmah-runs";
import {
  QURAN_FILM_TAIL_HOLD_SECONDS,
  QURAN_MIN_NARRATION_SECONDS,
} from "../../src/features/videos/services/quran-verse-span";

// Stripped, because a guard that reads the raw file can be satisfied by writing a `--` comment about the
// statement instead of writing the statement. The rows have to be real INSERTed rows.
const sql = stripSqlComments(readFileSync("supabase/migrations/20261222140000_quran_khatmah_run_plan.sql", "utf8"));

type SeededRow = { position: number; surahId: number; surahCount: number; status: string; reason: string | null };

/** The rows between `VALUES` and the closing paren, as the migration writes them. */
function seededRows(): SeededRow[] {
  const start = sql.indexOf("VALUES");
  const end = sql.indexOf(")\nINSERT INTO public.quran_khatmah_units");
  assert.ok(start >= 0 && end > start, "the migration must seed its rows in one VALUES list");
  const block = sql.slice(start, end);
  return [...block.matchAll(/\((\d+),\s*(\d+),\s*(\d+),\s*'([a-z_]+)',\s*(null|'([^']*)')\)/g)].map((m) => ({
    position: Number(m[1]),
    surahId: Number(m[2]),
    surahCount: Number(m[3]),
    status: m[4],
    reason: m[5] === "null" ? null : (m[6] ?? null),
  }));
}

const bundledSeconds = new Map(BUNDLED_QURAN_AUDIO.map((entry) => [entry.surahId, entry.durationSeconds]));
const allSurahs = Array.from({ length: 114 }, (_, index) => index + 1);

test("the migration seeds one row per unit the rule produces, in order", () => {
  const expected = planKhatmahSurahRuns({
    surahIds: allSurahs,
    durationSecondsOf: (surahId) => bundledSeconds.get(surahId) ?? null,
    floorSeconds: QURAN_MIN_NARRATION_SECONDS,
    tailHoldSeconds: QURAN_FILM_TAIL_HOLD_SECONDS,
  });
  const rows = seededRows();
  assert.equal(rows.length, expected.length, "the seed and the rule must agree on how many units exist");
  expected.forEach((run, index) => {
    const row = rows[index];
    assert.equal(row.position, index + 1, "positions are contiguous from 1");
    assert.equal(row.surahId, run.surahs[0], `unit ${index + 1} starts at the surah the rule starts it at`);
    assert.equal(row.surahCount, run.surahs.length, `unit ${index + 1} is as wide as the rule makes it`);
  });
});

test("a unit that clears the floor is seeded pending, and nothing else is", () => {
  const expected = planKhatmahSurahRuns({
    surahIds: allSurahs,
    durationSecondsOf: (surahId) => bundledSeconds.get(surahId) ?? null,
    floorSeconds: QURAN_MIN_NARRATION_SECONDS,
    tailHoldSeconds: QURAN_FILM_TAIL_HOLD_SECONDS,
  });
  const rows = seededRows();
  expected.forEach((run, index) => {
    const row = rows[index];
    if (run.reason.kind === "clears-floor") {
      assert.equal(row.status, "pending", `unit ${index + 1} can be filmed`);
      assert.equal(row.reason, null, "a filmable unit carries no exception reason");
    } else {
      assert.notEqual(row.status, "pending", `unit ${index + 1} cannot be filmed and must not look filmable`);
      assert.ok(row.reason?.startsWith(run.reason.kind), `unit ${index + 1} names its exception (${run.reason.kind})`);
    }
  });
});

test("the shortfall is countable from the seed alone", () => {
  const rows = seededRows();
  const noRecording = rows.filter((row) => row.reason === "no-bundled-recording").length;
  const shortNoRoom = rows.filter((row) => row.reason?.startsWith("short-cannot-extend")).length;
  const filmable = rows.filter((row) => row.status === "pending").length;
  assert.equal(noRecording, 76, "76 chapters have no bundled recording");
  assert.equal(shortNoRoom, 0, "no unit is short-but-unjoinable: Al-Fatiha reaches the minute by holding its last frame");
  assert.equal(filmable, 30, "30 units are filmable, covering the 38 bundled chapters");
  assert.equal(noRecording + shortNoRoom + filmable, rows.length, "the split accounts for every unit");
});

test("no run walks off the end of the mushaf", () => {
  for (const row of seededRows()) {
    assert.ok(row.surahCount >= 1, `unit ${row.position} covers at least one surah`);
    assert.ok(row.surahId + row.surahCount - 1 <= 114, `unit ${row.position} ends inside the mushaf`);
  }
});
