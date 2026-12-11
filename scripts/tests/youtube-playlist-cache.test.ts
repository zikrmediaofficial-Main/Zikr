import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildYoutubeSyncAttemptState,
  claimYoutubeSyncAttempt,
  getCachedPlaylistsForChannel,
  normalizeCachedYoutubePlaylists,
} from "../../src/features/videos/integrations/youtube";

const normalized = normalizeCachedYoutubePlaylists([
  {
    id: "PL-valid",
    title: "  قائمة ZIKR  ",
    description: "وصف القائمة",
    thumbnailUrl: "https://i.ytimg.com/vi/example/default.jpg",
    itemCount: 12,
  },
  {
    id: "PL-valid",
    title: "Duplicate",
    description: "",
    thumbnailUrl: null,
    itemCount: 1,
  },
  { id: "", title: "Missing id" },
  { id: "PL-invalid-title", title: 42 },
  {
    id: "PL-invalid-url",
    title: "Safe title",
    thumbnailUrl: "javascript:alert(1)",
    itemCount: -1,
  },
]);

assert.deepEqual(normalized, [
  {
    id: "PL-valid",
    title: "قائمة ZIKR",
    description: "وصف القائمة",
    thumbnailUrl: "https://i.ytimg.com/vi/example/default.jpg",
    itemCount: 12,
  },
  {
    id: "PL-invalid-url",
    title: "Safe title",
    description: "",
    thumbnailUrl: null,
    itemCount: null,
  },
]);
assert.deepEqual(normalizeCachedYoutubePlaylists(null), []);
assert.deepEqual(normalizeCachedYoutubePlaylists({ items: [] }), []);

const priorChannelState = {
  channel_id: "UC-previous-channel",
  last_success_at: "2026-11-12T12:00:00.000Z",
  playlists: normalized,
};
assert.deepEqual(
  getCachedPlaylistsForChannel(priorChannelState, "UC-new-channel"),
  [],
  "a changed YouTube channel must not inherit the previous channel's playlist cache",
);
assert.deepEqual(
  getCachedPlaylistsForChannel(priorChannelState, "UC-previous-channel"),
  normalized,
  "the current channel must retain its own successful playlist cache",
);
const switchedChannelLock = buildYoutubeSyncAttemptState({
  channelId: "UC-new-channel",
  attemptedAt: "2026-11-13T12:00:00.000Z",
  nextAllowedSyncAt: "2026-11-13T12:10:00.000Z",
  lastSuccessAt: null,
  cachedPlaylists: getCachedPlaylistsForChannel(priorChannelState, "UC-new-channel"),
});
assert.equal(
  switchedChannelLock.last_success_at,
  null,
  "a channel change must not inherit the previous channel's successful sync timestamp",
);
assert.deepEqual(
  switchedChannelLock.playlists,
  [],
  "the sync lock must persist an empty cache before a new channel sync can fail",
);
const sameChannelLock = buildYoutubeSyncAttemptState({
  channelId: "UC-previous-channel",
  attemptedAt: "2026-11-13T12:00:00.000Z",
  nextAllowedSyncAt: "2026-11-13T12:10:00.000Z",
  lastSuccessAt: priorChannelState.last_success_at,
  cachedPlaylists: getCachedPlaylistsForChannel(priorChannelState, "UC-previous-channel"),
});
assert.equal(
  sameChannelLock.last_success_at,
  priorChannelState.last_success_at,
  "a same-channel sync attempt must preserve its last successful sync timestamp",
);
assert.deepEqual(
  sameChannelLock.playlists,
  normalized,
  "a same-channel sync attempt must preserve its last successful playlist cache",
);

let updateClaimCalls = 0;
let insertClaimCalls = 0;
const existingRowClaim = await claimYoutubeSyncAttempt({
  expectedUpdatedAt: "2026-11-13T12:00:00.000Z",
  update: async () => {
    updateClaimCalls += 1;
    return { data: { id: 1 }, error: null };
  },
  insert: async () => {
    insertClaimCalls += 1;
    return { data: { id: 1 }, error: null };
  },
});
assert.equal(existingRowClaim, true, "a matching row revision must acquire the sync claim");
assert.equal(updateClaimCalls, 1, "an existing singleton row must be claimed with compare-and-set");
assert.equal(insertClaimCalls, 0, "an existing singleton row must not be replaced by an upsert/insert");

