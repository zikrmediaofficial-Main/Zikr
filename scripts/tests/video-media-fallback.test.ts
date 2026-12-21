import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { assertCompleteVideoMediaAuditInventory, isBlockingVideoMediaAuditOutcome, VIDEO_MEDIA_AUDIT_SOCIAL_QUEUE_LIMIT } from "../../src/features/videos/services/video-media-audit-outcome";
import { supabaseServerAdminExactCount } from "../../src/lib/supabase/admin-rest";
import { test } from "node:test";
import {
  getConfirmedYoutubeFallbackId,
  isPurgedInternalVideoMedia,
  reconcileYoutubeFallbackMetadata,
  resolveLatestConfirmedYoutubeQueueState,
  resolveYoutubeCatalogReference,
  resolveCatalogThumbnail,
  resolveVideoMediaUrl,
  resolveVideoThumbnail,
  resolveVideoYoutubeId,
  shouldKeepPublishedVideoAfterMediaPurge,
  shouldRestorePurgedPublishedVideo,
  wasPublishedBeforeMediaPurge,
} from "../../src/features/videos/services/video-media-contract";

assert.doesNotThrow(
  () => assertCompleteVideoMediaAuditInventory(79, 100),
  "the current production inventory fits below both bounded audit limits",
);
assert.throws(
  () => assertCompleteVideoMediaAuditInventory(1000, 100),
  /refusing to report a partial audit/,
  "an inventory that reaches the video query limit must fail before any catalog updates",
);

assert.equal(VIDEO_MEDIA_AUDIT_SOCIAL_QUEUE_LIMIT, 1000, "the social queue audit cap must match Supabase max_rows");
const supabaseConfig = readFileSync("supabase/config.toml", "utf8");
assert.match(supabaseConfig, /max_rows\s*=\s*1000/);
const mediaAuditScript = stripComments(readFileSync("scripts/jobs/audit-video-media.ts", "utf8"));
assert.ok(mediaAuditScript.includes("resolveLatestConfirmedYoutubeQueueState"), "media audit must resolve the latest publication/deletion event, not the first successful row");
assert.ok(mediaAuditScript.includes("resolveYoutubeCatalogReference"), "media audit must reconcile catalog ID changes only when the prior ID has a matching confirmed deletion");
assert.ok(mediaAuditScript.includes("reconcileYoutubeFallbackMetadata"), "media audit must clear catalog fallback metadata after an explicit YouTube deletion");
assert.ok(mediaAuditScript.includes("youtubeQueueRowsByRequest"), "media audit must group every queue event for each video-generation request");
assert.match(mediaAuditScript, /supabaseServerAdminExactCount\("videos"\)/);
assert.match(mediaAuditScript, /supabaseServerAdminExactCount\("social_publish_queue"\)/);
assert.match(mediaAuditScript, /social_publish_queue[^\n]*limit=1000/);
assert.doesNotMatch(mediaAuditScript, /social_publish_queue[^\n]*limit=2000/);
assert.ok(mediaAuditScript.includes("isPurgedInternalVideoMedia(row)"), "media audit must recognize an explicit purge tombstone");
assert.ok(mediaAuditScript.includes("const assetUrl = explicitlyPurged ? null : cloudinaryAssetUrl(metadata)"), "purged source URLs must never be probed as active playback masters");
assert.ok(mediaAuditScript.includes('if (explicitlyPurged) mediaState = "purged"'), "media audit must preserve the purge tombstone while reconciling YouTube queue events");
assert.ok(mediaAuditScript.includes('source: explicitlyPurged'), "media audit evidence must distinguish an explicit purge from a missing Cloudinary asset");
assert.ok(mediaAuditScript.includes("row.thumbnail_url, !explicitlyPurged"), "purged rows must not receive a new Cloudinary-derived thumbnail");

