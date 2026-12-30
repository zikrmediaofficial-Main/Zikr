import assert from "node:assert/strict";
import { createHash } from "node:crypto";

// The deployment configures the project's Cloudinary cloud; the placement path now asks the
// publisher's own guard, which checks the cloud name, so the test states the same configuration.
process.env.CLOUDINARY_CLOUD_NAME ??= "dcuveyab9";

// Placing a handmade film has to write the queue row itself. On 2026-12-17 a finished clay film
// sat approved in the catalog for eight hours while the publisher reported a green run that
// processed nothing, because the path that placed the film and the path that enqueued it were two
// different paths and only one of them was run. These cases hold the placement path to that rule:
// every successful placement writes a row the publisher's own selection gate accepts, and a second
// placement of the same film does not put it on the channel twice.

const {
  buildManualEpisodeQueueRow,
  placeManualEpisodeForPublish,
  ManualEpisodePlacementError,
  MANUAL_EPISODE_APPROVAL_KEY,
} = await import("../../src/features/social/services/manual-episode-placement");
const { MANUAL_EPISODE_APPROVAL_KEY: PUBLISHER_KEY, readManualEpisodeApproval } = await import(
  "../../src/features/social/services/social-manual-episode-approval"
);

// The module repeats the metadata key so it stays dependency-free; the publisher reads its own.
assert.equal(MANUAL_EPISODE_APPROVAL_KEY, PUBLISHER_KEY, "the placement key and the publisher's key must be the same string");

const FILM = Buffer.from("saleh episode one, the cut that was approved");
const FILM_SHA = createHash("sha256").update(FILM).digest("hex");
const FILM_URL = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797511403/zikr/saleh-v1.mp4";
const REQUEST_ID = "3e11fa9f-74bb-4caf-91fa-c3807d101813";

const placement = (over: Record<string, unknown> = {}) => ({
  requestId: REQUEST_ID,
  videoUrl: FILM_URL,
  title: "أنبياء الله — الحلقة ٥: صالح عليه السلام | ثمود والناقة",
  description: "الحلقة الخامسة من سلسلة أنبياء الله.",
  durationSeconds: 285.1,
  approver: "main agent, under the owner's standing calendar",
  approvedAt: "2026-12-18T07:00:00.000Z",
  fileSha256: FILM_SHA,
  manifestPath: "scripts/clay-series/manifests/saleh.json",
  audience: "general" as const,
  targets: ["youtube", "facebook"] as ("youtube" | "facebook" | "facebook_reels")[],
  ...over,
});

// 0. A placement names the manifest its film was built from, or it is not placed: without it the verse gate
//    cannot be told which cards to check, and a placement that cannot be checked is the failure this field
//    exists to stop.
{
  assert.throws(
    () => buildManualEpisodeQueueRow(placement({ manifestPath: undefined })),
    (error: unknown) => error instanceof ManualEpisodePlacementError && error.reason === "manifest_missing",
  );
  assert.throws(
    () => buildManualEpisodeQueueRow(placement({ manifestPath: "manifests/saleh.json" })),
    (error: unknown) => error instanceof ManualEpisodePlacementError && error.reason === "manifest_missing",
  );
  const row = buildManualEpisodeQueueRow(placement());
  assert.equal(
    (row.metadata as { manualEpisodeApproval?: { manifestPath?: string } }).manualEpisodeApproval?.manifestPath,
    "scripts/clay-series/manifests/saleh.json",
  );
}

// 0. A placement's targets come from the film's format unless the caller names them.
{
  // The bug this replaces: the route accepted only "youtube" and "facebook" while the defaults file
  // said a vertical film goes to ["youtube", "facebook_reels"], so every film placed through the panel
  // went to the page as an ordinary video and never as a Reel. An unnamed list is now the defaults
  // file's answer, and it follows the format rather than a person's typing.
  const vertical = buildManualEpisodeQueueRow(placement({ targets: undefined }));
  assert.deepEqual(vertical.target_platforms, ["youtube", "facebook_reels"], "a vertical film with no typed list is a Reel");
  assert.equal(vertical.automation_key.endsWith(":facebook_reels+youtube"), true, "the key names the platforms actually placed");

  const landscape = buildManualEpisodeQueueRow(placement({ targets: undefined, videoFormat: "landscape" }));
  assert.deepEqual(landscape.target_platforms, ["youtube", "facebook"], "a landscape film with no typed list is a page video");

  // An empty list is not a third meaning: it is a caller that named nothing, so it gets the same answer.
  const empty = buildManualEpisodeQueueRow(placement({ targets: [] }));
  assert.deepEqual(empty.target_platforms, ["youtube", "facebook_reels"], "an empty list falls back the same way");

  const both = buildManualEpisodeQueueRow(placement({ targets: ["youtube", "facebook"] }));
  assert.deepEqual(both.target_platforms, ["youtube", "facebook"], "a placement naming two carries both");

  const reels = buildManualEpisodeQueueRow(placement({ targets: ["facebook_reels"] }));
  assert.deepEqual(reels.target_platforms, ["facebook_reels"], "the Reels target can finally be named");
  assert.equal(reels.automation_key.endsWith(":facebook_reels"), true, "the key names the platforms actually placed");

  // The control that makes the derivation meaningful: one named target stays one target, and it is
  // not widened to two by the defaults.
  const one = buildManualEpisodeQueueRow(placement({ targets: ["facebook"] }));
  assert.deepEqual(one.target_platforms, ["facebook"], "one named target is not widened to two");
  assert.equal(one.automation_key.endsWith(":facebook"), true, "the key names the platforms actually placed");
}

