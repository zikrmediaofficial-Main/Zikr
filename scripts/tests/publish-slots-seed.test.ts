/**
 * The seeded schedule and the constant the publisher still uses must be the same four times.
 *
 * The table was created on 2026-12-14 and never seeded, so the control centre showed an empty
 * schedule while the publisher acted on four constants, and the slot scheduler logged "no publish
 * slots defined; nothing to prepare" on every tick. This holds the seed to the constants so the two
 * cannot drift while the publisher is being moved onto the table: 06:30, 08:00, 18:00, 20:00 Cairo.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { VIDEO_PUBLISH_SLOTS, VIDEO_PUBLISH_TIME_ZONE } from "../../src/features/social/services/video-publishing-schedule";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sql = readFileSync(
  path.join(root, "supabase/migrations/20261216193000_seed_video_publish_slots.sql"),
  "utf8",
);

assert.equal(VIDEO_PUBLISH_TIME_ZONE, "Africa/Cairo", "the slots are Cairo wall-clock times");

const expectedMinutes = VIDEO_PUBLISH_SLOTS.map((slot) => slot.hour * 60 + slot.minute);
assert.deepEqual(expectedMinutes, [390, 480, 1080, 1200], "the four publish times are 06:30, 08:00, 18:00, 20:00 Cairo");

const seeded = [...sql.matchAll(/\((\d{2,4})::smallint/g)].map((match) => Number(match[1]));
assert.deepEqual(
  seeded,
  expectedMinutes,
  "the migration must seed exactly the four minutes the publisher uses, in the same order",
);

// Every slot runs every day, enabled, and the seed cannot run twice over a live schedule.
assert.match(sql, /\{0,1,2,3,4,5,6\}'::smallint\[\]/g);
assert.equal((sql.match(/\{0,1,2,3,4,5,6\}'::smallint\[\]/g) ?? []).length, 4, "all seven days, for each of the four slots");
assert.match(sql, /where not exists \(select 1 from public\.video_publish_slots\)/);
assert.match(sql, /where not exists \(\s*select 1 from public\.video_publish_slot_versions/, "the seed writes the baseline history row");
assert.match(sql, /raise exception 'video_publish_slots should hold exactly 4 slots after seeding/, "the migration asserts its own result");

console.log("publish-slots-seed: ok — " + seeded.join(", ") + " minutes, matching the publisher's four Cairo times");