assert.throws(
  () => assertCompleteVideoMediaAuditInventory(79, 1000),
  /refusing to report a partial audit/,
  "an inventory that reaches the Supabase PostgREST row cap must fail before any catalog updates",
);
assert.equal(isBlockingVideoMediaAuditOutcome({ state: "conflict" }), true);
assert.equal(isBlockingVideoMediaAuditOutcome({ state: "error" }), true);
assert.equal(isBlockingVideoMediaAuditOutcome({ state: "unavailable" }), true);
assert.equal(isBlockingVideoMediaAuditOutcome({ state: "cloudinary_missing", youtubeFallback: false }), true);
assert.equal(isBlockingVideoMediaAuditOutcome({ state: "cloudinary_missing", youtubeFallback: true }), false);
assert.equal(isBlockingVideoMediaAuditOutcome({ state: "youtube_only" }), false);
assert.equal(isBlockingVideoMediaAuditOutcome({ state: "cloudinary_ready" }), false);
assert.equal(isBlockingVideoMediaAuditOutcome({ state: "purged" }), false, "an explicit purge is an intentional terminal state, not an availability failure");

const id = "5pob7O7rLnU";
const confirmed = {
  id: "video-1",
  published: true,
  youtube_id: id,
  thumbnail_url: "https://res.cloudinary.com/dcuveyab9/image/upload/video-poster.jpg",
  metadata: {
    generator: "zikr_internal_video_factory",
    mediaState: "purged",
    mediaFallbackAvailable: true,
    youtubePublishedVideoId: id,
    youtubePublishedUrl: "https://www.youtube.com/watch?v=5pob7O7rLnU",
    sourceVideoUrl: "https://res.cloudinary.com/dcuveyab9/video/upload/auto-stale-source.mp4",
    generatedVideoUrl: null,
    videoUrl: null,
  },
};
assert.equal(isPurgedInternalVideoMedia(confirmed), true, "a purged internal video must retain its explicit tombstone");
assert.equal(
  isPurgedInternalVideoMedia({ ...confirmed, metadata: { ...confirmed.metadata, mediaState: "youtube_fallback" } }),
  false,
  "a confirmed publication recovery may move the row out of the purge tombstone",
);

const publishedQueueRow = {
  status: "published",
  published_at: "2026-11-12T12:00:00.000Z",
  metadata: { platformResults: { youtube: { ok: true, remoteId: id } } },
};
const deletedQueueRow = {
  status: "published",
  published_at: "2026-11-12T12:00:00.000Z",
  metadata: {
    platformResults: { youtube: { ok: true, remoteId: id } },
    platformDeletions: {
      youtube: { status: "deleted", remoteId: id, deletedAt: "2026-11-12T12:01:00.000Z" },
    },
  },
};
const deletedYoutubeState = { status: "deleted", deletedAt: "2026-11-12T12:01:00.000Z", deletedIds: [id] } as const;
assert.deepEqual(resolveLatestConfirmedYoutubeQueueState([publishedQueueRow, deletedQueueRow]), deletedYoutubeState);
assert.deepEqual(resolveLatestConfirmedYoutubeQueueState([deletedQueueRow, publishedQueueRow]), deletedYoutubeState,
  "a confirmed YouTube deletion must win independently of queue row order");
