import assert from "node:assert/strict";
import { countDeferredQueuedRows, evaluateStall, queuedRowReason } from "../jobs/publish-stall-guard";

// A row that is not moving knows why, and the guard used to throw that away. On 2026-12-22 a row sat
// past due for four hours carrying manualReconciliationPlatforms from an interrupted run, and the
// stall report said "no reason recorded on the row" because it read error_message, which is null.
// The reason was in metadata the whole time. These cases pin that it is read and printed.

const now = Date.parse("2026-12-22T08:25:00Z");
const hour = 3_600_000;
const past = (metadata: Record<string, unknown> | null) => ({
  id: "5e1e2445-6530-4139-bf4d-fe045fb12956",
  scheduled_at: new Date(now - 4 * hour).toISOString(),
  metadata,
});

// The real shape off the stuck row: reconciliation platforms plus the interrupted platform results.
const reconciled = queuedRowReason({
  metadata: {
    manualReconciliationPlatforms: ["youtube", "facebook_reels"],
    platformResults: {
      youtube: { interruptedAt: "2026-12-13T00:56:13.000Z", uploadState: "in_flight" },
      facebook_reels: { interruptedAt: "2026-12-13T00:56:13.000Z", uploadState: "in_flight" },
    },
  },
});
assert.ok(reconciled, "a reconciliation block must produce a reason");
assert.match(reconciled!, /manual reconciliation on youtube, facebook_reels/);
assert.match(reconciled!, /2026-12-13T00:56:13\.000Z/, "the reason must carry when the run was interrupted");
assert.match(reconciled!, /remote outcome is unknown/);

// The quota cap's decline is a deferral even though it is not a deferredSlots history. Before this,
// a cap-declined row counted as undeferred and the guard under-reported its own deferral count.
const capped = queuedRowReason({
  metadata: { deferredAt: "2026-12-22T05:02:36.000Z", deferredBy: "youtube-quota-cap", deferredReason: "3 uploads spent today" },
});
assert.ok(capped, "a cap decline must produce a reason");
assert.match(capped!, /youtube-quota-cap/);
assert.match(capped!, /3 uploads spent today/);

const cappedStall = evaluateStall({ now, graceMinutes: 90, silenceHours: 14, lastPublishedAt: now - 7 * hour, queued: [past({ deferredAt: "2026-12-22T05:02:36.000Z", deferredReason: "cap" })] });
assert.equal(cappedStall.deferredRows.length, 1, "a deferredAt decline counts as a deferral");

// An approval hold and a missing surface are reasons too, so a held row is never "no reason recorded".
assert.match(queuedRowReason({ metadata: { approvalDeferredPlatforms: ["youtube"] } })!, /waiting for approval on youtube/);
assert.match(queuedRowReason({ metadata: { unavailablePlatforms: ["facebook_reels"] } })!, /no usable surface on facebook_reels/);

// A row with nothing recorded stays honestly empty rather than inventing a reason.
assert.equal(queuedRowReason({ metadata: {} }), null);
assert.equal(queuedRowReason({ metadata: null }), null);
assert.equal(queuedRowReason({}), null);

console.log("Publish stall guard reason contract passed: reconciliation, deferral, approval and surface blocks are read from metadata.");

// The count the guard publishes as deferredQueuedRows must count both deferral shapes, or the number
// it exists to report under-reports the thing it names.
assert.equal(
  countDeferredQueuedRows([
    past({ deferredSlots: [{ at: "2026-12-17T14:45:25.000Z", kind: "audio_needs_refetch" }] }),
    past({ deferredAt: "2026-12-22T05:02:36.000Z", deferredReason: "cap" }),
    past({}),
  ]),
  2,
  "a deferredSlots history and a cap decline are both deferrals",
);
