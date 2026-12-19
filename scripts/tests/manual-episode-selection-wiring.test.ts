import assert from "node:assert/strict";
import { createHash } from "node:crypto";

// The selection rule is only as safe as its wiring. These cases go through
// getApprovedVideoQueueItemIds, the function the publisher actually calls, with the database and the
// media host stubbed at fetch. A rule that is correct in isolation and not reached from here would
// let a handmade film through unapproved or leave an approved one unclaimed.

// Both names, deliberately. The admin request path reads SUPABASE_URL before
// NEXT_PUBLIC_SUPABASE_URL, so setting only the public one left this test one environment
// variable away from calling the real project: with SUPABASE_URL exported in the shell it reached
// a live host and failed on an assertion instead of on the stub. The stub only answers
// db.example.test, so both names have to point there.
process.env.SUPABASE_URL = "https://db.example.test";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.example.test";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-test";

const { getApprovedVideoQueueItemIds } = await import("../../src/features/social/services/social-publishing");
const { readManualEpisodeApproval, verifyManualEpisodeApproval } = await import("../../src/features/social/services/social-manual-episode-approval");

const FILM = Buffer.from("clay film bytes, the version that was approved");
const CHANGED = Buffer.from("a different film uploaded after the approval");
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const FILM_URL = "https://media.example.test/film.mp4";

let mediaBytes: Buffer | "throw" = FILM;
let mediaFetches = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: Parameters<typeof fetch>[0]) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("https://db.example.test/")) {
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

function row(id: string, metadata: Record<string, unknown> | null): any {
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
    metadata,
    created_at: "2026-12-14T18:56:17.000Z",
    updated_at: "2026-12-14T18:56:17.000Z",
  };
}

try {
  // 1. Through the real entry point: an approved film is selected.
  mediaBytes = FILM; mediaFetches = 0;
  let ids = await getApprovedVideoQueueItemIds([row("ok", { manualEpisodeApproval: approval(sha(FILM)) })]);
  assert.deepEqual([...ids], ["ok"], "a verified handmade film is selected by the publisher's own lookup");

  // 2. The film changed after the approval: not selected, by the same entry point.
  mediaBytes = CHANGED;
  ids = await getApprovedVideoQueueItemIds([row("changed", { manualEpisodeApproval: approval(sha(FILM)) })]);
  assert.equal(ids.size, 0, "a film that changed after its approval must not be selected");

  // 3. No approval key: never selected, and the media is never even fetched for it.
  mediaBytes = FILM; mediaFetches = 0;
  ids = await getApprovedVideoQueueItemIds([row("plain", {}), row("null-meta", null)]);
  assert.equal(ids.size, 0, "a row with no manual approval is not selected");
  assert.equal(mediaFetches, 0, "a row without the key must not cost a download (the reader refuses it before any hashing)");

  // 4. A mixed batch: only the verified row comes back.
  mediaBytes = FILM;
  ids = await getApprovedVideoQueueItemIds([
    row("good", { manualEpisodeApproval: approval(sha(FILM)) }),
    row("stale", { manualEpisodeApproval: approval(sha(CHANGED)) }),
    row("none", {}),
  ]);
  assert.deepEqual([...ids], ["good"], "only the row whose approval names these bytes is selected");

  // 4b. A handmade film queued without a content id: the factory lookup has nothing to look up, and
  // its early exit must not take the manual rule with it. Before this, such a row was never selected.
  mediaBytes = FILM;
  const noContentId = { ...row("no-content-id", { manualEpisodeApproval: approval(sha(FILM)) }), content_id: null };
  ids = await getApprovedVideoQueueItemIds([noContentId]);
  assert.deepEqual([...ids], ["no-content-id"], "a handmade film with no content id is still selected on its approval");

  // 4b. If the manual rule itself throws on the path with no content id, the batch is held, not
  // propagated: publishing must not be stopped by one bad read. The metadata getter answers the
  // first read (the video filter) and throws on the second (the manual rule).
  {
    const bad = row("throws", null);
    let reads = 0;
    Object.defineProperty(bad, "metadata", {
      get() {
        reads += 1;
        if (reads > 1) throw new Error("metadata read failed");
        return { manualEpisodeApproval: approval(sha(FILM)) };
      },
    });
    bad.content_id = null;
    const originalError = console.error;
    console.error = () => {};
    try {
      const held = await getApprovedVideoQueueItemIds([bad]);
      assert.equal(held.size, 0, "a throw on the no-content-id path holds the batch instead of propagating");
      assert.ok(reads > 1, "the manual rule really did read the metadata that throws");
    } finally {
      console.error = originalError;
    }
  }

  // 5. The media host is down: refused, not waved through.
  mediaBytes = "throw";
  const unreadable = await verifyManualEpisodeApproval({ manualEpisodeApproval: approval(sha(FILM)) }, FILM_URL);
  assert.equal(unreadable.ok, false);
  assert.match(unreadable.ok === false ? unreadable.reason : "", /^manual_approval_media_unreadable:/);
  ids = await getApprovedVideoQueueItemIds([row("down", { manualEpisodeApproval: approval(sha(FILM)) })]);
  assert.equal(ids.size, 0, "an unreadable film is not selected");

  // 6. The reasons the reader owns, each one a way to ship an unapproved film.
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

console.log("manual-episode-selection-wiring: the publisher's own lookup selects a verified film and refuses a changed, unreadable, unapproved or malformed one");
