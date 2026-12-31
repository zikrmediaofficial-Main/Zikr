import assert from "node:assert/strict";
import { catalogBackfillDecision, catalogBackfillDuration, catalogBackfillPublishes } from "../../src/features/videos/services/video-catalog-backfill-policy";

// The reconciliation must register the films the factory finished and left out of the catalog, and
// must not register the ones that are deliberately absent or already present under another identity.
// On 30 December 2026 that was 24 completed requests, the first studio episode among them.

const film = (over: Partial<{ id: string; status: string | null; video_url: string | null; content: Record<string, unknown> | null; filmHash: string | null; siblingRequestIds: readonly string[]; publishedSomewhere: boolean; durationSeconds: number | null; category: string | null; templateVersion: string | null }> = {}) => ({
  id: "e7102b13-db0b-4cf7-9ac1-54e13b4a22aa",
  status: "completed",
  video_url: "https://res.cloudinary.com/zikr/video/upload/v1/films/adam-1.mp4",
  content: { workflow: "studio-episode", approvalStatus: "approved" } as Record<string, unknown> | null,
  ...over,
});

// ---- the gap ------------------------------------------------------------------------------------
assert.deepEqual(catalogBackfillDecision(film(), []), { action: "register", note: null }, "a completed film with no catalog row is registered");
// Queued for the site only when the film has actually gone out somewhere. This used to be true for
// every film, which is how a registration could put a live page in front of an unreleased film.
assert.equal(catalogBackfillPublishes(film({ publishedSomewhere: true })), true);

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

// ---- the same film under a different request, found by its hash ---------------------------------
// The job compared request id, media URL and slug and never the film hash, so two requests for one
// film both looked like gaps. cb68798e and c13857b2 are the same Badr film; registering both would
// put one film on the site twice.
const sibling = film({ id: "cb68798e-7c5b-4f67-bce3-9407f0732991", filmHash: "hash-badr-1", siblingRequestIds: ["c13857b2-0000-4000-8000-000000000001"] });
const registeredSibling = [{ id: "cdfccc84-0000-4000-8000-000000000002", requestId: "c13857b2-0000-4000-8000-000000000001", videoUrl: null }];
assert.equal(
  catalogBackfillDecision(sibling, registeredSibling).action,
  "skip",
  "a film already registered under another request with the same film hash is the same film, not a gap",
);
assert.match(
  String((catalogBackfillDecision(sibling, registeredSibling) as { reason: string }).reason),
  /film hash hash-badr-1/,
  "the refusal names the hash, so a person can check it",
);

// ---- a film that has not gone out lands unpublished ---------------------------------------------
// Registering a film that no platform has published queues a live site page for something the
// channel has not released - a worse version of the defect this pass exists to repair.
assert.equal(
  catalogBackfillPublishes(film({ publishedSomewhere: false })),
  false,
  "a film with no published platform copy must not be queued for the site",
);
assert.equal(
  catalogBackfillPublishes(film({ publishedSomewhere: true })),
  true,
  "a film that is published somewhere is queued for the site, as before",
);

// ---- the length: measured, and an episode has no clip envelope -----------------------------------
// The clip envelopes (60, 90, 120, 135, 300, 360) are ceilings for auto-generated clips. An episode runs
// for as long as it runs, and public.videos.duration has no ceiling at all. Lot 7 measures 256s.
const lot = catalogBackfillDuration(film({
  id: "5cb00d1f-6908-4f32-b57b-910dbde91432",
  category: "other",
  durationSeconds: null,
  content: { workflow: "prophets", longForm: true, durationSeconds: 256 },
}));
assert.equal(lot.ok, true, "a long-form film is recorded, not refused for being longer than a clip");
assert.equal((lot as { seconds: number }).seconds, 256, "at its measured length");
assert.equal((lot as { envelopeSeconds: number | null }).envelopeSeconds, null, "with no clip envelope applied");
assert.match(String((lot as { note: string | null }).note), /long-form/, "and the row says so");

