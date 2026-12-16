import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  approveManualEpisodeQueueItems,
  type SocialPublishQueueItem,
} from "../../src/features/social/services/social-publishing";
import { readManualEpisodeApproval, verifyManualEpisodeApproval } from "../../src/features/social/services/social-manual-episode-approval";

// A handmade film publishes on its per-episode approval, and that approval only counts while the
// bytes it names are the bytes in the row. The rule has to be able to say no: a row whose approval
// is present but whose media changed is worse than a row with no approval at all, because it looks
// verified.

const FILM = Buffer.from("clay film bytes, the version the owner approved");
const OTHER = Buffer.from("a different film, uploaded after the approval");

function sha(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function fetchServing(bytes: Buffer): typeof fetch {
  return (async () => new Response(new Uint8Array(bytes), { status: 200 })) as unknown as typeof fetch;
}

const approvalFor = (fileSha256: string) => ({
  approver: "main agent, under the owner standing approval",
  approvedAt: "2026-12-14T18:55:44.000Z",
  fileSha256,
  durationSeconds: 200,
  title: { youtube: "أنبياء الله — الحلقة ٢", facebook_reels: "أنبياء الله — الحلقة ٢" },
  description: { youtube: "الوصف", facebook_reels: "الوصف" },
  privacyStatus: "public",
  platformAudience: "general",
  containsSyntheticMedia: false,
});

function item(id: string, metadata: Record<string, unknown> | null, videoUrl: string | null = "https://example.test/film.mp4"): SocialPublishQueueItem {
  return {
    id,
    content_type: "clay_video",
    content_id: "99f2f603-2f6c-44be-9d2a-f884f06321ab",
    title: "أنبياء الله — الحلقة ٢",
    body: "الوصف",
    image_url: null,
    video_url: videoUrl,
    target_platforms: ["youtube", "facebook_reels"],
    status: "queued",
    scheduled_at: "2026-12-14T18:55:44.000Z",
    published_at: null,
    error_message: null,
    metadata,
    created_at: "2026-12-14T18:56:17.000Z",
    updated_at: "2026-12-14T18:56:17.000Z",
  } as SocialPublishQueueItem;
}

// 1. A verifying approval approves the row.
{
  const items = [item("row-ok", { manualEpisodeApproval: approvalFor(sha(FILM)) })];
  const approved = await approveManualEpisodeQueueItems(
    items,
    (meta, url) => verifyManualEpisodeApproval(meta, url, fetchServing(FILM)),
  );
  assert.deepEqual([...approved], ["row-ok"], "a row whose approval names the bytes at its video_url is approved");
}

// 2. The approval is present but the media is not the approved media: refused, by hash.
{
  const metadata = { manualEpisodeApproval: approvalFor(sha(FILM)) };
  const result = await verifyManualEpisodeApproval(metadata, "https://example.test/film.mp4", fetchServing(OTHER));
  assert.equal(result.ok, false);
  assert.equal(result.ok === false && result.reason, "manual_approval_hash_mismatch", "changed bytes are refused by hash");

  const approved = await approveManualEpisodeQueueItems(
    [item("row-changed", metadata)],
    (meta, url) => verifyManualEpisodeApproval(meta, url, fetchServing(OTHER)),
  );
  assert.equal(approved.size, 0, "a row whose film changed after the approval is not approved");
}

// 3. No manual approval at all: the rule does not approve it, and does not pretend to.
{
  const approved = await approveManualEpisodeQueueItems([
    item("row-plain", {}),
    item("row-null-metadata", null),
  ]);
  assert.equal(approved.size, 0, "a row with no manual approval is not approved by this rule");
}

// 4. A row with no media URL cannot be verified, so it is not approved.
{
  const approved = await approveManualEpisodeQueueItems([
    item("row-no-url", { manualEpisodeApproval: approvalFor(sha(FILM)) }, null),
  ]);
  assert.equal(approved.size, 0, "an approval with nothing to verify against approves nothing");
}

// 5. A malformed record is refused by the reader itself, not waved through.
{
  const bad = readManualEpisodeApproval({ manualEpisodeApproval: { ...approvalFor(sha(FILM)), fileSha256: "not-a-hash" } });
  assert.equal(bad.ok, false);
  assert.equal(bad.ok === false && bad.reason, "file_sha256_invalid");
}

console.log("manual-episode-selection: ok — approves a verified approval, refuses a changed film, an absent approval, and a row with no media");
