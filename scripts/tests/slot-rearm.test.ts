import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { decideSlotRearm, MAX_SLOT_REARMS } from "../../src/features/videos/services/slot-rearm";

// The case from 2026-12-19: refused at 03:22Z, the slot at 06:00Z, nothing attempted after.
const refused = decideSlotRearm({ now: new Date("2026-12-19T03:22:00Z"), slotAt: "2026-12-19T06:00:00Z", rearmsSoFar: 0 });
assert.equal(refused.rearm, true);
if (refused.rearm) assert.equal(refused.minutesLeft, 158);

// Bounded: one re-arm, and the second failure does not get another.
assert.equal(decideSlotRearm({ now: new Date("2026-12-19T03:22:00Z"), slotAt: "2026-12-19T06:00:00Z", rearmsSoFar: MAX_SLOT_REARMS }).rearm, false);
const bounded = decideSlotRearm({ now: new Date("2026-12-19T03:22:00Z"), slotAt: "2026-12-19T06:00:00Z", rearmsSoFar: 1 });
assert.equal(bounded.rearm, false);
if (!bounded.rearm) assert.equal(bounded.reason, "bound-reached");

// No runway left is not a re-arm, and neither is a row that names no slot.
const past = decideSlotRearm({ now: new Date("2026-12-19T06:00:00Z"), slotAt: "2026-12-19T06:00:00Z", rearmsSoFar: 0 });
assert.equal(past.rearm, false);
if (!past.rearm) assert.equal(past.reason, "slot-passed");
const none = decideSlotRearm({ now: new Date("2026-12-19T03:22:00Z"), slotAt: null, rearmsSoFar: 0 });
assert.equal(none.rearm, false);
if (!none.rearm) assert.equal(none.reason, "no-slot");
// Two minutes before the slot is not enough time to render and publish inside it.
assert.equal(decideSlotRearm({ now: new Date("2026-12-19T05:58:00Z"), slotAt: "2026-12-19T06:00:00Z", rearmsSoFar: 0 }).rearm, false);

// The worker must consult it on the terminal path and print what it decided.
const seeder = readFileSync(join(process.cwd(), "scripts/jobs/template-video-automation.ts"), "utf8");
assert.ok(seeder.includes("decideSlotRearm("), "the terminal path must ask whether the slot can be re-armed");
assert.ok(seeder.includes("re-armed"), "and say so in the run's own output");

console.log("slot-rearm: all checks passed");
