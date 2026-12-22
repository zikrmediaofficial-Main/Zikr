import assert from "node:assert/strict";
import { classifyOverdueQueueRow, evaluateOverdueQueueRows } from "../../src/features/videos/services/background-job-outcome";

// Three states, one case each, plus the shape that used to be wrong: a held row and an explained row
// must be counted and named without failing the pass, and only a row with nothing on it may fail it.

// stall: past due, no reason anywhere. This is the 2026-12-18 shape and it still fails.
assert.equal(classifyOverdueQueueRow({ reason: "", approvalBlocked: false }), "stall");
assert.equal(classifyOverdueQueueRow({ reason: null, approvalBlocked: null }), "stall");
assert.equal(classifyOverdueQueueRow({ reason: "   " }), "stall");

// explained: the row carries its own reason.
assert.equal(classifyOverdueQueueRow({ reason: "YouTube leg moved to the next quota day" }), "explained");

// held: the publisher recorded an approval block on the row, whatever its message says.
assert.equal(classifyOverdueQueueRow({ reason: "", approvalBlocked: true }), "held");
assert.equal(
  classifyOverdueQueueRow({ reason: "Video held: the file on this row has not been approved for publishing yet.", approvalBlocked: true }),
  "held",
);

const mixed = evaluateOverdueQueueRows([
  { id: "row-held", reason: "", approvalBlocked: true },
  { id: "row-explained", reason: "waiting on the provider's quota window", approvalBlocked: false },
  { id: "row-stall", reason: "" },
]);
assert.deepEqual(mixed, {
  held: ["row-held"],
  explained: ["row-explained"],
  blocked: [],
  stalls: ["row-stall"],
  shouldFail: true,
});

// Held and explained alone do not fail the pass - and they are still listed, not dropped.
const quiet = evaluateOverdueQueueRows([
  { id: "row-held", reason: "", approvalBlocked: true },
  { id: "row-explained", reason: "waiting on the provider's quota window" },
]);
assert.deepEqual(quiet, { held: ["row-held"], explained: ["row-explained"], blocked: [], stalls: [], shouldFail: false });

assert.deepEqual(evaluateOverdueQueueRows([]), { held: [], explained: [], blocked: [], stalls: [], shouldFail: false });

// Every row lands in exactly one bucket: nothing is silently lost between the states.
const everyRow = evaluateOverdueQueueRows([
  { id: "a", approvalBlocked: true },
  { id: "b", reason: "r" },
  { id: "c" },
  { id: "d", claimRejectedState: "blocked", reason: "blocked by its own review" },
]);
assert.equal(everyRow.held.length + everyRow.explained.length + everyRow.blocked.length + everyRow.stalls.length, 4);

// blocked: the row cannot publish until something is fixed. It fails the pass and it is listed apart from
// a stall, so the message can name the defect rather than saying no reason was recorded.
assert.equal(classifyOverdueQueueRow({ reason: "blocked by its own review", claimRejectedState: "blocked" }), "blocked");
assert.equal(
  classifyOverdueQueueRow({ reason: "blocked by its own review", approvalBlocked: true, claimRejectedState: "blocked" }),
  "blocked",
  "a blocked row must not be read as held just because an approval hold is stamped on it too",
);
assert.deepEqual(
  evaluateOverdueQueueRows([{ id: "d", claimRejectedState: "blocked", defect: "duration ceiling" }]),
  { held: [], explained: [], blocked: ["d"], stalls: [], shouldFail: true },
);

console.log("overdue queue verdicts: held and explained never fail, blocked and stall do");