const lostCompareAndSet = await claimYoutubeSyncAttempt({
  expectedUpdatedAt: "2026-11-13T12:00:00.000Z",
  update: async () => ({ data: null, error: null }),
  insert: async () => { throw new Error("insert must not run after a stale revision"); },
});
assert.equal(lostCompareAndSet, false, "a concurrent winner must prevent a second provider sync");

const duplicateFirstInsert = await claimYoutubeSyncAttempt({
  expectedUpdatedAt: null,
  update: async () => { throw new Error("update must not run when the singleton row is absent"); },
  insert: async () => ({ data: null, error: { code: "23505", message: "duplicate key" } }),
});
assert.equal(duplicateFirstInsert, false, "a concurrent first insert must be treated as a lost claim");

const claimFailure = Object.assign(new Error("database unavailable"), { code: "08006" });
await assert.rejects(
  () => claimYoutubeSyncAttempt({
    expectedUpdatedAt: "2026-11-13T12:00:00.000Z",
    update: async () => ({ data: null, error: claimFailure }),
    insert: async () => ({ data: null, error: null }),
  }),
  /database unavailable/,
  "unexpected claim errors must fail closed instead of starting a provider request",
);

const source = readFileSync("src/features/videos/integrations/youtube.ts", "utf8");
const migration = readFileSync(
  "supabase/migrations/20261113200000_youtube_sync_state_playlist_cache.sql",
  "utf8",
);

// The sync-state read is a PostgREST query string now (the hub read is cacheable),
// so the assertion matches the select list in that form; the column set it guards
// is unchanged.
assert.match(
  source,
  /select=id,channel_id,status,last_attempted_at,last_success_at,next_allowed_sync_at,last_error,updated_at,playlists/,
  "the sync-state read must include the persisted playlist snapshot",
);
assert.match(
  source,
  /playlists: health\.cachedPlaylists/,
  "cache hits and throttled/error responses must retain the last successful playlist snapshot",
);
assert.match(
  source,
  /lastAttemptedAt: sameChannel \? row\?\.last_attempted_at \?\? null : null/,
  "a channel change must not inherit the previous channel's sync cooldown",
);
assert.match(
  source,
  /status: 'ok',[\s\S]*?last_error: null, playlists \}/,
  "a successful sync must persist playlists with the cache TTL",
);
assert.match(
  migration,
  /ADD COLUMN IF NOT EXISTS playlists jsonb NOT NULL DEFAULT '\[\]'::jsonb/i,
  "the sync-state table must persist a non-null JSON playlist array",
);
assert.match(
  migration,
  /CHECK \(jsonb_typeof\(playlists\) = 'array'\)/i,
  "the playlist cache must remain a JSON array",
);


// The read takes an explicit cache flag now and scopes the channel in the query
// string; what it guards is unchanged: the profile row is filtered by external_id.
assert.ok(
  source.includes("async function readCachedChannel(channelId: string, cacheable = false)") &&
    source.includes("external_id=eq.${encodeURIComponent(channelId)}"),
  "cached YouTube channel metadata must be scoped to the configured channel ID",
);
assert.ok(
  source.includes("readCachedChannel(YOUTUBE_CHANNEL_ID, true)"),
  "the feed cache must reject a profile belonging to a previously configured channel",
);
const syncLockStart = source.indexOf("const syncLockState = buildYoutubeSyncAttemptState({");
const syncLockEnd = source.indexOf("if (!claimAcquired)", syncLockStart);
const syncLockSource = syncLockStart >= 0 && syncLockEnd > syncLockStart
  ? source.slice(syncLockStart, syncLockEnd)
  : "";
assert.match(syncLockSource, /cachedPlaylists:\s*health\.cachedPlaylists/);
assert.match(syncLockSource, /\.update\(syncLockState\)/);
assert.match(syncLockSource, /\.eq\('updated_at', health\.updatedAt\)/);
assert.match(syncLockSource, /\.insert\(syncLockState\)/);
assert.doesNotMatch(source, /\.upsert\(syncLockState\)/);
assert.match(source, /updatedAt: row\?\.updated_at \?\? null/);
assert.equal(
  [...source.matchAll(/\.eq\('last_attempted_at', attemptAt\)/g)].length,
  // Four finalizations: success and failure on the Data API path, and success and
  // failure on the public-feed path. Every one of them is compare-and-set guarded.
  4,
  "success and failure finalization must not overwrite a newer sync attempt",
);

assert.ok(
  source.includes("readCachedChannel(channelId)"),
  "sync fallback paths must only return a profile matching the resolved channel ID",
);

console.log("YouTube playlist cache contracts passed.");
