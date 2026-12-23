import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripSqlComments } from "../lib/source-code.mjs";
import { cairoDayKey, describeSlotCovered, isSlotDayConflict, SLOT_DAY_INDEX } from "../../src/features/videos/services/slot-request-guard";

/**
 * One slot, one Cairo day, one film - both writers, in one hour.
 *
 * The scenario is the one that matters and it is deliberately a single test rather than two: the
 * scheduler dispatches generation for a slot, the worker's own six-hourly run starts inside the same
 * hour, and both try to write a row for that slot. Two rows would be two films for one publish time
 * on the channel, and the scheduler's own reconcile check would then report the slot as covered.
 *
 * What is asserted here is the seam both writers share, not a copy of either: the rule the database
 * enforces (read out of the migration, so a change to it fails here), the guard that turns the
 * violation into a no-op, and the one line a person reads afterwards. The writer's own catch is
 * modelled with the same three calls the worker makes, because the worker module cannot be imported
 * without ffmpeg and the whole template catalogue.
 *
 * The migration is the part that holds whichever path writes. This test is what stops the guard and
 * the index drifting apart, which is the failure that would put the run back in a crash loop on a
 * unique violation, or worse, let the second row through.
 */

// --- the rule, read from the migration that creates it -------------------------------------------

// Read through the stripper: a `--` comment in a migration can otherwise satisfy an assertion about
// the statement, which is the whole reason scripts/tests/source-text-guards-strip-comments.test.mjs
// counts raw migration reads as offenders.
const migration = stripSqlComments(readFileSync("supabase/migrations/20261223053000_video_request_one_per_slot_day.sql", "utf8"));
assert.ok(
  migration.includes(`create unique index if not exists ${SLOT_DAY_INDEX}`),
  `the migration must create the index the guard matches on (${SLOT_DAY_INDEX}); the guard and the index are two halves of one rule`,
);
assert.ok(
  /on public\.video_generation_requests \(publish_slot_id, \(\(created_at at time zone 'Africa\/Cairo'\)::date\)\)/.test(migration),
  "the index must key on the slot stamp and the Cairo day of created_at: a UTC day would split one Cairo evening across two keys and let a second film through",
);
assert.ok(
  /where publish_slot_id is not null/.test(migration),
  "the index must be partial: a row with no slot stamp is not a slot's film and must not collide with another such row",
);

// The one data change the migration makes is a person's database, so it is held to three things: it
// names the row, it refuses to guess when the data has moved, and it can be undone from this file.
assert.ok(
  migration.includes("'229adcea-1e36-46cc-af3a-551b66647992'") && migration.includes("'9cd628ae-66d3-4979-be9b-c2efb679e816'"),
  "the migration must name the row it un-stamps and the row that keeps the stamp, by id: an un-stamp nobody can name is a row somebody has to reconstruct from memory",
);
assert.ok(
  /raise exception[\s\S]{0,400}Nothing was changed/.test(migration),
  "the pre-flight must refuse rather than guess when the data has moved, and say that it changed nothing",
);
// The reversal is a rollback file, so it is checked as SQL rather than read as prose: the migration
// declares `requires-row` (its guard refuses an empty replay by design, and the migration gate skips
// that replay only for a file carrying a rollback), and the rollback must actually put the stamp back.
const rollback = stripSqlComments(
  readFileSync("supabase/rollbacks/20261223053000_video_request_one_per_slot_day.rollback.sql", "utf8"),
);
assert.match(
  rollback,
  /drop index if exists public\.video_generation_requests_slot_day_unique/,
  "the rollback must drop the index, or the update that follows is the very pair the index forbids",
);
assert.match(
  rollback,
  /set publish_slot_id = 'd59a9d14-db2d-437f-a564-9062998ecc53'/,
  "the rollback must put the stamp back on the row the migration cleared, by id, without reconstructing it",
);
assert.match(
  rollback,
  /where id = '229adcea-1e36-46cc-af3a-551b66647992'/,
  "the rollback must target that row and nothing else",
);

// --- the two writers, in one hour ---------------------------------------------------------------

