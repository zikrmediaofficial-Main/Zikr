// Fonts and images settled is not the page having arrived.
//
// The settle check waits for document.fonts and for viewport images, and a table that fills from a
// data read has neither pending: on 2026-12-17 the admin request queue looked settled at fifty
// elements and was judged clean, while the page renders fifteen hundred. So content readiness has
// its own verdict, and the important half of it is the failure: a page that never stops moving, or
// that still declares [data-contrast-pending], is UNMEASURED. Never clean.

import assert from "node:assert/strict";

import { contentVerdict } from "../contrast-instruments.mjs";

// The count held still for three samples and nothing declares itself pending.
assert.deepEqual(contentVerdict({ quietSamples: 3, waitedMs: 1500, timeoutMs: 6000 }), {
  settled: true,
  reason: "three consecutive samples with the same element count",
});

// A page that still says its data is coming is not finished, however still its count is.
const pending = contentVerdict({ quietSamples: 9, pendingMarker: true, waitedMs: 6000, timeoutMs: 6000 });
assert.equal(pending.settled, false, "a page declaring data pending must never be settled");
assert.match(pending.reason, /data pending/);

// Out of budget without three quiet samples: unfinished, and the reason says how long it waited.
const slow = contentVerdict({ quietSamples: 1, waitedMs: 6000, timeoutMs: 6000 });
assert.equal(slow.settled, false, "a page still moving at the deadline must never be settled");
assert.match(slow.reason, /still moving/);

// Inside the budget and still sampling is not a verdict either way: the caller waits.
assert.equal(contentVerdict({ quietSamples: 1, waitedMs: 800, timeoutMs: 6000 }).settled, false);

console.log("content readiness: settled only on a still count with no pending marker, and unmeasured otherwise");