const legacyArrayQueueRow = {
  ...publishedQueueRow,
  metadata: { platformResults: [{ platform: "youtube", ok: true, remoteId: id }] },
};
assert.deepEqual(
  resolveLatestConfirmedYoutubeQueueState([legacyArrayQueueRow]),
  { status: "published", id, publishedAt: publishedQueueRow.published_at, supersededDeletedIds: [] },
  "legacy array-shaped platform results must remain readable by the media audit",
);
const republishedQueueRow = {
  status: "published",
  published_at: "2026-11-12T12:02:00.000Z",
  metadata: {
    platformResults: { youtube: { ok: true, remoteId: "newVideo999" } },
    platformDeletions: {
      youtube: { status: "deleted", remoteId: id, deletedAt: "2026-11-12T12:01:00.000Z" },
    },
  },
};
const supersededDeletionRow = {
  status: "published",
  published_at: "2026-11-12T12:00:00.000Z",
  metadata: {
    platformResults: { youtube: { ok: true, remoteId: id } },
    platformDeletions: {
      youtube: { status: "deleted", remoteId: id, deletedAt: "2026-11-12T12:05:00.000Z" },
    },
  },
};
const newerYoutubePublication = {
  status: "published",
  published_at: "2026-11-12T12:04:00.000Z",
  metadata: { platformResults: { youtube: { ok: true, remoteId: "newVideo999" } } },
};
assert.deepEqual(
  resolveLatestConfirmedYoutubeQueueState([supersededDeletionRow, newerYoutubePublication]),
  { status: "published", id: "newVideo999", publishedAt: newerYoutubePublication.published_at, supersededDeletedIds: [id] },
  "deleting an older remote YouTube ID must not clear a newer confirmed publication",
);
const sameIdRepublishRow = {
  status: "published",
  published_at: "2026-11-12T12:02:00.000Z",
  metadata: { platformResults: { youtube: { ok: true, remoteId: id } } },
};
assert.deepEqual(
  resolveLatestConfirmedYoutubeQueueState([deletedQueueRow, sameIdRepublishRow]),
  {
    status: "published",
    id,
    publishedAt: sameIdRepublishRow.published_at,
    supersededDeletedIds: [],
  },
  "a later publication of the same remote ID must reactivate that ID rather than classify it as superseded",
);
const uncorrelatedDeletionRow = {
  ...publishedQueueRow,
  metadata: {
    ...publishedQueueRow.metadata,
    platformDeletions: {
      youtube: { status: "deleted", deletedAt: "2026-11-12T12:01:00.000Z" },
    },
  },
};
assert.deepEqual(
  resolveLatestConfirmedYoutubeQueueState([uncorrelatedDeletionRow]),
  { status: "conflict" },
  "a legacy deletion without a remote ID must not silently erase a confirmed fallback",
);
assert.deepEqual(
  resolveLatestConfirmedYoutubeQueueState([deletedQueueRow, republishedQueueRow]),
  { status: "published", id: "newVideo999", publishedAt: republishedQueueRow.published_at, supersededDeletedIds: [id] },
  "a strictly later confirmed republish may restore the YouTube fallback",
);
const tiedDeletionRow = {
  ...publishedQueueRow,
  published_at: "2026-11-12T12:01:00.000Z",
  metadata: {
    ...publishedQueueRow.metadata,
    platformDeletions: {
      youtube: { status: "deleted", remoteId: id, deletedAt: "2026-11-12T12:01:00.000Z" },
    },
  },
};
assert.deepEqual(
  resolveLatestConfirmedYoutubeQueueState([tiedDeletionRow, publishedQueueRow]),
  deletedYoutubeState,
  "a deletion at the exact publication timestamp must win",
);
const republishState = {
  status: "published",
  id: "newVideo999",
  publishedAt: "2026-11-12T12:02:00.000Z",
  supersededDeletedIds: [id],
} as const;
assert.deepEqual(
  resolveYoutubeCatalogReference(id, id, republishState),
  { status: "resolved", youtubeId: "newVideo999", fallbackId: "newVideo999" },
  "a new publication may replace the catalog pointer only after the prior remote ID was explicitly deleted",
);
assert.deepEqual(
  resolveYoutubeCatalogReference(id, id, { ...republishState, supersededDeletedIds: [] }),
  { status: "conflict" },
  "a different active YouTube ID must not overwrite a catalog ID without its own confirmed deletion",
);
assert.deepEqual(
  resolveYoutubeCatalogReference(id, id, deletedYoutubeState),
  { status: "resolved", youtubeId: null, fallbackId: null },
  "a confirmed deletion may clear the exact catalog IDs recorded as deleted",
);
assert.deepEqual(
  resolveYoutubeCatalogReference("otherId99", null, deletedYoutubeState),
  { status: "conflict" },
  "a deletion for one remote ID must not clear a different catalog ID",
);
assert.deepEqual(
  resolveYoutubeCatalogReference(null, id, deletedYoutubeState),
  { status: "resolved", youtubeId: null, fallbackId: null },
  "a confirmed deletion must also clear a stale metadata-only fallback",
);
assert.deepEqual(
  resolveYoutubeCatalogReference(id, id, null),
  { status: "resolved", youtubeId: id, fallbackId: id },
  "matching legacy catalog pointers remain unchanged when no queue event exists",
);
assert.deepEqual(
  resolveYoutubeCatalogReference("otherId99", id, null),
  { status: "conflict" },
  "conflicting catalog pointers without queue evidence must remain untouched",
);
assert.deepEqual(
  resolveYoutubeCatalogReference(id, id, { status: "published", id, publishedAt: "2026-11-12T12:03:00.000Z", supersededDeletedIds: [] }),
  { status: "resolved", youtubeId: id, fallbackId: id },
  "a later republish of the same remote ID remains the active catalog reference",
);