// 1. The row carries everything the publisher's selection gate reads, and the gate accepts it.
{
  const row = buildManualEpisodeQueueRow(placement());
  assert.equal(row.status, "queued");
  assert.equal(row.video_url, FILM_URL);
  assert.deepEqual(row.target_platforms, ["youtube", "facebook"]);
  assert.equal(row.content_id, REQUEST_ID);
  assert.equal(row.scheduled_at, null, "an unscheduled row is eligible on the next tick");

  const approval = readManualEpisodeApproval(row.metadata as Record<string, unknown>);
  assert.equal(approval.ok, true, "the publisher must accept the approval this row carries");
  if (approval.ok) {
    assert.equal(approval.approval.fileSha256, FILM_SHA);
    assert.equal(approval.approval.durationSeconds, 285);
    assert.equal(approval.approval.platformAudience, "general");
    assert.equal(approval.approval.title.youtube, placement().title);
    assert.equal(approval.approval.description.facebook, placement().description);
  }
}

// 2. A second placement of the same film finds the first row instead of queueing a second upload.
{
  const writes: Array<{ path: string; init?: RequestInit }> = [];
  const adminRequest = async (path: string, init?: RequestInit): Promise<any> => {
    writes.push({ path, init });
    if (path.startsWith("/rest/v1/social_publish_queue?metadata->>fileSha256=eq.")) return [{ id: "row-1", status: "queued" }];
    return null;
  };
  const result = await placeManualEpisodeForPublish(placement(), adminRequest);
  assert.equal(result.status, "already_queued");
  assert.equal(result.queueRowId, "row-1");
  assert.equal(writes.filter(w => w.init?.method === "POST").length, 0, "no second row for a film already queued");
  // The lookup is by the film, not by the request that carried it: two placements of the same bytes
  // with different request ids are the same film, and the row that holds it is the one to report.
  assert.ok(
    writes[0]?.path.includes("metadata->>fileSha256=eq."),
    "the existing row must be found by the film hash, the one thing a re-placement cannot change",
  );
  assert.ok(
    !writes[0]?.path.includes("content_id=eq."),
    "a request id must not decide whether two placements are the same film",
  );
}

// 3. A first placement inserts exactly one row, with the approval on it.
{
  const writes: Array<{ path: string; init?: RequestInit }> = [];
  const adminRequest = async (path: string, init?: RequestInit): Promise<any> => {
    writes.push({ path, init });
    if (path.startsWith("/rest/v1/social_publish_queue?")) return [];
    if (path === "/rest/v1/social_publish_queue") return [{ id: "row-2", status: "queued" }];
    return null;
  };
  const result = await placeManualEpisodeForPublish(placement(), adminRequest);
  assert.equal(result.status, "queued");
  assert.equal(result.queueRowId, "row-2");
  const post = writes.find(w => w.init?.method === "POST");
  assert.ok(post, "placement must write the queue row");
  const body = JSON.parse(String(post.init?.body));
  assert.equal(body.video_url, FILM_URL);
  assert.equal(body.metadata[MANUAL_EPISODE_APPROVAL_KEY].fileSha256, FILM_SHA);
}

