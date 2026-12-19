import assert from "node:assert/strict";
import { test } from "node:test";
import { inspectVideoMediaDivergence } from "../../src/features/videos/services/video-media-divergence";
import { safePublicSummaryText } from "../jobs/video-media-audit-summary";
import type { YoutubeQueuePublicationState } from "../../src/features/videos/services/video-media-contract";

test("public summaries sanitize markup and redact service credentials", () => {
  const oldSecret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "example-secret-value";
  try {
    assert.equal(
      safePublicSummaryText("first line\n| <tag> `Bearer abc123 example-secret-value"),
      "first line \\| &lt;tag&gt; \\`Bearer [redacted] [redacted]",
    );
  } finally {
    if (oldSecret === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = oldSecret;
  }
});

const published: YoutubeQueuePublicationState = {
  status: "published",
  id: "queueId123",
  publishedAt: "2026-12-19T00:00:00.000Z",
  supersededDeletedIds: [],
};

function row(youtubeId: string | null, metadataYoutubeId = youtubeId) {
  return {
    id: "catalog-row",
    videoGenerationRequestId: "request-1",
    youtube_id: youtubeId,
    metadata: metadataYoutubeId ? {
      mediaFallbackAvailable: true,
      youtubePublishedVideoId: metadataYoutubeId,
      youtubePublishedUrl: "https://www.youtube.com/watch?v=" + metadataYoutubeId,
    } : {},
  };
}

test("confirmed queue and catalog YouTube references match", () => {
  assert.equal(inspectVideoMediaDivergence(row("queueId123"), published).state, "in_sync");
});

test("a catalog pointer superseded by a confirmed deletion is a repairable stale catalog", () => {
  const state: YoutubeQueuePublicationState = {
    ...published,
    supersededDeletedIds: ["oldId123"],
  };
  const result = inspectVideoMediaDivergence(row("oldId123"), state);
  assert.equal(result.state, "catalog_stale");
  if (result.state === "catalog_stale") {
    assert.equal(result.queueYoutubeId, "queueId123");
    assert.equal(result.repairable, true);
  }
});

test("an old catalog pointer without matching queue deletion remains an unresolved conflict", () => {
  const result = inspectVideoMediaDivergence(row("oldId123"), published);
  assert.equal(result.state, "queue_catalog_conflict");
  if (result.state === "queue_catalog_conflict") assert.equal(result.repairable, false);
});

test("a catalog pointer to a queue-confirmed deleted ID is stale and safe to clear", () => {
  const deleted: YoutubeQueuePublicationState = {
    status: "deleted",
    deletedAt: "2026-12-19T00:00:00.000Z",
    deletedIds: ["oldId123"],
  };
  const result = inspectVideoMediaDivergence(row("oldId123"), deleted);
  assert.equal(result.state, "catalog_stale");
  if (result.state === "catalog_stale") {
    assert.equal(result.queueYoutubeId, null);
    assert.equal(result.repairable, true);
  }
});

test("catalog pointer without a confirmed queue publication is reported, not repaired", () => {
  const result = inspectVideoMediaDivergence(row("oldId123"), null);
  assert.equal(result.state, "queue_publication_unconfirmed");
});

test("no pointer and no queue evidence is not a divergence", () => {
  const result = inspectVideoMediaDivergence(row(null), null);
  assert.equal(result.state, "no_confirmed_reference");
});

test("a catalog pointer without its generation request link is not guessed", () => {
  const result = inspectVideoMediaDivergence({ ...row("oldId123"), videoGenerationRequestId: "" }, published);
  assert.equal(result.state, "missing_request_link");
});
