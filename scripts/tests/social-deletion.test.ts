import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import assert from "node:assert/strict";
import { deleteSocialPlatformPost } from "../../src/features/social/services/social-deletion";
import { claimSocialQueuePlatformDeletion, mergeSocialQueueMetadata, patchSocialQueueMetadataWithCas } from "../../src/features/social/services/social-queue-metadata";
import { LOCAL_SOCIAL_QUEUE_DELETE_BATCH_LIMIT, canDeleteLocalSocialQueueItem } from "../../src/features/social/services/platform-availability";
import { readBoundedJsonBody } from "../../src/lib/request/bounded-json-body";
import { buildNextRowVersionUpdatedAt } from "../../src/lib/supabase/row-version";
import { hasSocialPlatformResultLedger, isSocialPlatformDeliveryActive, isSocialPlatformDeletionCurrent } from "../../src/features/social/services/social-deletion-visibility";

const socialClient = stripComments(readFileSync("src/app/(ar)/admin/social/social-client.tsx", "utf8"));
// The confirmation is now the shared dialog, not a window.confirm: it names the
// post, the platform and the date, and it states what stays behind.
assert.match(
  socialClient,
  /<DeletePostDialog[\s\S]*?options=\{deleteOptionsFor\(deleteTarget, deleteScope\)\}/,
  "the admin remote-delete confirmation must be the shared dialog that names the post, the platform and the date",
);
assert.ok(
  socialClient.includes("نسخة ZIKR من الفيديو وسجل النشر وسجل التدقيق تبقى محفوظة"),
  "the confirmation must state that the internal ZIKR copy is retained",
);
assert.ok(
  !/window\.confirm\(`تأكيد الحذف النهائي/.test(socialClient),
  "the delete must not fall back to a window.confirm that cannot name the platform, the title and the date",
);

const youtubeEnv = {
  YOUTUBE_CLIENT_ID: "client-id",
  YOUTUBE_CLIENT_SECRET: "client-secret",
  YOUTUBE_REFRESH_TOKEN: "legacy-environment-refresh-token",
};
// This injected resolver models a future, separately approved delete-only credential.
// Production upload/read credentials intentionally reject delete scopes; the admin UI keeps
// YouTube deletion disabled until a dedicated credential flow is approved.
const resolveStoredYouTubeRefreshToken = async () => "private-refresh-token";

let youtubeDeleteRequests = 0;
const youtubeFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  if (url.includes("oauth2.googleapis.com/token")) {
    assert.equal(init?.method, "POST");
    assert.equal(new URLSearchParams(init?.body as string).get("refresh_token"), "private-refresh-token", "delete flow must prefer the stored OAuth credential over the legacy environment token");
    return new Response(JSON.stringify({
      access_token: "private-access-token",
      scope: "https://www.googleapis.com/auth/youtube.force-ssl",
    }), { status: 200 });
  }
  youtubeDeleteRequests += 1;
  assert.equal(init?.method, "DELETE");
  assert.equal(new URL(url).searchParams.get("id"), "FKQ4tsQOtTs");
  assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer private-access-token");
  return new Response(null, { status: 204 });
};
const youtubeDeleted = await deleteSocialPlatformPost("youtube", "FKQ4tsQOtTs", {
  env: youtubeEnv,
  fetcher: youtubeFetch,
  resolveYouTubeRefreshToken: resolveStoredYouTubeRefreshToken,
});
assert.equal(youtubeDeleted.platform, "youtube");
assert.equal(youtubeDeleted.remoteId, "FKQ4tsQOtTs");
assert.equal(youtubeDeleteRequests, 1);
assert.equal(JSON.stringify(youtubeDeleted).includes("private-access-token"), false);
assert.equal(JSON.stringify(youtubeDeleted).includes("private-refresh-token"), false);

const missingScopeFetch: typeof fetch = async (input) => {
  assert.ok(String(input).includes("oauth2.googleapis.com/token"));
  return new Response(JSON.stringify({
    access_token: "private-access-token",
    scope: "https://www.googleapis.com/auth/youtube.upload",
  }), { status: 200 });
};
await assert.rejects(
  () => deleteSocialPlatformPost("youtube", "FKQ4tsQOtTs", { env: youtubeEnv, fetcher: missingScopeFetch, resolveYouTubeRefreshToken: resolveStoredYouTubeRefreshToken }),
  /youtube.force-ssl/,
);

let missingScopeDeleteRequests = 0;
const absentScopeFetch: typeof fetch = async (input, init) => {
  if (String(input).includes("oauth2.googleapis.com/token")) {
    return new Response(JSON.stringify({ access_token: "private-access-token" }), { status: 200 });
  }
  if (init?.method === "DELETE") missingScopeDeleteRequests += 1;
  return new Response(null, { status: 204 });
};
await assert.rejects(
  () => deleteSocialPlatformPost("youtube", "FKQ4tsQOtTs", { env: youtubeEnv, fetcher: absentScopeFetch, resolveYouTubeRefreshToken: resolveStoredYouTubeRefreshToken }),
  /لم يُثبت رمز YouTube صلاحية الحذف المطلوبة/,
);
assert.equal(missingScopeDeleteRequests, 0, "A token response without explicit scope evidence must never trigger remote deletion.");

const deniedYoutubeFetch: typeof fetch = async (input) => {
  if (String(input).includes("oauth2.googleapis.com/token")) {
    return new Response(JSON.stringify({ access_token: "private-access-token", scope: "https://www.googleapis.com/auth/youtube.force-ssl" }), { status: 200 });
  }
  return new Response(JSON.stringify({ error: { code: 403 } }), { status: 403 });
};
await assert.rejects(
  () => deleteSocialPlatformPost("youtube", "FKQ4tsQOtTs", { env: youtubeEnv, fetcher: deniedYoutubeFetch, resolveYouTubeRefreshToken: resolveStoredYouTubeRefreshToken }),
  /رفض YouTube الحذف/,
);

await assert.rejects(
  () => deleteSocialPlatformPost("youtube", "not-a-video-id", { env: youtubeEnv, fetcher: youtubeFetch }),
  /معرّف فيديو YouTube غير صالح/,
);

let facebookDeleteRequests = 0;
const facebookFetch: typeof fetch = async (input, init) => {
  facebookDeleteRequests += 1;
  assert.ok(String(input).includes("/v26.0/122133266355285939"));
  assert.equal(init?.method, "DELETE");
  assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer private-facebook-token");
  return new Response(JSON.stringify({ success: true }), { status: 200 });
};
const facebookDeleted = await deleteSocialPlatformPost("facebook_reels", "122133266355285939", {
  env: { FACEBOOK_GRAPH_API_VERSION: "v26.0" },
  fetcher: facebookFetch,
  getFacebookCredentials: async () => ({
    pageId: "123456789",
    accessToken: "private-facebook-token",
    isEnabled: true,
  }),
});
assert.equal(facebookDeleted.platform, "facebook_reels");
assert.equal(facebookDeleteRequests, 1);
assert.equal(JSON.stringify(facebookDeleted).includes("private-facebook-token"), false);

await assert.rejects(
  () => deleteSocialPlatformPost("facebook", "1234567890123456", {
    env: { FACEBOOK_GRAPH_API_VERSION: "v26.0" },
    fetcher: facebookFetch,
    getFacebookCredentials: async () => ({
      pageId: "123456789",
      accessToken: "private-facebook-token",
      isEnabled: false,
    }),
  }),
  /اتصال صفحة Facebook غير مفعّل/,
);

const deniedFacebookFetch: typeof fetch = async () =>
  new Response(JSON.stringify({ error: { code: 200, message: "permission denied" } }), { status: 200 });
await assert.rejects(
  () => deleteSocialPlatformPost("facebook_reels", "122133266355285939", {
    env: { FACEBOOK_GRAPH_API_VERSION: "v26.0" },
    fetcher: deniedFacebookFetch,
    getFacebookCredentials: async () => ({
      pageId: "123456789",
      accessToken: "private-facebook-token",
      isEnabled: true,
    }),
  }),
  /pages_manage_posts/,
);

await assert.rejects(
  () => deleteSocialPlatformPost("facebook_reels", "invalid-id", {
    env: { FACEBOOK_GRAPH_API_VERSION: "v26.0" },
    fetcher: facebookFetch,
    getFacebookCredentials: async () => ({
      pageId: "123456789",
      accessToken: "private-facebook-token",
      isEnabled: true,
    }),
  }),
  /معرّف منشور Facebook غير صالح/,
);

console.log("Social remote deletion tests passed.");

const deletionQueueRow: {
  id: string;
  status: string;
  video_url: string | null;
  metadata: Record<string, unknown>;
  published_at: string | null;
  updated_at: string;
} = {
  id: "queue-delete-1",
  status: "published",
  video_url: "https://cdn.example.test/published.mp4",
  metadata: {
    platformResults: { youtube: { ok: true, remoteId: "youtube-remote-1" } },
    platformDeletions: {},
  },
  published_at: "2026-11-12T17:00:00.000Z",
  updated_at: "2026-11-12T18:00:00.000Z",
};
const deletionClaimCalls: Array<{ path: string; init?: RequestInit }> = [];
const deletionClaimRequest = async <T>(path: string, init?: RequestInit): Promise<T> => {
  deletionClaimCalls.push({ path, init });
  if (!init) return [{ ...deletionQueueRow, metadata: { ...deletionQueueRow.metadata } }] as T;
  if (init.method !== "PATCH") throw new Error("Unexpected deletion-claim method.");
  const expectedVersion = encodeURIComponent(deletionQueueRow.updated_at);
  if (!path.includes("updated_at=eq." + expectedVersion)) return [] as T;
  const payload = JSON.parse(String(init.body)) as { metadata: Record<string, unknown>; updated_at: string };
  deletionQueueRow.metadata = payload.metadata;
  deletionQueueRow.updated_at = payload.updated_at;
  return [{ id: deletionQueueRow.id }] as T;
};
const deletionClaimInput = {
  id: deletionQueueRow.id,
  expectedStatus: "published",
  expectedVideoUrl: deletionQueueRow.video_url,
  expectedRemoteId: "youtube-remote-1",
  platform: "youtube",
  now: new Date("2026-11-12T18:00:00.000Z"),
};
const deletionClaimRequestTyped = deletionClaimRequest as typeof import("../../src/lib/supabase/admin-rest").supabaseServerAdminRequest;
assert.equal(
  await claimSocialQueuePlatformDeletion(deletionClaimInput, deletionClaimRequestTyped),
  "claimed",
  "the first administrator must atomically reserve the platform deletion before calling the provider",
);
assert.equal(
  await claimSocialQueuePlatformDeletion(deletionClaimInput, deletionClaimRequestTyped),
  "in_progress",
  "a concurrent administrator must observe the reservation and must not send a second provider delete",
);
const expiredDeletionClaimRow: typeof deletionQueueRow = {
  ...deletionQueueRow,
  updated_at: "2026-11-12T18:00:00.000Z",
  metadata: {
    platformResults: { youtube: { ok: true, remoteId: "youtube-remote-1" } },
    platformDeletions: { youtube: { status: "deleting", remoteId: "youtube-remote-1", attemptedAt: "2026-11-12T17:45:00.000Z" } },
  },
};
const expiredDeletionClaimRequest = async <T>(path: string, init?: RequestInit): Promise<T> => {
  if (!init) return [{ ...expiredDeletionClaimRow }] as T;
  if (init.method !== "PATCH") throw new Error("Unexpected expired deletion-claim method.");
  const expectedVersion = encodeURIComponent(expiredDeletionClaimRow.updated_at);
  if (!path.includes("updated_at=eq." + expectedVersion)) return [] as T;
  const payload = JSON.parse(String(init.body)) as { metadata: Record<string, unknown>; updated_at: string };
  expiredDeletionClaimRow.metadata = payload.metadata;
  expiredDeletionClaimRow.updated_at = payload.updated_at;
  return [{ id: expiredDeletionClaimRow.id }] as T;
};
assert.equal(
  await claimSocialQueuePlatformDeletion(deletionClaimInput, expiredDeletionClaimRequest as typeof import("../../src/lib/supabase/admin-rest").supabaseServerAdminRequest),
  "claimed",
  "a deletion claim whose timestamp is older than the lease must be safely reclaimable after a crashed request",
);

const invalidDeletionClaimRow = {
  ...deletionQueueRow,
  metadata: {
    platformResults: { youtube: { ok: true, remoteId: "youtube-remote-1" } },
    platformDeletions: { youtube: { status: "deleting", remoteId: "youtube-remote-1", attemptedAt: "not-a-timestamp" } },
  },
};
let invalidDeletionPatchCalls = 0;
const invalidDeletionClaimRequest = async <T>(_path: string, init?: RequestInit): Promise<T> => {
  if (init?.method === "PATCH") invalidDeletionPatchCalls += 1;
  return [{ ...invalidDeletionClaimRow }] as T;
};
assert.equal(
  await claimSocialQueuePlatformDeletion(deletionClaimInput, invalidDeletionClaimRequest as typeof import("../../src/lib/supabase/admin-rest").supabaseServerAdminRequest),
  "in_progress",
  "a deleting reservation with an invalid timestamp must fail closed rather than risk a duplicate remote delete",
);
assert.equal(invalidDeletionPatchCalls, 0, "invalid lease timestamps must never be reclaimed automatically");

assert.equal(
  deletionClaimCalls.filter((call) => call.init?.method === "PATCH").length,
  1,
  "only one competing deletion request may acquire the row-version reservation",
);
assert.equal(
  ((deletionQueueRow.metadata.platformDeletions as Record<string, Record<string, unknown>>).youtube).status,
  "deleting",
  "the durable reservation must remain until the provider outcome is persisted",
);

const alreadyDeletedRequest = async <T>(): Promise<T> => [{
  ...deletionQueueRow,
  metadata: {
    platformResults: { youtube: { ok: true, remoteId: "youtube-remote-1" } },
    platformDeletions: { youtube: { status: "deleted", remoteId: "youtube-remote-1" } },
  },
}] as T;
assert.equal(
  await claimSocialQueuePlatformDeletion(deletionClaimInput, alreadyDeletedRequest as typeof import("../../src/lib/supabase/admin-rest").supabaseServerAdminRequest),
  "already_deleted",
  "a confirmed remote deletion must never be claimed again",
);

const legacyDeletedLaterDeliveryRow = {
  ...deletionQueueRow,
  published_at: "2026-11-13T10:00:00.000Z",
  updated_at: "2026-11-13T11:00:00.000Z",
  metadata: {
    platformResults: { youtube: { ok: true, remoteId: "youtube-remote-2" } },
    platformDeletions: {
      youtube: { status: "deleted", deletedAt: "2026-11-12T10:00:00.000Z" },
    },
  },
};
const legacyDeletionPayloads: Array<{ metadata: Record<string, unknown>; updated_at: string }> = [];
const legacyDeletionRequest = async <T>(_path: string, init?: RequestInit): Promise<T> => {
  if (!init) return [{ ...legacyDeletedLaterDeliveryRow }] as T;
  if (init.method !== "PATCH") throw new Error("Unexpected legacy deletion-claim method.");
  legacyDeletionPayloads.push(JSON.parse(String(init.body)) as { metadata: Record<string, unknown>; updated_at: string });
  return [{ id: legacyDeletedLaterDeliveryRow.id }] as T;
};
assert.equal(
  await claimSocialQueuePlatformDeletion(
    {
      ...deletionClaimInput,
      expectedRemoteId: "youtube-remote-2",
      now: new Date("2026-11-13T12:00:00.000Z"),
    },
    legacyDeletionRequest as typeof import("../../src/lib/supabase/admin-rest").supabaseServerAdminRequest,
  ),
  "claimed",
  "a legacy deletion without a remote ID must not block a later delivery whose published_at is newer than deletedAt",
);
assert.equal(
  (legacyDeletionPayloads[0]?.metadata.platformDeletions as Record<string, Record<string, unknown>>).youtube.remoteId,
  "youtube-remote-2",
  "the replacement deletion lease must bind to the new provider ID",
);
assert.equal(
  isSocialPlatformDeletionCurrent(
    { status: "deleted", deletedAt: "2026-11-12T10:00:00.000Z" },
    "youtube-remote-2",
    "2026-11-13T10:00:00.000Z",
  ),
  false,
  "a newer delivery must supersede a legacy deletion record without a provider ID",
);
assert.equal(
  isSocialPlatformDeletionCurrent(
    { status: "deleted", deletedAt: "2026-11-12T10:00:00.000Z" },
    "youtube-remote-2",
    null,
  ),
  true,
  "missing publication time must fail closed for an ambiguous legacy deletion record",
);

const currentFacebookDelivery = {
  platformResults: { facebook: { platform: "facebook", ok: true, remoteId: "facebook-remote-current" } },
};
assert.equal(isSocialPlatformDeliveryActive(currentFacebookDelivery, "facebook", "2026-11-15T10:00:00.000Z"), true);
assert.equal(
  isSocialPlatformDeliveryActive({
    platformResults: { facebook: { platform: "facebook", ok: true, remoteId: "   " } },
  }, "facebook", "2026-11-15T10:00:00.000Z"),
  false,
  "whitespace-only remote IDs must not count as confirmed provider delivery",
);
assert.equal(
  isSocialPlatformDeliveryActive({
    ...currentFacebookDelivery,
    platformDeletions: {
      facebook: { status: "deleted", remoteId: "facebook-remote-current", deletedAt: "2026-11-15T10:30:00.000Z" },
    },
  }, "facebook", "2026-11-15T10:00:00.000Z"),
  false,
  "a confirmed deletion must remove the current remote post from active delivery",
);
assert.equal(
  isSocialPlatformDeliveryActive({
    ...currentFacebookDelivery,
    platformDeletions: {
      facebook: { status: "deleted", remoteId: "facebook-remote-old", deletedAt: "2026-11-15T10:30:00.000Z" },
    },
  }, "facebook", "2026-11-15T10:00:00.000Z"),
  true,
  "a deletion marker for an older remote ID must not hide the current post",
);
assert.equal(
  isSocialPlatformDeliveryActive({
    ...currentFacebookDelivery,
    manualReconciliationPlatforms: ["facebook"],
  }, "facebook", "2026-11-15T10:00:00.000Z"),
  false,
  "manual reconciliation holds must not count as confirmed live delivery",
);
assert.equal(hasSocialPlatformResultLedger({ platformResults: {} }), false);
assert.equal(hasSocialPlatformResultLedger({ platformResults: [{ platform: "facebook", ok: true, remoteId: "facebook-1" }] }), true);
assert.equal(hasSocialPlatformResultLedger({ platformResults: "malformed" }), true);


const staleQueueRow = {
  ...deletionQueueRow,
  metadata: {
    platformResults: { youtube: { ok: true, remoteId: "youtube-remote-1" } },
    platformDeletions: {},
  },
  updated_at: "2026-11-12T18:00:00.000Z",
};
const staleClaimRequest = async <T>(path: string, init?: RequestInit): Promise<T> => {
  if (!init) return [{ ...staleQueueRow, metadata: { ...staleQueueRow.metadata } }] as T;
  staleQueueRow.updated_at = "2026-11-12T18:00:00.010Z";
  return [] as T;
};
assert.equal(
  await claimSocialQueuePlatformDeletion(deletionClaimInput, staleClaimRequest as typeof import("../../src/lib/supabase/admin-rest").supabaseServerAdminRequest),
  "stale",
  "a concurrent queue edit must win the CAS and prevent a remote deletion from starting",
);




const mismatchedRemoteIdRow = {
  ...deletionQueueRow,
  metadata: {
    platformResults: { youtube: { ok: true, remoteId: "youtube-remote-2" } },
    platformDeletions: {},
  },
};
let mismatchedRemoteIdPatchCalls = 0;
const mismatchedRemoteIdRequest = async <T>(_path: string, init?: RequestInit): Promise<T> => {
  if (init?.method === "PATCH") mismatchedRemoteIdPatchCalls += 1;
  return [{ ...mismatchedRemoteIdRow }] as T;
};
assert.equal(
  await claimSocialQueuePlatformDeletion(
    deletionClaimInput,
    mismatchedRemoteIdRequest as typeof import("../../src/lib/supabase/admin-rest").supabaseServerAdminRequest,
  ),
  "stale",
  "a changed successful provider ID must stop deletion before any remote provider call can be made",
);
assert.equal(mismatchedRemoteIdPatchCalls, 0, "a stale provider ID must not acquire a deletion lease");

const crossPlatformRemoteIdRow = {
  ...deletionQueueRow,
  metadata: {
    platformResults: {
      youtube: { platform: "facebook", ok: true, remoteId: "youtube-remote-1" },
    },
    platformDeletions: {},
  },
};
let crossPlatformDeletionPatchCalls = 0;
const crossPlatformDeletionRequest = async <T>(_path: string, init?: RequestInit): Promise<T> => {
  if (init?.method === "PATCH") crossPlatformDeletionPatchCalls += 1;
  return [{ ...crossPlatformRemoteIdRow }] as T;
};
assert.equal(
  await claimSocialQueuePlatformDeletion(
    deletionClaimInput,
    crossPlatformDeletionRequest as typeof import("../../src/lib/supabase/admin-rest").supabaseServerAdminRequest,
  ),
  "stale",
  "an object-keyed result that explicitly names another provider must never authorize deletion on the requested platform",
);
assert.equal(
  crossPlatformDeletionPatchCalls,
  0,
  "cross-platform provider metadata must be rejected before acquiring a deletion lease",
);

let crossPlatformMetadataPatchCalls = 0;
const crossPlatformMetadataRequest = async <T>(_path: string, init?: RequestInit): Promise<T> => {
  if (init?.method === "PATCH") crossPlatformMetadataPatchCalls += 1;
  return [{ ...crossPlatformRemoteIdRow }] as T;
};
assert.equal(
  await patchSocialQueueMetadataWithCas({
    id: deletionQueueRow.id,
    expectedStatus: "published",
    expectedVideoUrl: deletionQueueRow.video_url,
    expectedPlatformRemoteId: { platform: "youtube", remoteId: "youtube-remote-1" },
    patch: { platformDeletions: { youtube: { status: "deleted", remoteId: "youtube-remote-1" } } },
  }, crossPlatformMetadataRequest as typeof import("../../src/lib/supabase/admin-rest").supabaseServerAdminRequest),
  false,
  "metadata CAS must not attach a provider result to a platform key whose explicit result platform disagrees",
);
assert.equal(
  crossPlatformMetadataPatchCalls,
  0,
  "cross-platform provider metadata must block the metadata PATCH",
);


const duplicatePlatformRemoteIdRow = {
  ...deletionQueueRow,
  metadata: {
    platformResults: [
      { platform: "youtube", ok: true, remoteId: "youtube-remote-1" },
      { platform: "youtube", ok: true, remoteId: "youtube-remote-2" },
    ],
    platformDeletions: {},
  },
};
let duplicatePlatformDeletionPatchCalls = 0;
const duplicatePlatformDeletionRequest = async <T>(_path: string, init?: RequestInit): Promise<T> => {
  if (init?.method === "PATCH") duplicatePlatformDeletionPatchCalls += 1;
  return [{ ...duplicatePlatformRemoteIdRow }] as T;
};
assert.equal(
  await claimSocialQueuePlatformDeletion(
    deletionClaimInput,
    duplicatePlatformDeletionRequest as typeof import("../../src/lib/supabase/admin-rest").supabaseServerAdminRequest,
  ),
  "stale",
  "duplicate legacy entries for one provider make the result ledger ambiguous and must never authorize remote deletion",
);
assert.equal(
  duplicatePlatformDeletionPatchCalls,
  0,
  "an ambiguous duplicate provider ledger must be rejected before acquiring a deletion lease",
);

let duplicatePlatformMetadataPatchCalls = 0;
const duplicatePlatformMetadataRequest = async <T>(_path: string, init?: RequestInit): Promise<T> => {
  if (init?.method === "PATCH") duplicatePlatformMetadataPatchCalls += 1;
  return [{ ...duplicatePlatformRemoteIdRow }] as T;
};
assert.equal(
  await patchSocialQueueMetadataWithCas({
    id: deletionQueueRow.id,
    expectedStatus: "published",
    expectedVideoUrl: deletionQueueRow.video_url,
    expectedPlatformRemoteId: { platform: "youtube", remoteId: "youtube-remote-1" },
    patch: { platformDeletions: { youtube: { status: "deleted", remoteId: "youtube-remote-1" } } },
  }, duplicatePlatformMetadataRequest as typeof import("../../src/lib/supabase/admin-rest").supabaseServerAdminRequest),
  false,
  "metadata CAS must reject duplicate legacy provider results instead of recording a deletion against an ambiguous ledger",
);
assert.equal(
  duplicatePlatformMetadataPatchCalls,
  0,
  "an ambiguous duplicate provider ledger must block the metadata PATCH",
);


const previousRemoteDeletionRow = {
  ...deletionQueueRow,
  metadata: {
    platformResults: { youtube: { ok: true, remoteId: "youtube-remote-2" } },
    platformDeletions: { youtube: { status: "deleted", remoteId: "youtube-remote-1" } },
  },
};
const replacementDeletionPayloads: Array<{ metadata: Record<string, unknown>; updated_at: string }> = [];
const replacementDeletionRequest = async <T>(_path: string, init?: RequestInit): Promise<T> => {
  if (!init) return [{ ...previousRemoteDeletionRow }] as T;
  replacementDeletionPayloads.push(JSON.parse(String(init.body)) as { metadata: Record<string, unknown>; updated_at: string });
  return [{ id: previousRemoteDeletionRow.id }] as T;
};
assert.equal(
  await claimSocialQueuePlatformDeletion(
    { ...deletionClaimInput, expectedRemoteId: "youtube-remote-2" },
    replacementDeletionRequest as typeof import("../../src/lib/supabase/admin-rest").supabaseServerAdminRequest,
  ),
  "claimed",
  "a new successful provider ID may receive a new deletion claim without inheriting the old ID's terminal state",
);
const replacementDeletionPayload = replacementDeletionPayloads[0];
assert.ok(replacementDeletionPayload, "the new provider ID must be persisted in a deletion lease");
assert.equal(
  (replacementDeletionPayload.metadata.platformDeletions as Record<string, Record<string, unknown>>).youtube.remoteId,
  "youtube-remote-2",
  "the new deletion lease must store the exact provider ID it protects",
);

const preservedOldDeletion = mergeSocialQueueMetadata(
  { platformDeletions: { youtube: { status: "deleted", remoteId: "youtube-remote-1" } } },
  { platformDeletions: { youtube: { status: "failed", remoteId: "youtube-remote-1", error: "stale failure" } } },
);
assert.equal(
  (preservedOldDeletion.platformDeletions as Record<string, Record<string, unknown>>).youtube.status,
  "deleted",
  "a stale failure for the same provider ID must never overwrite a confirmed deletion",
);

let staleMetadataPatchCalls = 0;
const staleMetadataPatchRequest = async <T>(_path: string, init?: RequestInit): Promise<T> => {
  if (init?.method === "PATCH") staleMetadataPatchCalls += 1;
  return [{
    ...deletionQueueRow,
    metadata: { platformResults: { youtube: { ok: true, remoteId: "youtube-remote-2" } }, platformDeletions: {} },
  }] as T;
};
assert.equal(
  await patchSocialQueueMetadataWithCas({
    id: deletionQueueRow.id,
    expectedStatus: "published",
    expectedVideoUrl: deletionQueueRow.video_url,
    expectedPlatformRemoteId: { platform: "youtube", remoteId: "youtube-remote-1" },
    patch: { platformDeletions: { youtube: { status: "deleted", remoteId: "youtube-remote-1" } } },
  }, staleMetadataPatchRequest as typeof import("../../src/lib/supabase/admin-rest").supabaseServerAdminRequest),
  false,
  "a provider result must not be attached to a queue row after its successful remote ID changes",
);
assert.equal(staleMetadataPatchCalls, 0, "a mismatched provider ID must prevent the metadata PATCH");

assert.equal(LOCAL_SOCIAL_QUEUE_DELETE_BATCH_LIMIT, 50, "local queue cleanup must remain bounded to a small, auditable batch");

const safeFailedQueueItem = {
  status: "failed",
  target_platforms: ["facebook", "youtube"],
  error_message: "The providers rejected the requests.",
  metadata: {
    platformResults: {
      facebook: { ok: false, error: "Facebook rejected the post (HTTP 400)." },
      youtube: { ok: false, error: "YouTube rejected the video (HTTP 422)." },
    },
  },
};
assert.equal(
  canDeleteLocalSocialQueueItem(safeFailedQueueItem),
  true,
  "a wholly failed row with an explicit non-ambiguous failure for every target can be removed from the local queue",
);
assert.equal(
  canDeleteLocalSocialQueueItem({
    status: "failed",
    target_platforms: ["youtube"],
    error_message: null,
    metadata: { unavailablePlatforms: ["youtube"], platformResults: {} },
  }),
  true,
  "a target explicitly marked unavailable was never sent to a provider and may be cleaned up",
);
assert.equal(
  canDeleteLocalSocialQueueItem({
    status: "partial",
    target_platforms: ["facebook", "youtube"],
    error_message: "One provider failed.",
    metadata: {
      platformResults: {
        facebook: { ok: true, remoteId: "1234567890123456" },
        youtube: { ok: false, error: "HTTP 422 rejected." },
      },
    },
  }),
  false,
  "partial rows must retain their queue IDs even when one provider result failed",
);
assert.equal(
  canDeleteLocalSocialQueueItem({
    status: "failed",
    target_platforms: ["youtube"],
    error_message: null,
    metadata: { platformResults: { youtube: { ok: true, remoteId: "FKQ4tsQOtTs" } } },
  }),
  false,
  "a recorded successful remote post must never be orphaned by local queue cleanup",
);
assert.equal(
  canDeleteLocalSocialQueueItem({
    status: "failed",
    target_platforms: ["youtube"],
    error_message: "fetch failed",
    metadata: { platformResults: { youtube: { ok: false, error: "fetch failed", requiresReconciliation: true } } },
  }),
  false,
  "ambiguous provider outcomes must remain available for manual reconciliation",
);

assert.equal(
  canDeleteLocalSocialQueueItem({
    status: "failed",
    target_platforms: ["facebook"],
    error_message: null,
    metadata: {
      platformResults: {
        facebook: { ok: false, error: "Facebook rejected the post (HTTP 422)." },
        youtube: { ok: false, error: "YouTube rejected the request (HTTP 422).", remoteId: "FKQ4tsQOtTs" },
      },
    },
  }),
  false,
  "an unexpected legacy platform result with a remote ID must preserve the queue row even when ok is false",
);
assert.equal(
  canDeleteLocalSocialQueueItem({
    status: "failed",
    target_platforms: ["facebook"],
    error_message: null,
    metadata: {
      platformResults: {
        facebook: { ok: false, error: "Facebook rejected the post (HTTP 400)." },
        instagram: { ok: false, error: "Unsupported provider result." },
      },
    },
  }),
  false,
  "an unrecognized provider result must remain in the audit queue until its outcome is classified",
);
// tiktok is a supported provider now, so its result is classified rather than
// treated as an unknown one: a failed TikTok attempt with nothing else pending
// leaves the row deletable like any other classified failure.
assert.equal(
  canDeleteLocalSocialQueueItem({
    status: "failed",
    target_platforms: ["tiktok"],
    error_message: null,
    metadata: {
      platformResults: {
        tiktok: { ok: false, error: "TikTok rejected the post (HTTP 400)." },
      },
    },
  }),
  true,
  "a classified tiktok failure with no other target must not strand the row in the audit queue",
);

assert.equal(
  canDeleteLocalSocialQueueItem({
    status: "failed",
    target_platforms: ["youtube", "facebook"],
    error_message: null,
    metadata: { platformResults: { youtube: { ok: false, error: "HTTP 422 rejected." } } },
  }),
  false,
  "missing per-platform outcomes must fail closed instead of deleting an incomplete audit record",
);
assert.equal(
  canDeleteLocalSocialQueueItem({
    status: "failed",
    target_platforms: ["youtube"],
    error_message: null,
    metadata: { sourceMediaMissing: true, platformResults: { youtube: { ok: false, error: "HTTP 422 rejected." } } },
  }),
  false,
  "missing source media requires a separate reconciliation path and cannot be erased by queue cleanup",
);

const socialAdminRoute = stripComments(readFileSync("src/app/api/admin/social/route.ts", "utf8"));
assert.ok(socialAdminRoute.includes("readBoundedJsonBody(request)"), "social admin actions must parse a bounded JSON body");
assert.equal(socialAdminRoute.includes("request.json()"), false, "social admin actions must not buffer unbounded JSON");
assert.ok(
  socialAdminRoute.includes('!parsedBody.value || typeof parsedBody.value !== "object" || Array.isArray(parsedBody.value)'),
  "null, primitive and array request bodies must be rejected before reading action fields",
);
const nullSocialRequest = new Request("https://zikrmediaofficial.vercel.app/api/admin/social", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: "null",
});
const parsedNullSocialBody = await readBoundedJsonBody(nullSocialRequest);
assert.deepEqual(parsedNullSocialBody, { ok: true, value: null }, "JSON null must reach the route's explicit object guard");
const oversizedSocialRequest = new Request("https://zikrmediaofficial.vercel.app/api/admin/social", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ action: "retry_all_failed", padding: "x".repeat(20_000) }),
});
assert.deepEqual(
  await readBoundedJsonBody(oversizedSocialRequest),
  { ok: false, status: 413, error: "Request body is too large" },
  "social admin actions must reject oversized JSON before buffering it",
);
assert.match(socialAdminRoute, /getLocalSocialQueueDeletionBlockers/);
assert.match(socialAdminRoute, /confirmedNoRemotePublication/);
assert.match(socialAdminRoute, /expectedRemoteId:\s*remoteId/);
assert.match(socialAdminRoute, /isSocialPlatformDeletionCurrent\(previousDeletion,\s*remoteId,\s*item\.published_at\)/);
assert.equal((socialAdminRoute.match(/isSocialPlatformDeliveryActive\(/g) ?? []).length, 3);
assert.ok(socialAdminRoute.includes("hasSocialPlatformResultLedger(item.metadata)"));
assert.ok(socialAdminRoute.includes('!hasResultLedger && item.status === "published"'));

assert.doesNotMatch(socialAdminRoute, /previousDeletion\?\.status === "deleted" && \(!previousDeletedRemoteId/);
assert.match(socialAdminRoute, /expectedPlatformRemoteId:\s*\{\s*platform,\s*remoteId\s*\}/);
const remoteDeleteActionStart = socialAdminRoute.indexOf('if (action === "delete_published") {');
const remoteDeleteConfirmationGuard = socialAdminRoute.indexOf("if (body.confirmed !== true)", remoteDeleteActionStart);
const remoteDeletePlatformGuard = socialAdminRoute.indexOf(
  'if (requestedPlatforms.length === 0 || requestedPlatforms.includes("youtube"))',
  remoteDeleteActionStart,
);
const firstRemoteDeleteQueueRead = socialAdminRoute.indexOf("const selectedItems =", remoteDeleteActionStart);
const firstRemoteDeleteCall = socialAdminRoute.indexOf("deleteSocialPlatformPost(", remoteDeleteActionStart);
assert.ok(
  remoteDeleteActionStart >= 0 &&
    remoteDeleteConfirmationGuard > remoteDeleteActionStart &&
    remoteDeletePlatformGuard > remoteDeleteConfirmationGuard &&
    remoteDeletePlatformGuard < firstRemoteDeleteQueueRead &&
    firstRemoteDeleteCall > remoteDeletePlatformGuard,
  "the server must require explicit Facebook-only targets and reject YouTube before reading deletion candidates or calling a provider",
);
assert.match(
  stripComments(readFileSync("src/app/(ar)/admin/social/social-client.tsx", "utf8")),
  /JSON\.stringify\(\{ action: "delete_published", ids, platforms: requestedPlatforms, confirmed: true \}\)/,
  "the admin UI must send the server-validated confirmation only after its explicit confirmation dialog",
);
assert.match(socialAdminRoute, /updated_at=eq\.\$\{encodeURIComponent\(expectedUpdatedAt\)\}/);
assert.match(socialAdminRoute, /status=eq\.failed&updated_at=eq/);
assert.equal(
  (socialAdminRoute.match(/buildNextRowVersionUpdatedAt\(expectedUpdatedAt, now\)/g) ?? []).length,
  2,
  "both admin retry transitions must advance the exact row-version token used by their compare-and-set filters",
);
assert.doesNotMatch(socialAdminRoute, /updated_at:\s*new Date\(\)\.toISOString\(\)/,
  "admin queue CAS updates must not reuse the observed timestamp within the same millisecond");
assert.equal(
  buildNextRowVersionUpdatedAt("2026-11-13T01:30:00.123Z", new Date("2026-11-13T01:30:00.123Z")),
  "2026-11-13T01:30:00.124Z",
  "admin queue retry row versions must advance even when the write occurs in the same millisecond",
);
assert.match(
  socialAdminRoute,
  /retry_all_failed[\s\S]*?id=in\.\(.*?ids\.map\(encodeURIComponent\)/,
  "bulk retry must be scoped to the IDs shown in the admin queue",
);
assert.doesNotMatch(
  socialAdminRoute,
  /social_publish_queue\?status=in\.\(failed,partial\)&select=id[\s\S]*?method: "DELETE"/,
  "the API must not expose an unbounded failed/partial queue delete",
);
const socialAdminClient = stripComments(readFileSync("src/app/(ar)/admin/social/social-client.tsx", "utf8"));
assert.match(socialAdminClient, /localDeletable\.slice\(0, LOCAL_SOCIAL_QUEUE_DELETE_BATCH_LIMIT\)\.map\(item => item\.id\)/);
assert.match(socialAdminClient, /retryable\.map\(item => item\.id\)/);
assert.match(socialAdminClient, /حذف الفاشلة الآمنة/);
assert.match(socialAdminClient, /confirmedNoRemotePublication = true/);
assert.equal(
  canDeleteLocalSocialQueueItem({
    status: "failed",
    target_platforms: ["youtube"],
    error_message: null,
  }),
  false,
  "a failed queue row without metadata must be preserved because per-platform outcomes cannot be verified",
);

// Owner 47290609: the delete-safe-failed button showed 0/0 and was disabled, so the
// owner could not tell whether it works. It must stay clickable and explain itself.
const client = stripComments(readFileSync("src/app/(ar)/admin/social/social-client.tsx", "utf8"));
assert.ok(
  client.includes('disabled={busy}\n              onClick={() => void runAction("delete_failed")}'),
  "the delete-safe-failed button must not be disabled just because nothing is deletable",
);
assert.ok(
  client.includes("لا توجد سجلات فشل آمنة للحذف الآن (0 من 0)"),
  "clicking with nothing deletable must explain why instead of doing nothing",
);
assert.ok(
  client.indexOf('action === "delete_failed" && localDeletable.length === 0') < client.indexOf("let confirmedNoRemotePublication = false;"),
  "the empty-state message must run before any confirmation dialog",
);
// Owner 47278369/47290609: nothing stuck. Safe failed rows are removed by the worker
// after a day, with the same safety policy as the button and an audit entry.
import { AUTO_DELETE_SAFE_FAILED_AFTER_HOURS, AUTO_DELETE_SAFE_FAILED_BATCH_LIMIT, selectAutoDeletableSafeFailedRows } from "../../src/features/social/services/social-queue-auto-deletion";
const autoNow = new Date("2026-12-02T03:00:00Z");
const oldStamp = new Date(autoNow.getTime() - 30 * 60 * 60 * 1000).toISOString();
const freshStamp = new Date(autoNow.getTime() - 2 * 60 * 60 * 1000).toISOString();
const failedResult = { platformResults: { youtube: { ok: false, error: "Upload rejected by the platform: invalid request payload", remoteId: null } } };
const safeRow = { id: "safe", status: "failed", target_platforms: ["youtube"], metadata: failedResult, updated_at: oldStamp };
const candidates = [
  safeRow,
  { ...safeRow, id: "recent", updated_at: freshStamp },
  { ...safeRow, id: "partial", status: "partial" },
  { ...safeRow, id: "remote", metadata: { platformResults: { youtube: { ok: false, error: "Upload rejected by the platform: invalid request payload", remoteId: "yt-123" } } } },
  { ...safeRow, id: "noresult", metadata: { platformResults: {} } },
  { ...safeRow, id: "nostamp", updated_at: null },
];
assert.deepEqual(
  selectAutoDeletableSafeFailedRows(candidates, { now: autoNow }).map((row) => row.id),
  ["safe"],
  "only an old, fully failed row with a definite platform failure is auto-deletable",
);
assert.equal(AUTO_DELETE_SAFE_FAILED_AFTER_HOURS, 24);
assert.equal(
  selectAutoDeletableSafeFailedRows(Array.from({ length: 60 }, (_, index) => ({ ...safeRow, id: "s" + index })), { now: autoNow }).length,
  AUTO_DELETE_SAFE_FAILED_BATCH_LIMIT,
  "a single run must never delete more than the batch limit",
);
const socialWorker = stripComments(readFileSync("scripts/jobs/social-publishing.ts", "utf8"));
assert.match(socialWorker, /await deadLetterSafeFailedQueueRows\(\)/, "the social worker must dead-letter safe failed rows each pass");
assert.match(socialWorker, /action: "social\.queue\.dead_letter_failed"/, "dead-lettering must write its audit event");
assert.match(socialWorker, /&status=eq\.failed&updated_at=eq\./, "dead-lettering must use the same optimistic version check as the button");
// Nothing unpublished is ever deleted. The queue row is the only record that the work exists:
// a video that never published lives in its content_id and nowhere else.
assert.match(socialWorker, /status: "dead_letter"/, "a failed row that is not retried must move to dead letter, not disappear");
assert.doesNotMatch(
  socialWorker.slice(socialWorker.indexOf("export async function deadLetterSafeFailedQueueRows"), socialWorker.indexOf("export async function processSocialPublishQueue")),
  /method: "DELETE"/,
  "the failed-row sweep must never delete: an unpublished row is work that has not happened yet",
);