// A film with no measurement anywhere is a genuine refusal, named.
const unmeasured = catalogBackfillDuration(film({
  id: "99f2f603-2f6c-44be-9d2a-f884f06321ab",
  category: "story",
  durationSeconds: null,
  content: { workflow: "prophets", longForm: true },
}));
assert.equal(unmeasured.ok, false, "no measurement is a refusal, not a zero");
assert.match(String((unmeasured as { reason: string }).reason), /no measured duration/);

// The envelope still applies to the family it belongs to: a film that declares itself short is a clip.
const overlongClip = catalogBackfillDuration(film({ category: "other", durationSeconds: 90, content: { longForm: false } }));
assert.equal(overlongClip.ok, false, "a film that declares itself short and runs over its envelope is still refused");
assert.match(String((overlongClip as { reason: string }).reason), /clip envelope/);

// ---- a row that states no class at all --------------------------------------------------------------
// The four films of 30 December carried no longForm: a backfill had set it on two and not the other two.
// The catalog reads the row's own measured length with declaredLengthClass's rule instead of the missing flag.
const unstatedLong = catalogBackfillDuration(film({ category: "other", durationSeconds: 256, content: {} }));
assert.equal(unstatedLong.ok, true, "no stated class and 256 seconds is long-form by the rule the repo already has");
assert.equal((unstatedLong as { seconds: number }).seconds, 256);
assert.equal((unstatedLong as { envelopeSeconds: number | null }).envelopeSeconds, null, "so no clip envelope applies");
assert.match(String((unstatedLong as { note: string | null }).note), /no stated length class/);

// A 12-second film with no stated class stays SHORT: it is measured against the clip envelope rather than
// given the long-form pass. The catalog policy has never had a floor, so "short" here means the envelope
// applies, not that the row is refused - a 12-second film is a film, it is just not an episode.
const unstatedShort = catalogBackfillDuration(film({ category: "other", durationSeconds: 12, content: {} }));
assert.equal(unstatedShort.ok, true, "a 12-second film is still registered");
assert.equal(
  (unstatedShort as { envelopeSeconds: number | null }).envelopeSeconds,
  60,
  "and it is measured against the auto clip envelope (60s), not given the long-form pass",
);

// And a row that does state its class is not affected by the derivation.
const statedShort = catalogBackfillDuration(film({ category: "other", durationSeconds: 256, content: { longForm: false } }));
assert.equal(statedShort.ok, false, "a stated short class is not overridden by the measurement");
const statedLong = catalogBackfillDuration(film({ category: "other", durationSeconds: 20, content: { longForm: true } }));
assert.equal(statedLong.ok, true, "a stated long class is not overridden by the measurement either");

// And a request row's own duration wins over the content copy.
const fromRow = catalogBackfillDuration(film({ category: "other", durationSeconds: 45, content: { workflow: "auto", durationSeconds: 999 } }));
assert.equal((fromRow as { seconds: number }).seconds, 45, "the request row's measured duration is the one recorded");

// ---- a long-form film that declares itself by its template, not by the flag ----------------------
// Lot 7 and the handmade Badr film carry no longForm in their content; they declare themselves through
// the template version, which is the repository's own rule in legacy-render-envelope.
const byTemplate = catalogBackfillDuration(film({
  id: "5cb00d1f-6908-4f32-b57b-910dbde91432",
  category: "other",
  durationSeconds: null,
  templateVersion: "prophet-story-longform-v3",
  content: { workflow: "prophets", durationSeconds: 256 },
}));
assert.equal(byTemplate.ok, true, "a film declared long by its template version is not measured against a clip envelope");
assert.equal((byTemplate as { seconds: number }).seconds, 256);
assert.equal((byTemplate as { envelopeSeconds: number | null }).envelopeSeconds, null);

const handmade = catalogBackfillDuration(film({
  id: "7d877d47-c03f-47f3-9d84-6d6f075c3ef8",
  category: "other",
  durationSeconds: 177,
  templateVersion: "claymation-manual-v1",
  content: { workflow: "manual" },
}));
assert.equal(handmade.ok, true, "a handmade film is long-form by its template, at 177s");
assert.equal((handmade as { seconds: number }).seconds, 177);
