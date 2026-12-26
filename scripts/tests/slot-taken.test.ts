import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Rule: the seeder does not seed a minute that already holds a row.
//
// The seeder and a manual placement write to the same schedule and never consulted each other. On
// 2026-12-26 that put three posts inside five minutes, and a clay episode placed by hand at 20:00 on
// 28 December sat exactly where the seeder would put a quran film - two rows due the same minute,
// racing for one channel. The Facebook cooldown that held the 14:14 reel was the platform enforcing a
// spacing this pipeline did not.
//
// The check is a source assertion rather than a unit test because the guard lives inside the seeding
// loop and is made of one query and one skip; what must not happen is that the query, the statuses or
// the skip are edited away by a later refactor, and that is what this reads.
const WORKER = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");

assert.match(WORKER, /async function takenSlotKeys\(/, "the filled-slot read must exist");
assert.match(
  WORKER,
  /social_publish_queue\?scheduled_at=gte\.[^`]*&scheduled_at=lt\.[^`]*&status=in\.\(queued,processing,partial,published\)/,
  "the read must cover the next Cairo days and must count published rows as taken",
);
assert.match(WORKER, /const takenSlots = await takenSlotKeys\(now\);/, "the run must read the filled slots once");
assert.match(
  WORKER,
  /if \(takenSlots\.has\(cairoDateKeyFor\(now\) \+ ":" \+ publishMinuteOfDay\)\)/,
  "the loop must ask whether this minute is already filled before it builds a payload",
);

// The skip is recorded, not silent: a minute left alone because a person filled it must say so on the
// slot card, or the next person reads it as a shortage of content.
const guardStart = WORKER.indexOf('branch: "slot-taken"');
assert.ok(guardStart > 0, "the taken slot must be recorded as a skip");
const guardBlock = WORKER.slice(guardStart, guardStart + 700);
assert.match(guardBlock, /reasonAr:/, "the skip carries the reason the card shows");
assert.match(guardBlock, /continue;/, "a taken minute ends the slot");
assert.match(guardBlock, /محجوزة/, "the reason says the slot is taken, in the language the card is read in");

// A read that failed is not an empty schedule: the helper must say so and leave the run as it was.
assert.match(WORKER, /could not read the filled slots/, "a failed read must be announced rather than treated as no rows");

console.log("slot-taken: ok (the seeder does not double-book a minute a person filled)");
