import assert from "node:assert/strict";
import { catalogBackfillDecision, catalogBackfillPublishes } from "../../src/features/videos/services/video-catalog-backfill-policy";

// The reconciliation must register the films the factory finished and left out of the catalog, and
// must not register the ones that are deliberately absent or already present under another identity.
// On 30 December 2026 that was 24 completed requests, the first studio episode among them.

const film = (over: Partial<{ id: string; status: string | null; video_url: string | null; content: Record<string, unknown> | null }> = {}) => ({
  id: "e7102b13-db0b-4cf7-9ac1-54e13b4a22aa",
  status: "completed",
  video_url: "https://res.cloudinary.com/zikr/video/upload/v1/films/adam-1.mp4",
  content: { workflow: "studio-episode", approvalStatus: "approved" } as Record<string, unknown> | null,
  ...over,
});

// ---- the gap ------------------------------------------------------------------------------------
assert.deepEqual(catalogBackfillDecision(film(), []), { action: "register", note: null }, "a completed film with no catalog row is registered");
assert.equal(catalogBackfillPublishes(film()), true);

// ---- the ones that must be left out --------------------------------------------------------------
assert.equal(catalogBackfillDecision(film({ status: "processing" }), []).action, "skip");
assert.equal(catalogBackfillDecision(film({ video_url: null }), []).action, "skip");
assert.equal(catalogBackfillDecision(film({ content: { qaOnly: true } }), []).action, "skip", "a QA-only render is deliberately outside the catalog");
assert.match(String((catalogBackfillDecision(film({ content: { qaOnly: true } }), []) as { reason: string }).reason), /QA-only/);

// ---- a film already there, by either identity ----------------------------------------------------
assert.equal(catalogBackfillDecision(film(), [{ id: "row-1", requestId: film().id, videoUrl: null }]).action, "skip");
assert.match(
  String((catalogBackfillDecision(film(), [{ id: "row-1", requestId: null, videoUrl: film().video_url }]) as { reason: string }).reason),
  /re-render/,
  "the same media under another request id is a re-render, not a gap",
);
assert.equal(
  catalogBackfillDecision(film(), [
    { id: "row-1", requestId: null, videoUrl: "https://example.com/other.mp4" },
    { id: "row-2", requestId: null, videoUrl: "https://example.com/third.mp4" },
  ]).action,
  "skip",
  "more than one row already claims this request, so a person decides",
);

// ---- Layl is registered but held ----------------------------------------------------------------
const layl = film({ content: { workflow: "layl-program", programId: "dakitayn-ma3-layl" } });
const laylDecision = catalogBackfillDecision(layl, []);
assert.equal(laylDecision.action, "register");
assert.match(String((laylDecision as { note: string }).note), /unpublished/);
assert.equal(catalogBackfillPublishes(layl), false, "the backfill must not be what publishes a Layl episode");

console.log("video-catalog-backfill-policy: ok");