// 3b. A film with no generation request gets one, because the database refuses a queue row whose
// content_id is null for any content_type ending in _video - and clay_video does. The row that is
// written points at the request that was made for it, not at nothing.
{
  const writes: Array<{ path: string; init?: RequestInit }> = [];
  const adminRequest = async (path: string, init?: RequestInit): Promise<any> => {
    writes.push({ path, init });
    // No row holds this film, and none holds the request it has not made yet. Both lookups answer
    // empty rather than null: an empty queue is a read that succeeded, and null is a read that failed.
    if (path.startsWith("/rest/v1/social_publish_queue?")) return [];
    // The request row is written through createVideoGenerationRequest, so the path is the table
    // itself, not a hand-built query string with its own select list.
    if (path === "/rest/v1/video_generation_requests") return [{ id: "req-made" }];
    if (path === "/rest/v1/social_publish_queue") return [{ id: "row-4", status: "queued" }];
    return null;
  };
  const result = await placeManualEpisodeForPublish(placement({ requestId: null }), adminRequest);
  assert.equal(result.status, "queued");
  const requestPost = writes.find(w => w.path.startsWith("/rest/v1/video_generation_requests") && w.init?.method === "POST");
  assert.ok(requestPost, "a film with no request row gets one before it is queued");
  const requestBody = JSON.parse(String(requestPost.init?.body));
  assert.equal(requestBody.video_url, FILM_URL, "the request row names the media the queue row names");
  assert.equal(requestBody.provider, "clay-series-manual");
  const queuePost = writes.find(w => w.path === "/rest/v1/social_publish_queue" && w.init?.method === "POST");
  assert.ok(queuePost, "the queue row is written after the request row");
  const queueBody = JSON.parse(String(queuePost.init?.body));
  assert.equal(queueBody.content_id, "req-made", "the queue row points at the request that was made for it");
  assert.notEqual(queueBody.content_id, null, "a null content_id would be rejected by the database guard");
  // The key names the film, not the request that was just made for it. A request id is minted here
  // and now, so a key built from it would change on every placement and the row it is meant to find
  // again would be unreachable.
  assert.equal(queueBody.automation_key, `manual-episode:${FILM_SHA}:facebook+youtube`);
}

// 4. A film placed without a request id is still looked up by its bytes, so a re-placement finds
// the row the first placement wrote. The film hash is the key, not the request and not the URL: a
// request id is what changes between two placements of the same film.
{
  const writes: Array<{ path: string }> = [];
  const adminRequest = async (path: string): Promise<any> => {
    writes.push({ path });
    if (path.startsWith("/rest/v1/social_publish_queue?metadata->>fileSha256=eq.")) return [{ id: "row-3", status: "published" }];
    if (path.startsWith("/rest/v1/social_publish_queue?")) return [];
    return null;
  };
  const result = await placeManualEpisodeForPublish(placement({ requestId: null }), adminRequest);
  assert.equal(result.status, "already_queued");
  assert.equal(result.queueRowId, "row-3");
}

// 5. The refusals: nothing is written for a film this path must not publish.
{
  const adminRequest = async (): Promise<any> => {
    throw new Error("no database call may happen for a refused placement");
  };
  const refusals: Array<[string, Record<string, unknown>]> = [
    ["kids_audience", { audience: "kids" }],
    ["video_url_not_cloudinary", { videoUrl: "https://example.test/film.mp4" }],
    ["file_sha256_invalid", { fileSha256: "not-a-hash" }],
    ["duration_invalid", { durationSeconds: 0 }],
    ["approver_not_a_person", { approver: "system" }],
    ["approved_at_in_the_future", { approvedAt: "2099-01-01T00:00:00.000Z" }],
    ["target_unknown", { targets: ["instagram"] }],
  ];
  for (const [reason, over] of refusals) {
    await assert.rejects(
      () => placeManualEpisodeForPublish(placement(over) as never, adminRequest),
      (error: unknown) => error instanceof ManualEpisodePlacementError && error.reason === reason,
      "expected refusal " + reason,
    );
  }
}

// 6. An unconfirmed insert is a failure, not a placement: the film is not "queued" because we asked.
{
  const adminRequest = async (path: string): Promise<any> => (path.startsWith("/rest/v1/social_publish_queue?") ? [] : []);
  await assert.rejects(
    () => placeManualEpisodeForPublish(placement(), adminRequest),
    (error: unknown) => error instanceof ManualEpisodePlacementError && error.reason === "queue_insert_unconfirmed",
  );
}

// 7. A master on our own media release is publishable. The publisher's guard accepts the release
// host because that copy survives the metered Cloudinary account, and this path used to refuse it
// with a hardcoded res.cloudinary.com - so a film whose master lived on the release could not be
// placed at all, while the publisher would have uploaded it. One rule, one instrument.
{
  const releaseUrl = "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/ismail-ep8-a4e7ee88.mp4";
  const row = buildManualEpisodeQueueRow(placement({ videoUrl: releaseUrl }) as never);
  assert.equal(row.video_url, releaseUrl, "a release-asset master is placed unchanged");
}

console.log("manual-episode-placement: ok");