const clearedFallbackMetadata = reconcileYoutubeFallbackMetadata(confirmed.metadata, deletedYoutubeState);
assert.equal(clearedFallbackMetadata.mediaFallbackAvailable, false);
assert.equal(clearedFallbackMetadata.youtubePublishedVideoId, null);
assert.equal(clearedFallbackMetadata.youtubePublishedUrl, null);
assert.equal(clearedFallbackMetadata.youtubePublishedAt, null);
assert.equal(
  getConfirmedYoutubeFallbackId({ ...confirmed, metadata: clearedFallbackMetadata }),
  null,
  "an explicitly deleted YouTube publication must no longer be accepted as a public media fallback",
);


assert.equal(getConfirmedYoutubeFallbackId(confirmed), id);
assert.equal(resolveVideoYoutubeId(confirmed), id);
assert.equal(
  resolveVideoMediaUrl(confirmed),
  "https://www.youtube.com/watch?v=5pob7O7rLnU",
  "purged internal video must use the confirmed YouTube fallback instead of stale Cloudinary source media",
);
assert.equal(
  resolveVideoThumbnail(confirmed, "/og-default.png"),
  "https://i.ytimg.com/vi/5pob7O7rLnU/hqdefault.jpg",
  "purged internal video thumbnail must use the confirmed YouTube poster instead of a stale Cloudinary poster",
);
assert.equal(shouldKeepPublishedVideoAfterMediaPurge(confirmed, true), true);
assert.equal(shouldKeepPublishedVideoAfterMediaPurge(confirmed, false), false);

assert.equal(wasPublishedBeforeMediaPurge({ published: true, metadata: {} }), true);
assert.equal(wasPublishedBeforeMediaPurge({ published: false, metadata: { mediaPurgedFromPublished: true } }), true,
  "a repeated purge must preserve the original public state after the catalog row was hidden");
assert.equal(wasPublishedBeforeMediaPurge({ published: false, metadata: { mediaPurgedFromPublished: false } }), false);

const unconfirmed = {
  ...confirmed,
  metadata: {
    ...confirmed.metadata,
    mediaFallbackAvailable: false,
  },
};
assert.equal(getConfirmedYoutubeFallbackId(unconfirmed), null);
assert.equal(resolveVideoYoutubeId(unconfirmed), null);
assert.equal(resolveVideoMediaUrl(unconfirmed), null, "an unconfirmed row.youtube_id must not be used after purge");
assert.equal(resolveVideoThumbnail(unconfirmed, "/og-default.png"), "/og-default.png");
assert.equal(shouldKeepPublishedVideoAfterMediaPurge(unconfirmed, true), false);

const mismatchedUrl = {
  ...confirmed,
  metadata: {
    ...confirmed.metadata,
    youtubePublishedUrl: "https://www.youtube.com/watch?v=anotherId1",
  },
};
assert.equal(getConfirmedYoutubeFallbackId(mismatchedUrl), null, "fallback URL and recorded remote ID must match");
assert.equal(shouldKeepPublishedVideoAfterMediaPurge(mismatchedUrl, true), false);

const invalidId = {
  ...confirmed,
  metadata: {
    ...confirmed.metadata,
    youtubePublishedVideoId: "not a video id",
  },
};
assert.equal(getConfirmedYoutubeFallbackId(invalidId), null);

const notPublished = { ...confirmed, published: false };
assert.equal(shouldKeepPublishedVideoAfterMediaPurge(notPublished, true), false);

const nonYoutubeUrl = {
  ...confirmed,
  metadata: {
    ...confirmed.metadata,
    youtubePublishedUrl: "https://not-youtube.test/watch?v=5pob7O7rLnU",
  },
};
assert.equal(getConfirmedYoutubeFallbackId(nonYoutubeUrl), null);