const SLOT = "d59a9d14-db2d-437f-a564-9062998ecc53";
// 2026-12-23 06:05 Cairo, the hour a 08:00 slot's lead lands in.
const AT = new Date("2026-12-23T04:05:00.000Z");
const DAY = cairoDayKey(AT);
assert.equal(DAY, "2026-12-23", "the Cairo day is the key, and 04:05Z is 06:05 in Cairo");

/** The table, with the migration's rule in it. PostgREST reports the index name in the violation. */
const table: Array<{ id: string; publish_slot_id: string; created_at: string; status: string }> = [];
function insert(row: { id: string; publish_slot_id: string; created_at: string; status: string }) {
  const clash = table.some(
    (existing) =>
      existing.publish_slot_id === row.publish_slot_id && cairoDayKey(existing.created_at) === cairoDayKey(row.created_at),
  );
  if (clash) {
    throw new Error(
      `Supabase REST 409: {"code":"23505","details":null,"hint":null,"message":"duplicate key value violates unique constraint \\"${SLOT_DAY_INDEX}\\""}`,
    );
  }
  table.push(row);
}

/** The writer's catch, exactly the three calls template-video-automation.ts makes. */
const log: string[] = [];
async function writeThroughTheGuard(row: { id: string; publish_slot_id: string; created_at: string; status: string }) {
  try {
    insert(row);
    return "written";
  } catch (error) {
    if (!isSlotDayConflict(error)) throw error;
    const covering = table.filter((existing) => existing.publish_slot_id === row.publish_slot_id);
    log.push(describeSlotCovered({ slotId: row.publish_slot_id, day: cairoDayKey(row.created_at) ?? "", covering }));
    return "no-op";
  }
}

async function main() {
// Path A: the scheduler dispatched this slot and the run wrote its film.
const first = await writeThroughTheGuard({ id: "req-scheduler-1", publish_slot_id: SLOT, created_at: AT.toISOString(), status: "pending" });
// Path B: the worker's own run, inside the same hour, for the same slot and day.
const second = await writeThroughTheGuard({
  id: "req-worker-2",
  publish_slot_id: SLOT,
  created_at: new Date(AT.getTime() + 12 * 60_000).toISOString(),
  status: "pending",
});

assert.equal(first, "written", "the first writer's row must land");
assert.equal(second, "no-op", "the second writer must not fail the run and must not write a row");
assert.equal(table.length, 1, "one slot, one Cairo day, one row - whichever path wrote it");
assert.equal(table[0].id, "req-scheduler-1", "the row that survives is the one that was there first");

assert.equal(log.length, 1, "one no-op line, not none and not two");
assert.ok(
  log[0].includes("req-scheduler-1"),
  `the line must name the row that already covers the slot, so a person can go and look at it: ${log[0]}`,
);
assert.ok(
  log[0].includes("not a second film"),
  `the line must say what did not happen, because the same log also carries runs that made several films: ${log[0]}`,
);

// A different day is a different film, and the same day in a different slot is a different film.
await writeThroughTheGuard({ id: "req-tomorrow", publish_slot_id: SLOT, created_at: "2026-12-24T04:05:00.000Z", status: "pending" });
assert.equal(table.length, 2, "tomorrow's film for the same slot is not a duplicate");
await writeThroughTheGuard({
  id: "req-other-slot",
  publish_slot_id: "16cff817-274a-4290-b629-22b1b7f7ffbd",
  created_at: AT.toISOString(),
  status: "pending",
});
assert.equal(table.length, 3, "another slot at the same time is not a duplicate");

// The guard must not swallow the table's other unique rules: a content-hash clash is a different
// fault and has to reach the caller, or a run that genuinely duplicated a film would read as healthy.
assert.equal(
  isSlotDayConflict(new Error('Supabase REST 409: {"message":"duplicate key value violates unique constraint \\"video_generation_requests_content_hash_unique\\""}')),
  false,
  "only this index is the slot rule; a content-hash or automation-key violation must still fail the run",
);

console.log(
  "Video slot-day uniqueness: both writers in one hour, one row, one no-op line naming the row that covered the slot; the index the guard matches is the one the migration creates.",
);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
