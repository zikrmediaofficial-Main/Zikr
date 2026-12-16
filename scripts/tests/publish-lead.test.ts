import assert from "node:assert/strict";
import { derivePublishLead, generationStartForSlot } from "../../src/features/videos/services/publish-lead";

// The lead is derived so it can be argued with. These cases pin the arithmetic, the floor that stops a
// quiet week from shrinking the lead to nothing, and the wrap-around that puts the first slot of the day
// on the evening before.

const base = { rendersPerSlot: 3, renderP90Seconds: 78, repairDelayMinutes: 11, marginMinutes: 10 };
const lead = derivePublishLead(base);

assert.deepEqual(lead.terms.map((term) => term.key), ["renders", "repair", "margin"]);
assert.ok(Math.abs(lead.terms[0].minutes - 3.9) < 1e-9, "three renders at 78s is 3.9 minutes");
assert.ok(Math.abs(lead.terms[1].minutes - 12.3) < 1e-9, "repair is the 11 minute wait plus one more render");
assert.equal(lead.terms[2].minutes, 10);
assert.equal(lead.minutes, 27, "3.9 + 12.3 + 10 rounds up to 27 minutes");
assert.equal(
  lead.minutes,
  Math.ceil(lead.terms.reduce((total, term) => total + term.minutes, 0)),
  "the printed total is the sum of the printed terms",
);
assert.equal(lead.overnight, false, "27 minutes is not an overnight lead");

// A p90 that arrives as zero or garbage must not produce a zero lead.
const floored = derivePublishLead({ ...base, renderP90Seconds: 0 });
assert.equal(floored.terms[0].minutes, 3, "the floor is 60 seconds per render");
assert.ok(floored.minutes >= 20, "the lead stays meaningful when the measurement is missing");

// More videos lengthen the lead; the repair term does not shrink when the batch grows.
const big = derivePublishLead({ ...base, rendersPerSlot: 12 });
assert.ok(big.minutes > lead.minutes);
assert.ok(Math.abs(big.terms[1].minutes - lead.terms[1].minutes) < 1e-9);

// A lead longer than six hours is flagged, so the screen can say generation starts the evening before.
assert.equal(derivePublishLead({ ...base, rendersPerSlot: 240, marginMinutes: 120 }).overnight, true);
assert.equal(derivePublishLead({ ...base, rendersPerSlot: 60, marginMinutes: 120 }).overnight, false, "3.5 hours is still the same day");

// Slot arithmetic wraps past midnight instead of going negative.
assert.equal(generationStartForSlot(7 * 60, 27), 6 * 60 + 33, "07:00 slot with a 27 minute lead starts at 06:33");
assert.equal(generationStartForSlot(30, 60), 23 * 60 + 30, "00:30 slot with an hour lead starts the evening before");
assert.equal(generationStartForSlot(12 * 60, 0), 12 * 60);

console.log("publish lead: derived terms, floor and slot wrap-around passed.");
