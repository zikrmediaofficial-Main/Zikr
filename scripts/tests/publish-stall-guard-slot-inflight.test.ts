import assert from "node:assert/strict";

import {
  SLOT_IN_FLIGHT_GRACE_MINUTES,
  slotCoverageStates,
  type SlotRequest,
} from "../jobs/publish-stall-guard";

/**
 * A slot that was PLANNED and never PRODUCED is not a covered slot.
 *
 * This is the shape of the #1260 skip-counter regression from the guard's side: a generation request
 * was created for every slot, so every slot read as planned, nothing was ever produced, and the slot
 * alarm stayed green while the factory was dead. The stamp only proves the factory was asked.
 *
 * The other half is the false positive: a request younger than the grace window may simply not have
 * finished, and judging it either way invents an answer the data does not have. So three states -
 * covered, in flight, planned but never produced - and the boundary is the window itself.
 */
const slots = [{ id: "slot-0800", hour: 8, minute: 0 }];
const timeZone = "Africa/Cairo";
const from = Date.parse("2026-12-18T00:00:00Z");
// Fri 08:00 Cairo is 06:00Z.
const slotAt = Date.parse("2026-12-18T06:00:00Z");

const stateAt = (requests: SlotRequest[], toMs: number) => {
  const states = slotCoverageStates({ slots, rows: [], requests, fromMs: from, toMs, timeZone });
  return states.find((slot) => slot.at === new Date(slotAt).toISOString());
};

// A completed request covers the slot: the film was made.
assert.equal(
  stateAt([{ publish_slot_id: "slot-0800", created_at: "2026-12-18T04:05:00Z", status: "completed" }], slotAt + 3_600_000)?.state,
  "covered",
  "a completed request is coverage",
);

// Younger than the window and still running: in flight, and NOT a miss.
assert.equal(
  stateAt([{ publish_slot_id: "slot-0800", created_at: "2026-12-18T05:00:00Z", status: "processing" }], slotAt + 30 * 60_000)?.state,
  "in_flight",
  "a request inside the grace window is in flight, not a miss",
);

// Past the window and never completed: the factory was asked and produced nothing.
assert.equal(
  stateAt([{ publish_slot_id: "slot-0800", created_at: "2026-12-18T05:00:00Z", status: "pending" }], slotAt + (SLOT_IN_FLIGHT_GRACE_MINUTES + 1) * 60_000)?.state,
  "planned_never_produced",
  "a request past the grace window that never completed is a miss, not coverage",
);

// A failed request is the same answer, past the window: it will not complete on its own.
assert.equal(
  stateAt([{ publish_slot_id: "slot-0800", created_at: "2026-12-18T05:00:00Z", status: "failed" }], slotAt + 4 * 3_600_000)?.state,
  "planned_never_produced",
  "a failed request past the window is a miss",
);

// The boundary itself belongs to the miss: at exactly the window the request has had its time.
assert.equal(
  stateAt([{ publish_slot_id: "slot-0800", created_at: "2026-12-18T05:00:00Z", status: "processing" }], slotAt + SLOT_IN_FLIGHT_GRACE_MINUTES * 60_000)?.state,
  "planned_never_produced",
  "at exactly the grace window the slot is no longer in flight",
);

// The grace window is a stated number, not a magic one buried in a condition.
assert.equal(SLOT_IN_FLIGHT_GRACE_MINUTES, 90, "the in-flight window is 90 minutes, matching the publish cover window");

console.log(
  "publish-stall-guard-slot-inflight: OK — a completed request covers, a young one is in flight, an old one that never produced is a miss",
);
