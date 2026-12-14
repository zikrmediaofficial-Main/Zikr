#!/usr/bin/env node
/**
 * Social measurement must be able to go stale out loud.
 *
 * Two silent stalls cost six days: YouTube insight capture stopped on 8 Dec and the
 * YouTube profile row froze on 4 Dec, while the Facebook row kept syncing. Nothing
 * failed, because the writer returned early when its credential was absent.
 *
 * The reporting window is the unit that matters, not all time. A number that refreshes
 * once every three weeks is stale even though a row exists, so this measures the last
 * 14 days only:
 *   - every post published more than 6h ago in that window has an insight row
 *   - every one of those rows was captured in the last 24h
 *   - both platform profile rows are under 24h old
 * All-time coverage is printed as information, never as a pass.
 *
 * Usage: node scripts/verify-social-measurement-freshness.mjs
 * Needs SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.
 */
const url = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

const WINDOW_DAYS = 14;
const PUBLISH_GRACE_HOURS = 6;
const ROW_MAX_AGE_HOURS = 24;
const PROFILE_MAX_AGE_HOURS = 24;

if (!url || !key) {
  console.log("[social-freshness] no Supabase credentials in the environment; nothing to check.");
  process.exit(0);
}

const headers = { apikey: key, Authorization: `Bearer ${key}` };
const hoursAgo = (ms) => (Date.now() - ms) / 3_600_000;

async function get(path) {
  const response = await fetch(`${url}/rest/v1/${path}`, { headers });
  if (!response.ok) throw new Error(`${path} answered HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return response.json();
}

const failures = [];

const queue = await get(
  "social_publish_queue?content_type=like.*_video&status=eq.published&select=id,created_at,metadata&order=created_at.desc",
);
const published = queue
  .map((row) => {
    const youtube = row.metadata?.platformResults?.youtube;
    const videoId = youtube && youtube.ok === true && typeof youtube.remoteId === "string" ? youtube.remoteId.trim() : null;
    return videoId ? { id: row.id, createdAt: row.created_at, videoId } : null;
  })
  .filter(Boolean);

const insights = await get("social_post_insights?platform=eq.youtube&select=queue_id,captured_at,metrics");
const insightByQueue = new Map(insights.map((row) => [row.queue_id, row]));

const windowStart = Date.now() - WINDOW_DAYS * 24 * 3_600_000;
const windowPosts = published.filter((row) => Date.parse(row.createdAt) >= windowStart);

const missing = [];
const stale = [];
for (const post of windowPosts) {
  const ageHours = hoursAgo(Date.parse(post.createdAt));
  const row = insightByQueue.get(post.id);
  if (!row) {
    if (ageHours > PUBLISH_GRACE_HOURS) missing.push(`${post.id} ${post.videoId} published ${ageHours.toFixed(1)}h ago`);
    continue;
  }
  const capturedAge = hoursAgo(Date.parse(row.captured_at));
  if (capturedAge > ROW_MAX_AGE_HOURS) {
    const views = row.metrics?.views ?? "null";
    stale.push(`${post.id} ${post.videoId} captured ${capturedAge.toFixed(1)}h ago (views ${views})`);
  }
}

const windowCovered = windowPosts.filter((post) => insightByQueue.has(post.id)).length;
const allTimeCovered = published.filter((post) => insightByQueue.has(post.id)).length;

if (missing.length > 0) {
  failures.push(`${missing.length} post(s) in the last ${WINDOW_DAYS} days, older than ${PUBLISH_GRACE_HOURS}h, have no insight row: ${missing.slice(0, 12).join(", ")}`);
}
if (stale.length > 0) {
  failures.push(`${stale.length} post(s) in the last ${WINDOW_DAYS} days have not been refreshed in over ${ROW_MAX_AGE_HOURS}h: ${stale.slice(0, 12).join(", ")}`);
}

const profiles = await get("social_platform_profiles?select=platform,synced_at,status,subscribers_count");
for (const profile of profiles) {
  const syncedAt = Date.parse(profile.synced_at);
  const ageHours = Number.isFinite(syncedAt) ? hoursAgo(syncedAt) : Number.POSITIVE_INFINITY;
  if (ageHours > PROFILE_MAX_AGE_HOURS) {
    failures.push(`${profile.platform} profile row is ${Number.isFinite(ageHours) ? ageHours.toFixed(1) + "h" : "unknown"} old, over the ${PROFILE_MAX_AGE_HOURS}h limit`);
  }
}

const summary =
  `window ${windowCovered}/${windowPosts.length} covered in the last ${WINDOW_DAYS} days, ` +
  `${stale.length} stale, ${missing.length} missing; ` +
  `all-time ${allTimeCovered}/${published.length} (information only); ` +
  profiles.map((p) => `${p.platform} profile ${hoursAgo(Date.parse(p.synced_at)).toFixed(1)}h`).join(", ");

if (failures.length > 0) {
  console.error(`[social-freshness] FAILED — ${summary}`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log(`[social-freshness] ok — ${summary}`);