const restorableGeneral = {
  published: false,
  metadata: {
    generator: "zikr_internal_video_factory",
    mediaState: "purged",
    mediaPurgedFromPublished: true,
    audience: "general",
    automatedVideoQa: { status: "passed" },
  },
};
assert.equal(shouldRestorePurgedPublishedVideo(restorableGeneral), true);

const restorableKids = {
  published: false,
  metadata: {
    ...restorableGeneral.metadata,
    audience: "kids",
    kidsVideoQaStatus: "passed",
  },
};
assert.equal(shouldRestorePurgedPublishedVideo(restorableKids), true);

const kidsQaBlocked = {
  published: false,
  metadata: {
    ...restorableKids.metadata,
    kidsVideoQaStatus: "revalidation_required",
  },
};
assert.equal(shouldRestorePurgedPublishedVideo(kidsQaBlocked), false, "kids videos without passed kids QA must remain hidden");

assert.equal(
  shouldRestorePurgedPublishedVideo({
    published: false,
    metadata: { ...restorableGeneral.metadata, mediaPurgedFromPublished: false },
  }),
  false,
  "videos that were not public before purge must not be auto-restored",
);
assert.equal(
  shouldRestorePurgedPublishedVideo({ published: true, metadata: restorableGeneral.metadata }),
  false,
  "already-public catalog rows do not need a restoration transition",
);
assert.equal(
  shouldRestorePurgedPublishedVideo({
    published: false,
    metadata: { ...restorableGeneral.metadata, audience: "unknown" },
  }),
  false,
  "unknown audience classifications must fail closed",
);

const generatedMustWin = {
  metadata: {
    generator: "zikr_internal_video_factory",
    generatedVideoUrl: "https://res.cloudinary.com/dcuveyab9/video/upload/auto-final-render.mp4",
    sourceVideoUrl: "https://res.cloudinary.com/dcuveyab9/video/upload/source-clip.mp4",
  },
};
assert.equal(
  resolveVideoMediaUrl(generatedMustWin),
  "https://res.cloudinary.com/dcuveyab9/video/upload/auto-final-render.mp4",
  "internal video playback must prefer the finished render over its source clip",
);

const socialPublisher = stripComments(readFileSync("src/features/social/services/social-publishing.ts", "utf8"));
assert.ok(socialPublisher.includes("shouldRestorePurgedPublishedVideo(row)"), "confirmed YouTube sync must consult the prior-publication and QA recovery gate");
assert.ok(socialPublisher.includes("published: true"), "eligible late YouTube fallback sync must restore the previously public catalog row");


const generalVideoService = stripComments(readFileSync("src/features/videos/services/videos.ts", "utf8"));
const generalVideoDetailStart = generalVideoService.indexOf("export async function getVideoBySlug");
const generalVideoDetailEnd = generalVideoService.indexOf("function hasPassedKidsVideoQa", generalVideoDetailStart);
assert.ok(generalVideoDetailStart >= 0 && generalVideoDetailEnd > generalVideoDetailStart);
assert.match(generalVideoService.slice(generalVideoDetailStart, generalVideoDetailEnd), /cache: "no-store"/, "public video details must not remain cached after moderation or publication changes");
const kidsVideoService = stripComments(readFileSync("src/features/videos/services/videos.ts", "utf8"));
const kidsVideoSocialDetailService = stripComments(readFileSync("src/features/social/services/kids-video-social-detail.ts", "utf8"));
const kidsListStart = kidsVideoService.indexOf("export async function getKidsGeneratedVideos");
const kidsListEnd = kidsVideoService.indexOf("export async function getKidsGeneratedVideoBySlug", kidsListStart);
assert.ok(kidsListStart >= 0 && kidsListEnd > kidsListStart, "Kids video list query must remain in its dedicated service");
assert.ok(kidsVideoSocialDetailService.includes("classifyKidsVideoGenerationRequestId"), "Kids detail publication status must use the shared request-ID classifier");
const kidsListSource = kidsVideoService.slice(kidsListStart, kidsListEnd);
for (const filter of [
  "published=eq.true",
  "metadata->>audience=eq.kids",
  "metadata->>generator=eq.zikr_internal_video_factory",
  "metadata->>kidsVideoQaStatus=eq.passed",
  "metadata->automatedVideoQa->>status=eq.passed",
]) {
  assert.ok(kidsListSource.includes(filter), "Kids list must apply the " + filter + " eligibility filter before its row limit");
}
assert.ok(kidsListSource.includes('{ cache: "no-store" }'), "Kids publication changes must not remain hidden behind the generic 15-minute Supabase read cache");
assert.ok(
  kidsListSource.indexOf("metadata->automatedVideoQa->>status=eq.passed") < kidsListSource.indexOf("&order=created_at.desc&limit="),
  "QA eligibility must be applied by PostgREST before the candidate limit so rejected rows cannot crowd out valid episodes",
);

