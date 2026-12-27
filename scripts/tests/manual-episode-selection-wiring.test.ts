import assert from "node:assert/strict";
import { createHash } from "node:crypto";

// Selection is metadata-only since 2026-12-27: the owner removed the content gates, so nothing
// between a finished film and the channel asks who approved it. These cases go through
// getApprovedVideoQueueItemIds, the lookup the publisher actually calls, and pin what it still
// decides: a video row is selectable when it has a master to send and its source media is not known
// missing, and a row that is neither is not selected. They also pin the cost: selection reads no
// database row and downloads no film.
//
// The approval reader still exists and still answers for an approval record, so its own refusals are
// pinned at the end - an approval that names no person, or no audience, or a synthetic-media
// declaration it never made, is still refused as a record, even though it no longer gates a publish.

process.env.SUPABASE_URL = "https://db.example.test";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.example.test";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-test";

const { getApprovedVideoQueueItemIds } = await import("../../src/features/social/services/social-publishing");
const { readManualEpisodeApproval, verifyManualEpisodeApproval } = await import("../../src/features/social/services/social-manual-episode-approval");

const FILM = Buffer.from("clay film bytes, the version that was approved");
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const FILM_URL = "https://media.example.test/film.mp4";

let mediaBytes: Buffer | "throw" = FILM;
let mediaFetches = 0;
let dbCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: Parameters<typeof fetch>[0]) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("https://db.example.test/")) {
    dbCalls += 1;
    return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
  }
  if (url === FILM_URL) {
    mediaFetches += 1;
    if (mediaBytes === "throw") throw new Error("media host unreachable");
    return new Response(new Uint8Array(mediaBytes), { status: 200 });
  }
  throw new Error("unexpected fetch in test: " + url);
}) as typeof fetch;

const approval = (fileSha256: string, over: Record<string, unknown> = {}) => ({
  approver: "main agent, under the owner standing approval",
  approvedAt: "2026-12-14T18:55:44.000Z",
  fileSha256,
  durationSeconds: 200,
  title: { youtube: "الحلقة" },
  description: { youtube: "الوصف" },
  privacyStatus: "public",
  platformAudience: "general",
  containsSyntheticMedia: false,
  ...over,
});

function row(id: string, over: Record<string, unknown> = {}): any {
  return {
    id,
    content_type: "clay_video",
    content_id: "99f2f603-2f6c-44be-9d2a-f884f06321ab",
    title: "t",
    body: "b",
    image_url: null,
    video_url: FILM_URL,
    target_platforms: ["youtube"],
    status: "queued",
    scheduled_at: "2026-12-14T18:55:44.000Z",
    published_at: null,
    error_message: null,
    metadata: {},
    created_at: "2026-12-14T18:56:17.000Z",
    updated_at: "2026-12-14T18:56:17.000Z",
    ...over,
  };
}

try {
  // 1. A video row with a master is selectable on its own. No approval is asked for.
  mediaBytes = FILM; mediaFetches = 0; dbCalls = 0;
  let ids = await getApprovedVideoQueueItemIds([row("plain")]);
  assert.deepEqual([...ids], ["plain"], "a video row with a master is selected without any approval");

  // 2. An approval is not a precondition, and a stale one does not exclude a row either: the record
  //    travels with the row as evidence, it is not a key.
  ids = await getApprovedVideoQueueItemIds([
    row("approved", { metadata: { manualEpisodeApproval: approval(sha(FILM)) } }),
    row("stale", { metadata: { manualEpisodeApproval: approval(sha(Buffer.from("something else"))) } }),
  ]);
  assert.deepEqual([...ids].sort(), ["approved", "stale"], "an approval record no longer decides selection");

  // 3. Selection costs nothing: no database read, no download of the film.
  assert.equal(dbCalls, 0, "selection must not read the database any more");
  assert.equal(mediaFetches, 0, "selection must not download the master");

  // 4. A row with no master to send is not selected.
  ids = await getApprovedVideoQueueItemIds([row("empty", { video_url: "" }), row("null", { video_url: null })]);
  assert.equal(ids.size, 0, "a row with no master is not selected");

  // 5. Source media known missing is the one operational refusal selection still makes.
  ids = await getApprovedVideoQueueItemIds([row("missing", { metadata: { sourceMediaMissing: true } })]);
  assert.equal(ids.size, 0, "a row whose source media is known missing is not selected");

  // 6. Only video rows are this lookup's business.
  ids = await getApprovedVideoQueueItemIds([row("article", { content_type: "article" })]);
  assert.equal(ids.size, 0, "a written post is not selected by the video lookup");

  // 7. A handmade film with no content id is selected on its master, with nothing to look up.
  ids = await getApprovedVideoQueueItemIds([row("no-content-id", { content_id: null })]);
  assert.deepEqual([...ids], ["no-content-id"], "a film with no generation request is still selected on its master");

  // 8. The reader still refuses a film it cannot read. That is a fact about the record, and the
  //    caller that wants it can still ask.
  mediaBytes = "throw";
  const unreadable = await verifyManualEpisodeApproval({ manualEpisodeApproval: approval(sha(FILM)) }, FILM_URL);
  assert.equal(unreadable.ok, false);
  assert.match(unreadable.ok === false ? unreadable.reason : "", /^manual_approval_media_unreadable:/);

  // 9. The reasons the reader owns, each one a malformed approval record.
  for (const auto of ["auto", "system", "default", "any", "all", "*"]) {
    const result = readManualEpisodeApproval({ manualEpisodeApproval: approval(sha(FILM), { approver: auto }) });
    // "*" is shorter than the minimum length and is refused as approver_missing before the name check.
    assert.equal(result.ok, false, `approver "${auto}" is refused`);
    assert.match(result.ok === false ? result.reason : "", /^approver_(must_be_a_person|missing)$/);
  }
  const future = readManualEpisodeApproval({
    manualEpisodeApproval: approval(sha(FILM), { approvedAt: new Date(Date.now() + 3_600_000).toISOString() }),
  });
  assert.equal(future.ok === false && future.reason, "approved_at_in_the_future");
  const noAudience = readManualEpisodeApproval({ manualEpisodeApproval: approval(sha(FILM), { platformAudience: undefined }) });
  assert.equal(noAudience.ok === false && noAudience.reason, "platform_audience_missing");
  const noSynthetic = readManualEpisodeApproval({ manualEpisodeApproval: approval(sha(FILM), { containsSyntheticMedia: undefined }) });
  assert.equal(noSynthetic.ok === false && noSynthetic.reason, "synthetic_media_declaration_missing");
} finally {
  globalThis.fetch = realFetch;
}

console.log("manual-episode-selection-wiring: selection needs a master and nothing else, costs no read or download, and the approval reader still refuses a malformed record");
