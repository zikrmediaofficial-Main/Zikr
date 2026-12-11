#!/usr/bin/env node
/**
 * Social measurement must be able to go stale out loud.
 *
 * Two silent failures cost six days: YouTube insight capture stopped on 8 Dec and the
 * YouTube profile row froze on 4 Dec, while the Facebook row kept syncing. Nothing
 * failed, because the writer returned early when its credential was absent.
 *
 * This checks the two numbers that would have caught both:
 *   - coverage: published videos that have an insight row, against published videos
 *   - age: how old each platform profile row is
 *
 * Usage: node scripts/verify-social-measurement-freshness.mjs
 * Needs SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.
 * Exit code 1 with the failing number when either check is out of bounds.
 */
const url = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

const COVERAGE_FLOOR = 0.9;
const PROFILE_MAX_AGE_HOURS = 24;
const STALE_INSIGHT_HOURS = 24;

if (!url || !key) {
  console.log("[social-freshness] no Supabase credentials in the environment; nothing to check.");
  process.exit(0);
}

const headers = { apikey: key, Authorization: `Bearer ${key}` };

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

const insights = await get("social_post_insights?platform=eq.youtube&select=queue_id,captured_at");
const insightByQueue = new Map(insights.map((row) => [row.queue_id, row.captured_at]));

const covered = published.filter((row) => insightByQueue.has(row.id));
const coverage = published.length > 0 ? covered.length / published.length : 1;
const coveragePct = (coverage * 100).toFixed(1);

// An old post with no row is the failure this guard exists for; a post published in the
// last few hours is simply not due yet.
const overdue = published.filter((row) => {
  if (insightByQueue.has(row.id)) return false;
  const ageHours = (Date.now() - Date.parse(row.createdAt)) / 3_600_000;
  return ageHours > STALE_INSIGHT_HOURS;
});

if (coverage < COVERAGE_FLOOR) {
  failures.push(
    `insight coverage ${covered.length}/${published.length} (${coveragePct}%) is below the ${(COVERAGE_FLOOR * 100).toFixed(0)}% floor`,
  );
}
if (overdue.length > 0) {
  failures.push(`${overdue.length} published video(s) older than ${STALE_INSIGHT_HOURS}h have no insight row: ${overdue.slice(0, 12).map((row) => `${row.id} ${row.videoId} ${row.createdAt}`).join(", ")}`);
}

const newestInsight = insights.reduce((newest, row) => {
  const at = Date.parse(row.captured_at);
  return Number.isFinite(at) && at > newest ? at : newest;
}, 0);
if (newestInsight > 0) {
  const insightAgeHours = (Date.now() - newestInsight) / 3_600_000;
  if (insightAgeHours > STALE_INSIGHT_HOURS) {
    failures.push(`the newest insight row is ${insightAgeHours.toFixed(1)}h old, over the ${STALE_INSIGHT_HOURS}h limit`);
  }
}

const profiles = await get("social_platform_profiles?select=platform,synced_at,status,subscribers_count");
for (const profile of profiles) {
  const syncedAt = Date.parse(profile.synced_at);
  const ageHours = Number.isFinite(syncedAt) ? (Date.now() - syncedAt) / 3_600_000 : Number.POSITIVE_INFINITY;
  if (ageHours > PROFILE_MAX_AGE_HOURS) {
    failures.push(`${profile.platform} profile row is ${Number.isFinite(ageHours) ? ageHours.toFixed(1) + "h" : "unknown"} old, over the ${PROFILE_MAX_AGE_HOURS}h limit`);
  }
}

const summary =
  `coverage ${covered.length}/${published.length} (${coveragePct}%), ` +
  `newest insight ${newestInsight > 0 ? ((Date.now() - newestInsight) / 3_600_000).toFixed(1) + "h ago" : "none"}, ` +
  profiles.map((p) => `${p.platform} profile ${((Date.now() - Date.parse(p.synced_at)) / 3_600_000).toFixed(1)}h`).join(", ");

if (failures.length > 0) {
  console.error(`[social-freshness] FAILED — ${summary}`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log(`[social-freshness] ok — ${summary}`);