console.log("Purged video YouTube fallback contract tests passed.");


test("exact Supabase inventory counts require a numeric Content-Range", async () => {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.SUPABASE_URL;
  const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_URL = "https://supabase.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role";

  try {
    globalThis.fetch = (async (input, init) => {
      assert.equal(String(input), "https://supabase.test/rest/v1/social_publish_queue?select=id&limit=1");
      assert.equal(init?.method, "HEAD");
      const headers = new Headers(init?.headers);
      assert.equal(headers.get("prefer"), "count=exact");
      assert.equal(headers.get("range"), "0-0");
      return new Response(null, { status: 200, headers: { "content-range": "0-0/1001" } });
    }) as typeof fetch;
    assert.equal(await supabaseServerAdminExactCount("social_publish_queue"), 1001);

    globalThis.fetch = (async () => new Response(null, { status: 200 })) as typeof fetch;
    await assert.rejects(
      () => supabaseServerAdminExactCount("social_publish_queue"),
      /exact Content-Range/,
      "a missing count header must never be interpreted as a one-row table",
    );
    await assert.rejects(
      () => supabaseServerAdminExactCount("social_publish_queue;drop"),
      /Invalid table name/,
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalKey;
  }
});


test("catalog thumbnails follow confirmed YouTube ID changes without replacing custom artwork", () => {
  const oldId = "oldVideo123";
  const nextId = "newVideo999";
  const oldThumbnail = "https://img.youtube.com/vi/" + oldId + "/hqdefault.jpg";
  const nextThumbnail = "https://i.ytimg.com/vi/" + nextId + "/hqdefault.jpg";
  const customThumbnail = "https://res.cloudinary.com/zikr/image/upload/custom-poster.jpg";

  assert.equal(
    resolveCatalogThumbnail(oldThumbnail, nextId, "/branding/og-image.jpg"),
    nextThumbnail,
    "a queue-confirmed republish must replace a stale YouTube thumbnail",
  );
  assert.equal(
    resolveCatalogThumbnail(oldThumbnail, null, "/branding/og-image.jpg"),
    "/branding/og-image.jpg",
    "a confirmed deletion without a newer publication must not retain the deleted video's thumbnail",
  );
  assert.equal(
    resolveCatalogThumbnail("/branding/og-image.jpg", nextId, "/branding/og-image.jpg"),
    nextThumbnail,
    "a neutral placeholder must yield to a confirmed YouTube publication",
  );
  assert.equal(
    resolveCatalogThumbnail(customThumbnail, nextId, "/branding/og-image.jpg"),
    customThumbnail,
    "custom Cloudinary artwork must remain untouched",
  );
  assert.equal(
    resolveCatalogThumbnail(nextThumbnail, nextId, "/branding/og-image.jpg"),
    nextThumbnail,
    "a thumbnail already matching the confirmed ID must be preserved",
  );
  assert.equal(
    resolveCatalogThumbnail("https://i.ytimg.com/vi/otherVideo9/hqdefault.jpg", nextId, "/branding/og-image.jpg"),
    "https://i.ytimg.com/vi/newVideo999/hqdefault.jpg",
    "a mismatched YouTube-derived thumbnail must not survive catalog reconciliation",
  );
});
